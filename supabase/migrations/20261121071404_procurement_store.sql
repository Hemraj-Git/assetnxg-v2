-- Procurement, slice 6 (06 §B 5.11, 5.9): store requests (the material
-- request, FL7) that the store issues from stock, a requisition for what the
-- store can't supply, and the monthly stock count (FL8). Needs both the
-- procurement and the spares module: the store's stock is the spares list.

-- The store: the Store In-charge, and the Procurement Executive or Manager.
create function private.handles_store(p_org uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p_org in (select private.my_org_ids_with_role(array[
           'store_incharge', 'procurement_executive', 'procurement_manager']::public.app_role[]))
    and private.org_has_module(p_org, 'procurement')
    and private.org_has_module(p_org, 'spares');
$$;

-- ── Store requests (FL7) ───────────────────────────────────────────────────
create table public.material_requests (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  code text not null default '',
  department_id uuid not null references public.departments (id),
  requester_id uuid references public.profiles (id) on delete set null default auth.uid(),
  purpose text not null check (length(trim(purpose)) between 1 and 300),
  needed_by date,
  status text not null default 'open' check (status in ('open', 'part_issued', 'closed', 'cancelled')),
  closed_note text check (length(closed_note) <= 300),
  closed_by uuid references public.profiles (id) on delete set null,
  closed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, code)
);
create index material_requests_org_status on public.material_requests (organization_id, status);
create index material_requests_requester on public.material_requests (requester_id);
create index material_requests_department on public.material_requests (department_id);

create table public.material_request_items (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  request_id uuid not null references public.material_requests (id) on delete cascade,
  line_no integer not null,
  spare_id uuid not null references public.spares (id),
  quantity integer not null check (quantity between 1 and 100000),
  issued_qty integer not null default 0 check (issued_qty >= 0),
  check (issued_qty <= quantity),
  unique (request_id, line_no),
  unique (request_id, spare_id)
);
create index material_request_items_spare on public.material_request_items (spare_id);

create function private.material_request_before_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.code := private.make_number(
    new.organization_id, 'material_request',
    coalesce(nullif(trim((select s.number_prefixes ->> 'material_request' from public.procurement_settings s
                          where s.organization_id = new.organization_id)), ''), 'MR'),
    true);
  return new;
end;
$$;
create trigger material_requests_before_insert before insert on public.material_requests
  for each row execute function private.material_request_before_insert();
create trigger material_requests_updated_at before update on public.material_requests
  for each row execute function private.set_updated_at();
create trigger material_requests_audit after insert or update or delete on public.material_requests
  for each row execute function private.audit_row();
create trigger material_request_items_audit after insert or update or delete on public.material_request_items
  for each row execute function private.audit_row();

-- Who sees a store request: the requester, the store, Admins (who keep the
-- spares list), and the heads of the department or above.
create function private.can_see_material_request(p_org uuid, p_dept uuid, p_requester uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p_org in (select private.my_staff_org_ids())
    and private.org_has_module(p_org, 'procurement')
    and private.org_has_module(p_org, 'spares')
    and (
      p_requester = (select auth.uid())
      or p_org in (select private.my_org_ids_with_role(array[
           'admin', 'store_incharge', 'procurement_executive', 'procurement_manager']::public.app_role[]))
      or private.heads_department_or_above(p_org, p_dept, (select auth.uid()))
    );
$$;

-- People to tell about a new store request: the Store In-charges, or the
-- Procurement Executives when there is none.
create function private.store_people(p_org uuid)
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  with store as (
    select m.user_id from public.memberships m
    where m.organization_id = p_org and 'store_incharge' = any (m.roles) and private.is_staff_member(p_org, m.user_id)
  )
  select user_id from store
  union all
  select m.user_id from public.memberships m
  where not exists (select 1 from store)
    and m.organization_id = p_org and 'procurement_executive' = any (m.roles) and private.is_staff_member(p_org, m.user_id);
$$;

-- Ask the store for items in stock. Lines: [{spare_id, quantity}].
create function public.raise_material_request(p_org uuid, p_purpose text, p_needed_by date, p_lines jsonb)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_dept uuid;
  v_dept_name text;
  v_id uuid;
  v_code text;
  it record;
  v_spare uuid;
  v_n int := 0;
  v_user uuid;
begin
  if not (private.org_has_module(p_org, 'procurement') and private.org_has_module(p_org, 'spares')) then
    raise exception 'Store requests aren''t switched on for this organisation.' using errcode = '42501';
  end if;
  if not (p_org in (select private.my_staff_org_ids())) then
    raise exception 'Only staff ask the store for items.' using errcode = '42501';
  end if;
  select m.department_id into v_dept from public.memberships m where m.organization_id = p_org and m.user_id = (select auth.uid());
  if v_dept is null then
    raise exception 'You aren''t in a department yet. Ask an Admin to add you to one.' using errcode = '22023';
  end if;
  if length(trim(coalesce(p_purpose, ''))) not between 1 and 300 then
    raise exception 'Say what it is for (up to 300 characters).' using errcode = '22023';
  end if;
  if p_needed_by is not null and p_needed_by < private.org_today(p_org) then
    raise exception 'The "needed by" date has passed.' using errcode = '22023';
  end if;
  if jsonb_typeof(p_lines) is distinct from 'array' or jsonb_array_length(p_lines) = 0 then
    raise exception 'Add at least one item.' using errcode = '22023';
  end if;
  if jsonb_array_length(p_lines) > 30 then
    raise exception 'Up to 30 items on one request.' using errcode = '22023';
  end if;

  insert into public.material_requests (organization_id, department_id, requester_id, purpose, needed_by)
  values (p_org, v_dept, (select auth.uid()), trim(p_purpose), p_needed_by)
  returning id, code into v_id, v_code;

  for it in select e.value, e.ordinality from jsonb_array_elements(p_lines) with ordinality e loop
    select sp.id into v_spare from public.spares sp where sp.organization_id = p_org and sp.id::text = it.value ->> 'spare_id';
    if v_spare is null then
      raise exception 'Item %: choose it from the store''s list.', it.ordinality using errcode = '22023';
    end if;
    if coalesce(it.value ->> 'quantity', '') !~ '^\d{1,6}$' or (it.value ->> 'quantity')::int not between 1 and 100000 then
      raise exception 'Item %: enter how many, as a whole number.', it.ordinality using errcode = '22023';
    end if;
    if exists (select 1 from public.material_request_items x where x.request_id = v_id and x.spare_id = v_spare) then
      raise exception 'Item %: it is already on this request.', it.ordinality using errcode = '22023';
    end if;
    insert into public.material_request_items (organization_id, request_id, line_no, spare_id, quantity)
    values (p_org, v_id, it.ordinality, v_spare, (it.value ->> 'quantity')::int);
    v_n := v_n + 1;
  end loop;

  select d.name into v_dept_name from public.departments d where d.id = v_dept;
  for v_user in select private.store_people(p_org) loop
    perform private.notify(p_org, v_user, 'material_requested', 'Store request: ' || v_code,
      coalesce(v_dept_name, 'A department') || ' · ' || v_n || case when v_n = 1 then ' item · ' else ' items · ' end || left(trim(p_purpose), 120),
      'material_requests', v_id, v_code);
  end loop;
  return v_id;
end;
$$;

-- The requester withdraws it, while nothing has been issued.
create function public.cancel_material_request(p_org uuid, p_id uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  r public.material_requests;
begin
  select * into r from public.material_requests where id = p_id and organization_id = p_org for update;
  if not found or r.requester_id is distinct from (select auth.uid()) then
    raise exception 'Only the person who asked can withdraw it.' using errcode = '42501';
  end if;
  if r.status <> 'open' then
    raise exception 'It can''t be withdrawn once the store has issued items or closed it.' using errcode = '22023';
  end if;
  update public.material_requests
  set status = 'cancelled', closed_note = nullif(left(trim(coalesce(p_reason, '')), 300), ''), closed_by = (select auth.uid()), closed_at = now()
  where id = p_id;
end;
$$;

-- The store issues from stock. Lines: [{item_id, quantity}]. Fully issued
-- closes it. Returns the status.
create function public.issue_material_request(p_org uuid, p_id uuid, p_lines jsonb)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  r public.material_requests;
  it record;
  l record;
  v_qty int;
  v_any boolean := false;
  v_dept text;
  v_given text := '';
  v_status text;
begin
  if not private.handles_store(p_org) then
    raise exception 'Only the Store In-charge or the Procurement Executive or Manager issues from the store.' using errcode = '42501';
  end if;
  select * into r from public.material_requests where id = p_id and organization_id = p_org for update;
  if not found or r.status not in ('open', 'part_issued') then
    raise exception 'Only an open store request is issued.' using errcode = '22023';
  end if;
  if jsonb_typeof(p_lines) is distinct from 'array' then
    raise exception 'Enter how many you are giving.' using errcode = '22023';
  end if;
  select d.name into v_dept from public.departments d where d.id = r.department_id;

  for it in select e.value from jsonb_array_elements(p_lines) e loop
    select i.*, s.name as spare_name into l
    from public.material_request_items i join public.spares s on s.id = i.spare_id
    where i.request_id = p_id and i.id::text = it.value ->> 'item_id';
    if not found then
      raise exception 'That line isn''t on this request. Refresh the page.' using errcode = '22023';
    end if;
    if coalesce(nullif(it.value ->> 'quantity', ''), '0') !~ '^\d{1,6}$' then
      raise exception 'Line % (%): enter how many, as a whole number.', l.line_no, l.spare_name using errcode = '22023';
    end if;
    v_qty := coalesce(nullif(it.value ->> 'quantity', ''), '0')::int;
    continue when v_qty = 0;
    if v_qty > l.quantity - l.issued_qty then
      raise exception 'Line % (%): only % still to give.', l.line_no, l.spare_name, l.quantity - l.issued_qty using errcode = '22023';
    end if;
    begin
      insert into public.stock_movements (organization_id, spare_id, change, reason, note)
      values (p_org, l.spare_id, -v_qty, 'issued', left(r.code || ' · ' || coalesce(v_dept, '') || ' · ' || r.purpose, 200));
    exception when invalid_parameter_value then
      raise exception 'Line % (%): %', l.line_no, l.spare_name, sqlerrm using errcode = '22023';
    end;
    update public.material_request_items set issued_qty = issued_qty + v_qty where id = l.id;
    v_given := v_given || case when v_given = '' then '' else ', ' end || v_qty || ' × ' || l.spare_name;
    v_any := true;
  end loop;
  if not v_any then
    raise exception 'Enter how many you are giving on at least one line.' using errcode = '22023';
  end if;

  if exists (select 1 from public.material_request_items i where i.request_id = p_id and i.issued_qty < i.quantity) then
    v_status := 'part_issued';
    update public.material_requests set status = v_status where id = p_id;
  else
    v_status := 'closed';
    update public.material_requests set status = v_status, closed_by = (select auth.uid()), closed_at = now() where id = p_id;
  end if;
  if r.requester_id is not null then
    perform private.notify(p_org, r.requester_id, 'material_issued',
      case when v_status = 'closed' then 'Ready at the store: ' else 'Part ready at the store: ' end || r.code,
      left(v_given, 300), 'material_requests', p_id, r.code);
  end if;
  return v_status;
end;
$$;

-- The store closes it without giving the rest (with the reason).
create function public.close_material_request(p_org uuid, p_id uuid, p_note text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  r public.material_requests;
begin
  if not private.handles_store(p_org) then
    raise exception 'Only the Store In-charge or the Procurement Executive or Manager closes store requests.' using errcode = '42501';
  end if;
  select * into r from public.material_requests where id = p_id and organization_id = p_org for update;
  if not found or r.status not in ('open', 'part_issued') then
    raise exception 'Only an open store request is closed.' using errcode = '22023';
  end if;
  if length(trim(coalesce(p_note, ''))) = 0 then
    raise exception 'Say why the rest isn''t given (for example, not in stock).' using errcode = '22023';
  end if;
  update public.material_requests
  set status = 'closed', closed_note = left(trim(p_note), 300), closed_by = (select auth.uid()), closed_at = now()
  where id = p_id;
  if r.requester_id is not null then
    perform private.notify(p_org, r.requester_id, 'material_issued', 'Closed by the store: ' || r.code,
      left(trim(p_note), 300), 'material_requests', p_id, r.code);
  end if;
end;
$$;

-- Not in stock: the requester raises a draft requisition for what the store
-- can't give (still to give, less what is in stock now), linked to the spares
-- so the receipt adds to stock. Returns the requisition.
create function public.requisition_from_material_request(p_org uuid, p_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  r public.material_requests;
  v_req uuid;
  v_code text;
  l record;
  v_line int := 0;
  v_total numeric := 0;
begin
  if not private.org_has_module(p_org, 'procurement') then
    raise exception 'Procurement isn''t switched on for this organisation.' using errcode = '42501';
  end if;
  select * into r from public.material_requests where id = p_id and organization_id = p_org for update;
  if not found or r.requester_id is distinct from (select auth.uid()) then
    raise exception 'Only the person who asked the store raises a requisition from it.' using errcode = '42501';
  end if;
  if r.status = 'cancelled' then
    raise exception 'It was withdrawn.' using errcode = '22023';
  end if;
  select q.code into v_code from public.requisitions q
  where q.organization_id = p_org and q.source = 'material_request' and q.source_id = p_id and q.status not in ('cancelled', 'rejected')
  limit 1;
  if v_code is not null then
    raise exception 'Requisition % is already raised for it.', v_code using errcode = '22023';
  end if;
  if not exists (
    select 1 from public.material_request_items i join public.spares s on s.id = i.spare_id
    where i.request_id = p_id and i.quantity - i.issued_qty > greatest(s.quantity, 0)
  ) then
    raise exception 'The store has everything still to be given.' using errcode = '22023';
  end if;

  insert into public.requisitions (organization_id, department_id, requester_id, title, justification, needed_by, source, source_id)
  values (p_org, r.department_id, (select auth.uid()), left('Store items for ' || r.code, 160),
          left('Not in the store: asked for on ' || r.code || ' (' || r.purpose || ').', 2000),
          case when r.needed_by >= private.org_today(p_org) then r.needed_by end, 'material_request', p_id)
  returning id into v_req;
  for l in
    select i.quantity - i.issued_qty - greatest(s.quantity, 0) as need, s.id as spare_id, s.name,
           nullif(concat_ws(' · ', s.manufacturer, s.model, s.part_no), '') as specs, coalesce(s.unit_cost, 0) as cost
    from public.material_request_items i join public.spares s on s.id = i.spare_id
    where i.request_id = p_id and i.quantity - i.issued_qty > greatest(s.quantity, 0)
    order by i.line_no
  loop
    v_line := v_line + 1;
    insert into public.requisition_items (organization_id, requisition_id, line_no, description, specs, quantity, unit, est_unit_cost, spare_id)
    values (p_org, v_req, v_line, left(l.name, 300), left(l.specs, 1000), l.need, 'nos', l.cost, l.spare_id);
    v_total := v_total + l.need * l.cost;
  end loop;
  update public.requisitions set estimated_total = round(v_total, 2) where id = v_req;
  return v_req;
end;
$$;

-- ── Monthly stock count (FL8) ─────────────────────────────────────────────
create table public.stock_counts (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  code text not null default '',
  month date not null check (extract(day from month) = 1),
  status text not null default 'counting' check (status in ('counting', 'finished')),
  differences integer not null default 0,
  started_by uuid references public.profiles (id) on delete set null default auth.uid(),
  finished_by uuid references public.profiles (id) on delete set null,
  finished_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, code),
  unique (organization_id, month)
);

create table public.stock_count_lines (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  count_id uuid not null references public.stock_counts (id) on delete cascade,
  spare_id uuid not null references public.spares (id) on delete cascade,
  system_qty integer not null,
  counted integer check (counted between 0 and 1000000),
  difference integer,
  reason text check (length(reason) <= 200),
  counted_by uuid references public.profiles (id) on delete set null,
  counted_at timestamptz,
  unique (count_id, spare_id)
);
create index stock_count_lines_spare on public.stock_count_lines (spare_id);

create function private.stock_count_before_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.code := private.make_number(
    new.organization_id, 'stock_count',
    coalesce(nullif(trim((select s.number_prefixes ->> 'stock_count' from public.procurement_settings s
                          where s.organization_id = new.organization_id)), ''), 'SC'),
    true);
  return new;
end;
$$;
create trigger stock_counts_before_insert before insert on public.stock_counts
  for each row execute function private.stock_count_before_insert();
create trigger stock_counts_updated_at before update on public.stock_counts
  for each row execute function private.set_updated_at();
create trigger stock_counts_audit after insert or update or delete on public.stock_counts
  for each row execute function private.audit_row();
create trigger stock_count_lines_audit after insert or update or delete on public.stock_count_lines
  for each row execute function private.audit_row();

-- Start this month's count: every spare, with the quantity the system has.
create function public.start_stock_count(p_org uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_month date := date_trunc('month', private.org_today(p_org))::date;
  v_id uuid;
begin
  if not private.handles_store(p_org) then
    raise exception 'Only the Store In-charge or the Procurement Executive or Manager counts the stock.' using errcode = '42501';
  end if;
  if exists (select 1 from public.stock_counts c where c.organization_id = p_org and c.month = v_month) then
    raise exception 'The count for % is already started.', to_char(v_month, 'FMMonth YYYY') using errcode = '22023';
  end if;
  if not exists (select 1 from public.spares s where s.organization_id = p_org) then
    raise exception 'There are no spares to count yet.' using errcode = '22023';
  end if;
  insert into public.stock_counts (organization_id, month) values (p_org, v_month) returning id into v_id;
  insert into public.stock_count_lines (organization_id, count_id, spare_id, system_qty)
  select p_org, v_id, s.id, s.quantity from public.spares s where s.organization_id = p_org;
  return v_id;
end;
$$;

-- Save what was counted. Lines: [{spare_id, counted ('' to clear), reason}].
create function public.save_stock_count(p_org uuid, p_id uuid, p_lines jsonb)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  c public.stock_counts;
  it record;
  v_line uuid;
  v_counted int;
  v_n int := 0;
begin
  if not private.handles_store(p_org) then
    raise exception 'Only the Store In-charge or the Procurement Executive or Manager counts the stock.' using errcode = '42501';
  end if;
  select * into c from public.stock_counts where id = p_id and organization_id = p_org for update;
  if not found or c.status <> 'counting' then
    raise exception 'This count is finished.' using errcode = '22023';
  end if;
  if jsonb_typeof(p_lines) is distinct from 'array' then
    raise exception 'Nothing to save.' using errcode = '22023';
  end if;
  for it in select e.value from jsonb_array_elements(p_lines) e loop
    select l.id into v_line from public.stock_count_lines l where l.count_id = p_id and l.spare_id::text = it.value ->> 'spare_id';
    if v_line is null then
      raise exception 'That item isn''t in this count. Refresh the page.' using errcode = '22023';
    end if;
    if coalesce(it.value ->> 'counted', '') = '' then
      v_counted := null;
    elsif (it.value ->> 'counted') !~ '^\d{1,7}$' or (it.value ->> 'counted')::int > 1000000 then
      raise exception 'Counts are whole numbers.' using errcode = '22023';
    else
      v_counted := (it.value ->> 'counted')::int;
    end if;
    update public.stock_count_lines
    set counted = v_counted,
        reason = nullif(left(trim(coalesce(it.value ->> 'reason', '')), 200), ''),
        counted_by = case when v_counted is null then null else (select auth.uid()) end,
        counted_at = case when v_counted is null then null else now() end
    where id = v_line;
    v_n := v_n + 1;
  end loop;
  return v_n;
end;
$$;

-- Finish: every item counted; each difference needs a reason and corrects
-- the stock (an "adjusted" movement). Tells the Procurement Managers and
-- Admins. Returns how many differed.
create function public.finish_stock_count(p_org uuid, p_id uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  c public.stock_counts;
  l record;
  q int;
  v_n int := 0;
  v_left int;
  v_user uuid;
  v_month text;
begin
  if not private.handles_store(p_org) then
    raise exception 'Only the Store In-charge or the Procurement Executive or Manager counts the stock.' using errcode = '42501';
  end if;
  select * into c from public.stock_counts where id = p_id and organization_id = p_org for update;
  if not found or c.status <> 'counting' then
    raise exception 'This count is finished.' using errcode = '22023';
  end if;
  select count(*) into v_left from public.stock_count_lines l where l.count_id = p_id and l.counted is null;
  if v_left > 0 then
    raise exception 'Count every item first: % not counted yet.', v_left using errcode = '22023';
  end if;
  for l in
    select x.id, x.spare_id, x.counted, x.reason, s.code as spare_code, s.name
    from public.stock_count_lines x join public.spares s on s.id = x.spare_id
    where x.count_id = p_id order by s.code
  loop
    select s.quantity into q from public.spares s where s.id = l.spare_id for update;
    if l.counted <> q then
      if l.reason is null then
        raise exception 'Say why % (%) differs: counted %, the system has %.', l.name, l.spare_code, l.counted, q using errcode = '22023';
      end if;
      insert into public.stock_movements (organization_id, spare_id, reason, counted, note)
      values (p_org, l.spare_id, 'adjusted', l.counted, left(c.code || ': ' || l.reason, 200));
      v_n := v_n + 1;
    end if;
    update public.stock_count_lines set system_qty = q, difference = l.counted - q where id = l.id;
  end loop;
  update public.stock_counts set status = 'finished', differences = v_n, finished_by = (select auth.uid()), finished_at = now() where id = p_id;

  v_month := to_char(c.month, 'FMMonth YYYY');
  for v_user in
    select m.user_id from public.memberships m
    where m.organization_id = p_org and m.roles && array['procurement_manager', 'admin']::public.app_role[]
      and private.is_staff_member(p_org, m.user_id) and m.user_id is distinct from (select auth.uid())
  loop
    perform private.notify(p_org, v_user, 'stock_count_finished', 'Stock count done: ' || v_month,
      case when v_n = 0 then 'Everything matched.' when v_n = 1 then '1 item differed and was corrected.' else v_n || ' items differed and were corrected.' end,
      'stock_counts', p_id, c.code);
  end loop;
  return v_n;
end;
$$;

-- The 1st and the 25th, 09:00 IST: remind the store while this month's
-- count isn't finished (once a day at most).
create function private.remind_stock_counts()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  o record;
  v_user uuid;
  v_month date;
begin
  for o in
    select g.id from public.organizations g
    where g.status = 'active' and private.org_has_module(g.id, 'procurement') and private.org_has_module(g.id, 'spares')
      and exists (select 1 from public.spares s where s.organization_id = g.id)
  loop
    v_month := date_trunc('month', private.org_today(o.id))::date;
    continue when exists (select 1 from public.stock_counts c where c.organization_id = o.id and c.month = v_month and c.status = 'finished');
    for v_user in select private.store_people(o.id) loop
      continue when exists (
        select 1 from public.notifications n
        where n.organization_id = o.id and n.user_id = v_user and n.type = 'stock_count_due' and n.created_at > now() - interval '20 hours');
      perform private.notify(o.id, v_user, 'stock_count_due', 'Stock count due: ' || to_char(v_month, 'FMMonth YYYY'),
        'Count the store and correct any differences.', 'stock_counts', null, null);
    end loop;
  end loop;
end;
$$;
select cron.schedule('stock-count-reminders', '30 3 1,25 * *', 'select private.remind_stock_counts()');

-- ── RLS and grants ─────────────────────────────────────────────────────────
alter table public.material_requests enable row level security;
alter table public.material_request_items enable row level security;
alter table public.stock_counts enable row level security;
alter table public.stock_count_lines enable row level security;

create policy "people involved read store requests" on public.material_requests for select to authenticated
  using (private.can_see_material_request(organization_id, department_id, requester_id));
create policy "people involved read store request lines" on public.material_request_items for select to authenticated
  using (exists (select 1 from public.material_requests r
                 where r.id = material_request_items.request_id
                   and private.can_see_material_request(r.organization_id, r.department_id, r.requester_id)));
create policy "store and admins read stock counts" on public.stock_counts for select to authenticated
  using (organization_id in (select private.my_org_ids_with_role(array[
           'admin', 'store_incharge', 'procurement_executive', 'procurement_manager']::public.app_role[]))
         and (select private.org_has_module(organization_id, 'procurement'))
         and (select private.org_has_module(organization_id, 'spares')));
create policy "store and admins read stock count lines" on public.stock_count_lines for select to authenticated
  using (organization_id in (select private.my_org_ids_with_role(array[
           'admin', 'store_incharge', 'procurement_executive', 'procurement_manager']::public.app_role[]))
         and (select private.org_has_module(organization_id, 'procurement'))
         and (select private.org_has_module(organization_id, 'spares')));

revoke all on public.material_requests, public.material_request_items, public.stock_counts, public.stock_count_lines from anon;
revoke insert, update, delete, truncate, trigger, references
  on public.material_requests, public.material_request_items, public.stock_counts, public.stock_count_lines from authenticated;

revoke execute on function
  private.handles_store(uuid),
  private.can_see_material_request(uuid, uuid, uuid),
  private.store_people(uuid),
  private.material_request_before_insert(),
  private.stock_count_before_insert(),
  private.remind_stock_counts()
from public, anon;
revoke execute on function
  private.material_request_before_insert(),
  private.stock_count_before_insert(),
  private.remind_stock_counts(),
  private.store_people(uuid)
from authenticated;
grant execute on function private.handles_store(uuid), private.can_see_material_request(uuid, uuid, uuid) to authenticated;
revoke execute on function
  public.raise_material_request(uuid, text, date, jsonb),
  public.cancel_material_request(uuid, uuid, text),
  public.issue_material_request(uuid, uuid, jsonb),
  public.close_material_request(uuid, uuid, text),
  public.requisition_from_material_request(uuid, uuid),
  public.start_stock_count(uuid),
  public.save_stock_count(uuid, uuid, jsonb),
  public.finish_stock_count(uuid, uuid)
from public, anon;
grant execute on function
  public.raise_material_request(uuid, text, date, jsonb),
  public.cancel_material_request(uuid, uuid, text),
  public.issue_material_request(uuid, uuid, jsonb),
  public.close_material_request(uuid, uuid, text),
  public.requisition_from_material_request(uuid, uuid),
  public.start_stock_count(uuid),
  public.save_stock_count(uuid, uuid, jsonb),
  public.finish_stock_count(uuid, uuid)
to authenticated;
