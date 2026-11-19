-- Procurement, slice 2 (06 §B 5.4, 5.5, 5.6): quotations, the chosen one,
-- the spend stage, and the urgent route.
--
-- The Procurement Executive or Manager records each vendor's quotation
-- against the requisition's items. Choosing one needs the minimum number of
-- quotations (setting; urgent: 1) and a reason, and starts the spend stage
-- for its amount. Choosing again restarts the spend stage. Nothing here
-- deletes: a quotation that no longer counts is withdrawn.

-- ── Urgent (FL10) and the chosen quotation on the requisition ─────────────
alter table public.requisitions
  add column urgent_basis text check (urgent_basis in ('critical_item', 'dean_or_director')),
  add column urgent_impact text check (length(urgent_impact) <= 1000),
  add column chosen_quotation_id uuid,
  add column chosen_reason text check (length(chosen_reason) <= 500),
  add column chosen_by uuid references public.profiles (id) on delete set null,
  add column chosen_at timestamptz;

-- ── Quotations ─────────────────────────────────────────────────────────────
create table public.quotations (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  code text not null default '',
  requisition_id uuid not null references public.requisitions (id) on delete cascade,
  vendor_id uuid not null references public.vendors (id),
  vendor_ref text check (length(vendor_ref) <= 80),
  quoted_on date,
  valid_until date,
  delivery_days integer check (delivery_days between 0 and 3650),
  terms text check (length(terms) <= 2000),
  matches_spec boolean not null default true,
  notes text check (length(notes) <= 2000),
  subtotal numeric(14, 2) not null default 0,
  tax numeric(14, 2) not null default 0,
  total numeric(14, 2) not null default 0,
  status text not null default 'received' check (status in ('received', 'withdrawn')),
  withdrawn_reason text check (length(withdrawn_reason) <= 300),
  created_by uuid references public.profiles (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, code)
);
-- One quotation per vendor per requisition (withdrawn ones don't count).
create unique index quotations_one_per_vendor on public.quotations (requisition_id, vendor_id) where status = 'received';
create index quotations_req on public.quotations (requisition_id);

alter table public.requisitions
  add constraint requisitions_chosen_quotation_fkey foreign key (chosen_quotation_id) references public.quotations (id);

create table public.quotation_items (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  quotation_id uuid not null references public.quotations (id) on delete cascade,
  requisition_item_id uuid not null references public.requisition_items (id) on delete cascade,
  unit_price numeric(14, 2) not null check (unit_price >= 0),
  tax_percent numeric(5, 2) not null default 0 check (tax_percent between 0 and 100),
  quantity numeric(12, 3) not null check (quantity > 0),
  line_total numeric(14, 2) not null default 0,
  unique (quotation_id, requisition_item_id)
);

create function private.quotation_before_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.code := private.make_number(
    new.organization_id, 'quotation',
    coalesce(nullif(trim((select s.number_prefixes ->> 'quotation' from public.procurement_settings s
                          where s.organization_id = new.organization_id)), ''), 'QUO'),
    true);
  return new;
end;
$$;
create trigger quotations_before_insert before insert on public.quotations
  for each row execute function private.quotation_before_insert();
create trigger quotations_updated_at before update on public.quotations
  for each row execute function private.set_updated_at();
create trigger quotations_audit after insert or update or delete on public.quotations
  for each row execute function private.audit_row();
create trigger quotation_items_audit after insert or update or delete on public.quotation_items
  for each row execute function private.audit_row();

-- Who handles quotations: the Procurement Executive and Manager.
create function private.handles_quotations(p_org uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p_org in (select private.my_org_ids_with_role(array['procurement_executive', 'procurement_manager']::public.app_role[]))
    and private.org_has_module(p_org, 'procurement');
$$;

-- The amount the spend stage approves: the chosen quotation's total, with
-- tax unless the setting says otherwise.
create function private.spend_amount(p_quote uuid)
returns numeric
language sql
stable
security definer
set search_path = ''
as $$
  select case when coalesce(s.amount_includes_tax, true) then q.total else q.subtotal end
  from public.quotations q
  left join public.procurement_settings s on s.organization_id = q.organization_id
  where q.id = p_quote;
$$;

-- Start (or restart) the spend stage for the chosen quotation: steps of the
-- current round for an earlier amount no longer count.
create function private.restart_spend(p_org uuid, p_req uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  r public.requisitions;
begin
  select * into r from public.requisitions where id = p_req;
  update public.approvals set status = 'cancelled'
  where entity_table = 'requisitions' and entity_id = p_req and round = r.round and stage = 'spend'
    and status in ('waiting', 'pending', 'approved');
  update public.requisitions set status = 'spend_pending' where id = p_req;
  perform private.start_approval_stage(p_org, 'requisitions', p_req, 'spend', private.spend_amount(r.chosen_quotation_id));
end;
$$;

-- Add or change a quotation. Lines are keyed by the requisition item, so a
-- change updates them in place.
create function public.save_quotation(
  p_org uuid, p_id uuid, p_requisition uuid, p_vendor uuid, p_vendor_ref text, p_quoted_on date, p_valid_until date,
  p_delivery_days integer, p_terms text, p_matches_spec boolean, p_notes text, p_lines jsonb)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  r public.requisitions;
  q public.quotations;
  v_id uuid;
  it record;
  ln jsonb;
  v_price numeric;
  v_tax numeric;
  v_line numeric;
  v_sub numeric := 0;
  v_taxes numeric := 0;
  v_old_amount numeric;
begin
  if not private.handles_quotations(p_org) then
    raise exception 'Only the Procurement Executive or Manager records quotations.' using errcode = '42501';
  end if;
  select * into r from public.requisitions where id = p_requisition and organization_id = p_org for update;
  if not found then
    raise exception 'That requisition no longer exists.' using errcode = '22023';
  end if;
  if r.status not in ('need_approved', 'spend_pending', 'approved') then
    raise exception 'Quotations are collected once the need is approved.' using errcode = '22023';
  end if;
  if not exists (select 1 from public.vendors v where v.id = p_vendor and v.organization_id = p_org) then
    raise exception 'Choose a vendor from the Vendors list.' using errcode = '22023';
  end if;
  if p_valid_until is not null and p_quoted_on is not null and p_valid_until < p_quoted_on then
    raise exception '"Valid until" is before the quotation date.' using errcode = '22023';
  end if;
  if jsonb_typeof(p_lines) <> 'array' then
    raise exception 'Enter a price for each item.' using errcode = '22023';
  end if;

  if p_id is null then
    if exists (select 1 from public.quotations x where x.requisition_id = p_requisition and x.vendor_id = p_vendor and x.status = 'received') then
      raise exception 'There is already a quotation from this vendor. Change that one instead.' using errcode = '22023';
    end if;
    insert into public.quotations (organization_id, requisition_id, vendor_id, vendor_ref, quoted_on, valid_until, delivery_days, terms, matches_spec, notes)
    values (p_org, p_requisition, p_vendor, nullif(trim(coalesce(p_vendor_ref, '')), ''), p_quoted_on, p_valid_until, p_delivery_days,
            nullif(trim(coalesce(p_terms, '')), ''), coalesce(p_matches_spec, true), nullif(trim(coalesce(p_notes, '')), ''))
    returning id into v_id;
  else
    select * into q from public.quotations where id = p_id and organization_id = p_org and requisition_id = p_requisition for update;
    if not found or q.status <> 'received' then
      raise exception 'That quotation was withdrawn or removed. Refresh the page.' using errcode = '22023';
    end if;
    if q.vendor_id <> p_vendor and exists (select 1 from public.quotations x where x.requisition_id = p_requisition
                                            and x.vendor_id = p_vendor and x.status = 'received' and x.id <> p_id) then
      raise exception 'There is already a quotation from this vendor.' using errcode = '22023';
    end if;
    v_old_amount := private.spend_amount(p_id);
    update public.quotations
    set vendor_id = p_vendor, vendor_ref = nullif(trim(coalesce(p_vendor_ref, '')), ''), quoted_on = p_quoted_on,
        valid_until = p_valid_until, delivery_days = p_delivery_days, terms = nullif(trim(coalesce(p_terms, '')), ''),
        matches_spec = coalesce(p_matches_spec, true), notes = nullif(trim(coalesce(p_notes, '')), '')
    where id = p_id;
    v_id := p_id;
  end if;

  -- Every item of the requisition gets a price.
  for it in select i.* from public.requisition_items i where i.requisition_id = p_requisition order by i.line_no loop
    ln := null;
    select e into ln from jsonb_array_elements(p_lines) e where e ->> 'requisition_item_id' = it.id::text limit 1;
    if ln is null or coalesce(ln ->> 'unit_price', '') !~ '^\d{1,12}(\.\d{1,2})?$' then
      raise exception 'Item %: enter the price per unit.', it.line_no using errcode = '22023';
    end if;
    if coalesce(nullif(ln ->> 'tax_percent', ''), '0') !~ '^\d{1,3}(\.\d{1,2})?$' or coalesce(nullif(ln ->> 'tax_percent', ''), '0')::numeric > 100 then
      raise exception 'Item %: tax is a percentage from 0 to 100.', it.line_no using errcode = '22023';
    end if;
    v_price := (ln ->> 'unit_price')::numeric;
    v_tax := coalesce(nullif(ln ->> 'tax_percent', ''), '0')::numeric;
    v_line := round(v_price * it.quantity, 2);
    insert into public.quotation_items (organization_id, quotation_id, requisition_item_id, unit_price, tax_percent, quantity, line_total)
    values (p_org, v_id, it.id, v_price, v_tax, it.quantity, v_line)
    on conflict (quotation_id, requisition_item_id)
      do update set unit_price = excluded.unit_price, tax_percent = excluded.tax_percent,
                    quantity = excluded.quantity, line_total = excluded.line_total;
    v_sub := v_sub + v_line;
    v_taxes := v_taxes + round(v_line * v_tax / 100, 2);
  end loop;
  update public.quotations set subtotal = v_sub, tax = v_taxes, total = v_sub + v_taxes where id = v_id;

  -- The chosen quotation's amount changed: the spend is approved again.
  if r.chosen_quotation_id = v_id and private.spend_amount(v_id) is distinct from v_old_amount then
    perform private.restart_spend(p_org, p_requisition);
  end if;
  return v_id;
end;
$$;

-- A quotation that no longer counts (not the chosen one).
create function public.withdraw_quotation(p_org uuid, p_id uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  q public.quotations;
begin
  if not private.handles_quotations(p_org) then
    raise exception 'Only the Procurement Executive or Manager changes quotations.' using errcode = '42501';
  end if;
  select * into q from public.quotations where id = p_id and organization_id = p_org for update;
  if not found or q.status <> 'received' then
    raise exception 'That quotation was already withdrawn.' using errcode = '22023';
  end if;
  if exists (select 1 from public.requisitions r where r.id = q.requisition_id and r.chosen_quotation_id = p_id) then
    raise exception 'This is the chosen quotation. Choose another one first.' using errcode = '22023';
  end if;
  update public.quotations set status = 'withdrawn', withdrawn_reason = nullif(trim(coalesce(p_reason, '')), '') where id = p_id;
end;
$$;

-- Choose the quotation to buy from; the spend stage starts for its amount.
create function public.choose_quotation(p_org uuid, p_quote uuid, p_reason text)
returns public.requisition_status
language plpgsql
security definer
set search_path = ''
as $$
declare
  q public.quotations;
  r public.requisitions;
  v_min integer;
  v_count integer;
  v_reason text := nullif(trim(coalesce(p_reason, '')), '');
begin
  if not private.handles_quotations(p_org) then
    raise exception 'Only the Procurement Executive or Manager chooses the quotation.' using errcode = '42501';
  end if;
  select * into q from public.quotations where id = p_quote and organization_id = p_org;
  if not found or q.status <> 'received' then
    raise exception 'That quotation was withdrawn. Refresh the page.' using errcode = '22023';
  end if;
  select * into r from public.requisitions where id = q.requisition_id for update;
  if r.status not in ('need_approved', 'spend_pending', 'approved') then
    raise exception 'A quotation is chosen once the need is approved.' using errcode = '22023';
  end if;
  if r.chosen_quotation_id = p_quote then
    raise exception 'This quotation is already the chosen one.' using errcode = '22023';
  end if;
  if v_reason is null then
    raise exception 'Say why this quotation, e.g. "lowest price that meets the specification".' using errcode = '22023';
  end if;
  if length(v_reason) > 500 then
    raise exception 'Keep the reason under 500 characters.' using errcode = '22023';
  end if;
  v_min := case when r.urgent then 1
                else coalesce((select s.min_quotes from public.procurement_settings s where s.organization_id = p_org), 2) end;
  select count(*) into v_count from public.quotations x where x.requisition_id = r.id and x.status = 'received';
  if v_count < v_min then
    raise exception 'Collect at least % quotations first (% so far).', v_min, v_count using errcode = '22023';
  end if;

  update public.requisitions
  set chosen_quotation_id = p_quote, chosen_reason = v_reason, chosen_by = (select auth.uid()), chosen_at = now()
  where id = r.id;
  perform private.restart_spend(p_org, r.id);
  return (select status from public.requisitions where id = r.id);
end;
$$;

-- Urgent (FL10): set by the requester on a draft or a sent-back one.
create function public.set_requisition_urgency(p_org uuid, p_id uuid, p_urgent boolean, p_basis text, p_impact text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  r public.requisitions;
begin
  select * into r from public.requisitions where id = p_id and organization_id = p_org for update;
  if not found or r.requester_id is distinct from (select auth.uid()) or not private.org_has_module(p_org, 'procurement') then
    raise exception 'Only the person who raised it can change it.' using errcode = '42501';
  end if;
  if r.status not in ('draft', 'returned') then
    raise exception 'It can''t be changed while it is with the approvers.' using errcode = '22023';
  end if;
  if coalesce(p_urgent, false) then
    if p_basis is null or p_basis not in ('critical_item', 'dean_or_director') then
      raise exception 'Say why it is urgent: a critical item, or asked for by the Dean or Director.' using errcode = '22023';
    end if;
    if length(trim(coalesce(p_impact, ''))) not between 1 and 1000 then
      raise exception 'Say what happens if it isn''t bought now.' using errcode = '22023';
    end if;
    update public.requisitions set urgent = true, urgent_basis = p_basis, urgent_impact = trim(p_impact) where id = p_id;
  else
    update public.requisitions set urgent = false, urgent_basis = null, urgent_impact = null where id = p_id;
  end if;
end;
$$;

-- The spend stage done: the requester and the Procurement Executive are told.
create or replace function private.approval_stage_done(p_org uuid, p_table text, p_id uuid, p_stage text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  r public.requisitions;
  v_user uuid;
begin
  if p_table <> 'requisitions' then return; end if;
  if p_stage = 'need' then
    update public.requisitions set status = 'need_approved', need_approved_at = now() where id = p_id returning * into r;
    perform private.notify(p_org, r.requester_id, 'requisition_approved',
      'Approved: ' || r.code, r.title || ' · now with procurement for quotations', 'requisitions', r.id, r.code);
    for v_user in
      select m.user_id from public.memberships m
      where m.organization_id = p_org and 'procurement_executive' = any (m.roles)
        and private.is_staff_member(p_org, m.user_id) and m.user_id is distinct from r.requester_id
    loop
      perform private.notify(p_org, v_user, 'requisition_approved',
        'To buy: ' || r.code, r.title || ' · collect quotations', 'requisitions', r.id, r.code);
    end loop;
  else
    update public.requisitions set status = 'approved' where id = p_id returning * into r;
    perform private.notify(p_org, r.requester_id, 'requisition_approved',
      'Spend approved: ' || r.code, r.title || ' · the purchase order comes next', 'requisitions', r.id, r.code);
    for v_user in
      select m.user_id from public.memberships m
      where m.organization_id = p_org and 'procurement_executive' = any (m.roles)
        and private.is_staff_member(p_org, m.user_id) and m.user_id is distinct from r.requester_id
    loop
      perform private.notify(p_org, v_user, 'requisition_approved',
        'Spend approved: ' || r.code, r.title || ' · raise the purchase order', 'requisitions', r.id, r.code);
    end loop;
  end if;
end;
$$;

-- Sending an urgent one needs its reasons.
create or replace function public.submit_requisition(p_org uuid, p_id uuid)
returns public.requisition_status
language plpgsql
security definer
set search_path = ''
as $$
declare
  r public.requisitions;
begin
  select * into r from public.requisitions where id = p_id and organization_id = p_org for update;
  if not found or r.requester_id is distinct from (select auth.uid()) or not private.org_has_module(p_org, 'procurement') then
    raise exception 'Only the person who raised it can send it.' using errcode = '42501';
  end if;
  if r.status not in ('draft', 'returned') then
    raise exception 'It has already been sent.' using errcode = '22023';
  end if;
  if not exists (select 1 from public.requisition_items i where i.requisition_id = p_id) then
    raise exception 'Add at least one item.' using errcode = '22023';
  end if;
  if r.urgent and (r.urgent_basis is null or r.urgent_impact is null) then
    raise exception 'Say why it is urgent before sending it.' using errcode = '22023';
  end if;
  update public.requisitions set status = 'submitted', round = round + 1, submitted_at = now(),
         chosen_quotation_id = null, chosen_reason = null, chosen_by = null, chosen_at = null
  where id = p_id;
  perform private.start_approval_stage(p_org, 'requisitions', p_id, 'need', r.estimated_total);
  return (select status from public.requisitions where id = p_id);
end;
$$;

-- ── RLS and grants ─────────────────────────────────────────────────────────
alter table public.quotations enable row level security;
alter table public.quotation_items enable row level security;

create policy "people involved read quotations" on public.quotations for select to authenticated
  using (exists (select 1 from public.requisitions r where r.id = requisition_id
                 and private.can_see_requisition(r.organization_id, r.department_id, r.requester_id, r.id)));
create policy "people involved read quotation lines" on public.quotation_items for select to authenticated
  using (exists (select 1 from public.quotations q join public.requisitions r on r.id = q.requisition_id
                 where q.id = quotation_id and private.can_see_requisition(r.organization_id, r.department_id, r.requester_id, r.id)));

revoke all on public.quotations, public.quotation_items from anon;
revoke insert, update, delete, truncate, trigger, references on public.quotations, public.quotation_items from authenticated;

revoke execute on function
  private.quotation_before_insert(),
  private.restart_spend(uuid, uuid)
from public, anon, authenticated;
revoke execute on function
  public.save_quotation(uuid, uuid, uuid, uuid, text, date, date, integer, text, boolean, text, jsonb),
  public.withdraw_quotation(uuid, uuid, text),
  public.choose_quotation(uuid, uuid, text),
  public.set_requisition_urgency(uuid, uuid, boolean, text, text)
from public, anon;
grant execute on function
  public.save_quotation(uuid, uuid, uuid, uuid, text, date, date, integer, text, boolean, text, jsonb),
  public.withdraw_quotation(uuid, uuid, text),
  public.choose_quotation(uuid, uuid, text),
  public.set_requisition_urgency(uuid, uuid, boolean, text, text)
to authenticated;
