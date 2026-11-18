-- AssetNXG v2 · work orders (Phase 3, Maintenance / Housekeeping modules)
-- Rules: 02 "Work orders"; 03 §1 (WO-PM / WO-CR / WO-HK-YYYY-####, IST
-- year, made by the database on first assignment; "Pending Assignment"
-- before), §2 (asset status follows the work; checklist snapshot), §3
-- ("Can start from" window, enforced here), §4 (overdue), §6 (types,
-- sources, statuses, closing rules, assignment notifications), §7 (the
-- fixed 5-step housekeeping checklist).
--
-- - One table for preventive, corrective and housekeeping jobs. Preventive
--   and corrective need Maintenance; housekeeping needs Housekeeping.
-- - A job is numbered when first assigned (or created assigned), from one
--   counter per type and IST year, so the two paths never clash (v1 0058).
-- - Statuses: Scheduled → In Progress → Completed, or Cancelled (with a
--   reason). Completed and Cancelled are final. Starting or completing
--   needs an assignee; a recurring preventive job can't start before its
--   window opens.
-- - Closing: preventive needs the completion photo; corrective needs the
--   solution; required checklist steps and their photos must be done.
-- - The checklist is copied from the template when the job is made, so
--   later template edits don't change open jobs.
-- - Admins see and run every job; the person assigned sees their own.
--   Field-app actions (start, record, complete with photos) arrive with the
--   field app, through functions; nobody deletes a job (cancel instead).
-- - Follow-ups (next PM, next inspection, corrective from a failed
--   inspection) arrive with schedules and inspections.

create type public.work_kind as enum ('preventive', 'corrective', 'housekeeping');
create type public.work_source as enum ('scheduled', 'service_request', 'failed_inspection', 'routine');
create type public.work_status as enum ('scheduled', 'in_progress', 'completed', 'cancelled');
create type public.done_by as enum ('in_house', 'vendor');

create table public.work_orders (
  id                  uuid primary key default gen_random_uuid(),
  organization_id     uuid not null references public.organizations (id) on delete cascade,
  -- Null until first assigned ("Pending Assignment").
  code                text,
  kind                public.work_kind not null,
  title               text not null check (length(trim(title)) between 1 and 160),
  asset_id            uuid,
  room_id             uuid,
  priority            public.sla_priority not null default 'medium',
  source              public.work_source not null default 'routine',
  source_id           uuid,
  template_id         uuid,
  template_version    integer,
  repeats             public.repeat_interval,
  due_on              date not null,
  assigned_to         uuid references public.profiles (id) on delete set null,
  assigned_at         timestamptz,
  status              public.work_status not null default 'scheduled',
  issue_logged        text check (issue_logged is null or length(issue_logged) <= 2000),
  instructions        text check (instructions is null or length(instructions) <= 2000),
  checklist           jsonb not null default '[]'::jsonb check (private.valid_checklist_items(checklist)),
  checklist_responses jsonb not null default '{}'::jsonb check (jsonb_typeof(checklist_responses) = 'object'),
  diagnosis           text check (diagnosis is null or length(diagnosis) <= 2000),
  solution            text check (solution is null or length(solution) <= 2000),
  technician_remarks  text check (technician_remarks is null or length(technician_remarks) <= 2000),
  parts_used          jsonb not null default '[]'::jsonb check (jsonb_typeof(parts_used) = 'array' and jsonb_array_length(parts_used) <= 50),
  done_by             public.done_by not null default 'in_house',
  vendor_id           uuid,
  vendor_ticket_no    text check (vendor_ticket_no is null or length(vendor_ticket_no) <= 60),
  vendor_tech_name    text check (vendor_tech_name is null or length(vendor_tech_name) <= 120),
  vendor_tech_phone   text check (vendor_tech_phone is null or length(vendor_tech_phone) <= 30),
  vendor_service_on   date,
  vendor_remarks      text check (vendor_remarks is null or length(vendor_remarks) <= 1000),
  vendor_cost         numeric(14, 2) check (vendor_cost is null or vendor_cost >= 0),
  start_photo         text,
  completion_photo    text,
  started_at          timestamptz,
  completed_at        timestamptz,
  cancelled_at        timestamptz,
  cancel_reason       text check (cancel_reason is null or length(cancel_reason) <= 300),
  created_by          uuid references public.profiles (id) on delete set null,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  unique (organization_id, id),
  unique (organization_id, code),
  check ((status = 'cancelled') = (cancelled_at is not null)),
  check ((status = 'completed') = (completed_at is not null)),
  check (kind = 'preventive' or (template_id is null and repeats is null)),
  foreign key (organization_id, asset_id) references public.assets (organization_id, id) on delete restrict,
  foreign key (organization_id, room_id) references public.rooms (organization_id, id) on delete restrict,
  foreign key (organization_id, vendor_id) references public.vendors (organization_id, id) on delete restrict,
  foreign key (organization_id, template_id)
    references public.checklist_templates (organization_id, id) on delete set null (template_id)
);

create index work_orders_status_idx on public.work_orders (organization_id, kind, status, due_on);
create index work_orders_assigned_idx on public.work_orders (assigned_to, status);
create index work_orders_asset_idx on public.work_orders (organization_id, asset_id);
create index work_orders_room_idx on public.work_orders (organization_id, room_id);
create index work_orders_vendor_idx on public.work_orders (organization_id, vendor_id);
create index work_orders_template_idx on public.work_orders (organization_id, template_id);
create index work_orders_created_by_idx on public.work_orders (created_by);

-- Which module a kind of job needs.
create function private.work_module(k public.work_kind)
returns public.app_module
language sql
immutable
set search_path = ''
as $$
  select case when k = 'housekeeping' then 'housekeeping'::public.app_module else 'maintenance'::public.app_module end;
$$;

-- "Can start from": the day a recurring job's window opens (03 §3). Null =
-- no window (one-off jobs).
create function private.can_start_from(due date, r public.repeat_interval)
returns date
language sql
immutable
set search_path = ''
as $$
  select case r
    when 'weekly' then due - 1
    when 'monthly' then due - 7
    when 'quarterly' then due - 15
    when 'half_yearly' then (due - interval '1 month')::date
    when 'annually' then (due - interval '2 months')::date
    else null
  end;
$$;

-- The fixed room checklist for housekeeping (03 §7, v1 housekeeping.ts).
create function private.housekeeping_checklist()
returns jsonb
language sql
immutable
set search_path = ''
as $$
  select '[
    {"key":"dusting","text":"Dust desks, simulator cockpits & fixtures","response":"checkbox","mandatory":false,"photo_required":false},
    {"key":"mopping","text":"Sweep and wet mop entire floor with disinfectant","response":"checkbox","mandatory":false,"photo_required":false},
    {"key":"trash","text":"Empty waste bins & replace liner bags","response":"checkbox","mandatory":false,"photo_required":false},
    {"key":"sanitising","text":"Wipe door handles, switches & touchpoints","response":"checkbox","mandatory":false,"photo_required":false},
    {"key":"restroom","text":"Restroom deep-clean and supply replenishment","response":"checkbox","mandatory":false,"photo_required":false}
  ]'::jsonb;
$$;

-- The first checklist step still to do before closing, or null.
create function private.checklist_gap(items jsonb, responses jsonb)
returns text
language sql
immutable
set search_path = ''
as $$
  select case
    when (e ->> 'mandatory')::boolean
         and coalesce(nullif(trim(responses -> (e ->> 'key') ->> 'value'), ''), 'false') = 'false'
      then 'Finish the required step “' || (e ->> 'text') || '” first.'
    when (e ->> 'photo_required')::boolean
         and coalesce(nullif(responses -> (e ->> 'key') ->> 'photo', ''), '') = ''
      then 'Add the photo for “' || (e ->> 'text') || '” first.'
  end
  from jsonb_array_elements(items) e
  where ((e ->> 'mandatory')::boolean
         and coalesce(nullif(trim(responses -> (e ->> 'key') ->> 'value'), ''), 'false') = 'false')
     or ((e ->> 'photo_required')::boolean
         and coalesce(nullif(responses -> (e ->> 'key') ->> 'photo', ''), '') = '')
  limit 1;
$$;

create function private.work_order_before_write()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  t record;
  a record;
  today date;
  opens date;
  gap text;
begin
  today := private.org_today(new.organization_id);

  if tg_op = 'INSERT' then
    new.created_by := auth.uid();
    new.created_at := now();
    if new.status <> 'scheduled' then
      raise exception 'A new job starts as Scheduled.' using errcode = '22023';
    end if;

    -- The checklist is a copy taken now (03 §2): the template's for
    -- preventive jobs, the fixed room list for housekeeping.
    if new.template_id is not null then
      select c.kind, c.items, c.repeats, c.version into t
      from public.checklist_templates c
      where c.id = new.template_id and c.organization_id = new.organization_id;
      if not found or t.kind <> 'pm' then
        raise exception 'Choose a PM checklist of this organisation.' using errcode = '23503';
      end if;
      new.checklist := t.items;
      new.template_version := t.version;
      new.repeats := coalesce(new.repeats, t.repeats);
    elsif new.kind = 'housekeeping' then
      new.checklist := private.housekeeping_checklist();
    else
      new.checklist := '[]'::jsonb;
    end if;
  else
    if old.status in ('completed', 'cancelled') then
      raise exception 'This job is %; it can''t be changed.',
        case when old.status = 'completed' then 'completed' else 'cancelled' end
        using errcode = '22023';
    end if;
    new.organization_id := old.organization_id;
    new.kind := old.kind;
    new.code := old.code;
    new.source := old.source;
    new.source_id := old.source_id;
    new.template_id := old.template_id;
    new.template_version := old.template_version;
    new.repeats := old.repeats;
    new.checklist := old.checklist;
    new.created_by := old.created_by;
    new.created_at := old.created_at;
    new.started_at := old.started_at;
    new.completed_at := old.completed_at;
    new.cancelled_at := old.cancelled_at;
  end if;

  new.title := trim(new.title);
  new.issue_logged := nullif(trim(new.issue_logged), '');
  new.instructions := nullif(trim(new.instructions), '');
  new.diagnosis := nullif(trim(new.diagnosis), '');
  new.solution := nullif(trim(new.solution), '');
  new.technician_remarks := nullif(trim(new.technician_remarks), '');
  new.cancel_reason := nullif(trim(new.cancel_reason), '');

  -- Where: an asset's room unless another is given; both of this client.
  if new.asset_id is not null then
    select x.room_id, x.status into a from public.assets x
    where x.id = new.asset_id and x.organization_id = new.organization_id;
    if not found then
      raise exception 'Choose an asset of this organisation.' using errcode = '23503';
    end if;
    if tg_op = 'INSERT' and a.status = 'retired' then
      raise exception 'This asset is retired; it takes no new jobs.' using errcode = '22023';
    end if;
    new.room_id := coalesce(new.room_id, a.room_id);
  end if;
  if new.kind = 'housekeeping' and new.room_id is null then
    raise exception 'Choose the room to clean.' using errcode = '22023';
  end if;
  if new.kind <> 'housekeeping' and new.asset_id is null and new.room_id is null then
    raise exception 'Choose the asset or the room the job is for.' using errcode = '22023';
  end if;

  -- The person assigned: staff of this client who can be given work.
  if new.assigned_to is distinct from (case when tg_op = 'UPDATE' then old.assigned_to end) then
    if new.assigned_to is not null then
      if not private.is_staff_member(new.organization_id, new.assigned_to) then
        raise exception 'Assign it to a staff member of this organisation.' using errcode = '22023';
      end if;
      new.assigned_at := now();
    else
      if tg_op = 'UPDATE' and old.status = 'in_progress' then
        raise exception 'A job under way needs someone assigned. Reassign it instead.' using errcode = '22023';
      end if;
      new.assigned_at := null;
    end if;
  elsif tg_op = 'UPDATE' then
    new.assigned_at := old.assigned_at;
  end if;

  -- Numbered on first assignment (or when created assigned), never changed.
  if new.code is null and new.assigned_to is not null then
    new.code := private.make_number(
      new.organization_id,
      'wo_' || new.kind::text,
      case new.kind when 'preventive' then 'WO-PM' when 'corrective' then 'WO-CR' else 'WO-HK' end,
      true
    );
  end if;

  -- Status changes.
  if tg_op = 'UPDATE' and new.status <> old.status then
    if new.status = 'scheduled' then
      raise exception 'A job can''t go back to Scheduled.' using errcode = '22023';
    end if;

    if new.status in ('in_progress', 'completed') then
      if new.assigned_to is null then
        raise exception 'Assign someone first.' using errcode = '22023';
      end if;
      opens := private.can_start_from(new.due_on, new.repeats);
      if new.kind = 'preventive' and opens is not null and today < opens then
        raise exception 'This job can start from %.', to_char(opens, 'DD-MM-YYYY') using errcode = '22023';
      end if;
    end if;

    if new.status = 'in_progress' then
      new.started_at := now();
    elsif new.status = 'completed' then
      if new.kind = 'housekeeping' then
        new.solution := coalesce(new.solution, 'Room sanitised, mopped, dusted, waste cleared and supplies replenished.');
      end if;
      if new.kind = 'preventive' and new.completion_photo is null then
        raise exception 'Add the completion photo first.' using errcode = '22023';
      end if;
      if new.kind = 'corrective' and new.solution is null then
        raise exception 'Say what was done to fix it.' using errcode = '22023';
      end if;
      gap := private.checklist_gap(new.checklist, new.checklist_responses);
      if gap is not null then
        raise exception '%', gap using errcode = '22023';
      end if;
      new.started_at := coalesce(new.started_at, now());
      new.completed_at := now();
    elsif new.status = 'cancelled' then
      if new.cancel_reason is null then
        raise exception 'Say why the job is cancelled.' using errcode = '22023';
      end if;
      new.cancelled_at := now();
    end if;
  end if;

  if new.done_by = 'in_house' then
    new.vendor_id := null;
    new.vendor_ticket_no := null;
    new.vendor_tech_name := null;
    new.vendor_tech_phone := null;
    new.vendor_service_on := null;
    new.vendor_remarks := null;
    new.vendor_cost := null;
  end if;

  return new;
end;
$$;

create trigger work_orders_before_write before insert or update on public.work_orders
  for each row execute function private.work_order_before_write();
create trigger work_orders_updated_at before update on public.work_orders
  for each row execute function private.set_updated_at();
create trigger work_orders_audit after insert or update or delete on public.work_orders
  for each row execute function private.audit_row();

-- After a save: the asset's status follows the work (03 §2), and the person
-- newly assigned is told (03 §6).
create function private.work_order_after_write()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  next_status public.asset_status;
  newly_assigned boolean;
begin
  newly_assigned := new.assigned_to is not null
    and (tg_op = 'INSERT' or new.assigned_to is distinct from old.assigned_to);

  if new.asset_id is not null then
    if new.status = 'in_progress' and (tg_op = 'INSERT' or old.status <> 'in_progress') then
      next_status := 'under_maintenance';
    elsif new.status = 'completed' and (tg_op = 'INSERT' or old.status <> 'completed') then
      next_status := 'operational';
    elsif new.kind = 'corrective' and new.status = 'scheduled' and newly_assigned
          and (tg_op = 'INSERT' or old.assigned_to is null) then
      next_status := 'under_maintenance';
    end if;
    if next_status is not null then
      update public.assets x set status = next_status
      where x.id = new.asset_id and x.status not in ('retired', 'in_storage') and x.status <> next_status;
    end if;
  end if;

  if newly_assigned and new.status in ('scheduled', 'in_progress') and new.assigned_to is distinct from auth.uid() then
    perform private.notify(
      new.organization_id, new.assigned_to, 'wo_assigned',
      'Work assigned: ' || new.title,
      case when new.due_on is not null then 'Due ' || to_char(new.due_on, 'DD-MM-YYYY') end,
      'work_orders', new.id, new.code
    );
  end if;
  return null;
end;
$$;

create trigger work_orders_after_write after insert or update on public.work_orders
  for each row execute function private.work_order_after_write();

-- A checklist template used by an open job can't be deleted (03 §2).
create or replace function private.template_before_delete()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  names text;
  n integer;
begin
  if not exists (select 1 from public.organizations o where o.id = old.organization_id) then
    return old;
  end if;
  select count(*), string_agg(s.name::text, ', ' order by s.name) into n, names
  from public.sub_categories s
  where s.organization_id = old.organization_id and s.template_ids @> array[old.id];
  if n > 0 then
    raise exception 'Used by % (%). Remove it there first.',
      case when n = 1 then '1 sub-category' else n || ' sub-categories' end, names
      using errcode = '23503';
  end if;
  select count(*) into n from public.work_orders w
  where w.organization_id = old.organization_id and w.template_id = old.id
    and w.status in ('scheduled', 'in_progress');
  if n > 0 then
    raise exception '% still % it. Finish or cancel them first.',
      case when n = 1 then '1 open job' else n || ' open jobs' end,
      case when n = 1 then 'uses' else 'use' end
      using errcode = '23503';
  end if;
  return old;
end;
$$;

-- ─────────────────────────────────────────────────────────────────────────
-- Row-level security: Admins run every job; the person assigned sees their
-- own; only with the job's module on. No deletes (cancel instead).
-- ─────────────────────────────────────────────────────────────────────────

alter table public.work_orders enable row level security;

create policy "admins and assignees read work orders" on public.work_orders for select to authenticated
  using (
    (
      organization_id in (select private.my_org_ids_with_role(array['admin']::public.app_role[]))
      or (assigned_to = (select auth.uid()) and organization_id in (select private.my_staff_org_ids()))
    )
    and private.org_has_module(organization_id, private.work_module(kind))
  );
create policy "admins add work orders" on public.work_orders for insert to authenticated
  with check (
    organization_id in (select private.my_org_ids_with_role(array['admin']::public.app_role[]))
    and private.org_has_module(organization_id, private.work_module(kind))
  );
create policy "admins change work orders" on public.work_orders for update to authenticated
  using (
    organization_id in (select private.my_org_ids_with_role(array['admin']::public.app_role[]))
    and private.org_has_module(organization_id, private.work_module(kind))
  )
  with check (
    organization_id in (select private.my_org_ids_with_role(array['admin']::public.app_role[]))
    and private.org_has_module(organization_id, private.work_module(kind))
  );

revoke all on public.work_orders from anon;
revoke insert, update, delete on public.work_orders from authenticated;

grant insert (organization_id, kind, title, asset_id, room_id, priority, source, source_id, template_id, repeats,
              due_on, assigned_to, issue_logged, instructions)
  on public.work_orders to authenticated;
grant update (title, asset_id, room_id, priority, due_on, assigned_to, status, issue_logged, instructions,
              diagnosis, solution, technician_remarks, parts_used, done_by, vendor_id, vendor_ticket_no,
              vendor_tech_name, vendor_tech_phone, vendor_service_on, vendor_remarks, vendor_cost, cancel_reason)
  on public.work_orders to authenticated;

revoke execute on function
  private.work_order_before_write(),
  private.work_order_after_write()
from public, anon, authenticated;
