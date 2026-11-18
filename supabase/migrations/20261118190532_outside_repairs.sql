-- AssetNXG v2 · outside repairs (Phase 3, Outside repairs module)
-- Rules: 02 "Outside repairs" (register OSR-YYYY-####: scope component /
-- complete asset, component, fault, sent by technician / vendor, vendor,
-- sent date, expected return, dispatch ref (gate pass / challan), vendor's
-- job no., estimated cost, dispatch photo; return: date, outcome repaired /
-- replaced by vendor / not repairable, actual cost, remarks, photo; overdue;
-- started from a job), 03 §1 (number by the database), §6 (each send-out is
-- tied to its work order; only Admins and that job's technician see or
-- record them; a work order can't be completed while anything is still out;
-- Admins are alerted when something is sent out, and once when its
-- expected return date passes, checked at 09:00 IST), 04 (cron 30 3 * * *).
--
-- - Sent from an open preventive or corrective job (not housekeeping).
-- - A returned repair is final. Nobody deletes one.
-- - The overdue check runs daily from pg_cron (03:30 UTC = 09:00 IST) and
--   tells each client's Admins once per repair.

create extension if not exists pg_cron with schema pg_catalog;

create type public.repair_scope as enum ('component', 'complete_asset');
create type public.repair_sent_by as enum ('technician', 'vendor');
create type public.repair_status as enum ('out', 'returned');
create type public.repair_outcome as enum ('repaired', 'replaced', 'not_repairable');

create table public.outside_repairs (
  id                   uuid primary key default gen_random_uuid(),
  organization_id      uuid not null references public.organizations (id) on delete cascade,
  code                 text not null default '',
  work_order_id        uuid not null,
  asset_id             uuid,
  scope                public.repair_scope not null default 'component',
  component_name       text check (component_name is null or length(component_name) <= 120),
  fault                text check (fault is null or length(fault) <= 1000),
  sent_by              public.repair_sent_by not null default 'technician',
  vendor_id            uuid not null,
  sent_on              date not null,
  expected_back_on     date not null,
  dispatch_ref         text check (dispatch_ref is null or length(dispatch_ref) <= 60),
  vendor_ref           text check (vendor_ref is null or length(vendor_ref) <= 60),
  estimated_cost       numeric(14, 2) check (estimated_cost is null or estimated_cost >= 0),
  dispatch_photo       text,
  status               public.repair_status not null default 'out',
  returned_on          date,
  outcome              public.repair_outcome,
  actual_cost          numeric(14, 2) check (actual_cost is null or actual_cost >= 0),
  return_remarks       text check (return_remarks is null or length(return_remarks) <= 1000),
  return_photo         text,
  recorded_by          uuid references public.profiles (id) on delete set null,
  returned_by          uuid references public.profiles (id) on delete set null,
  overdue_notified_at  timestamptz,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now(),
  unique (organization_id, id),
  unique (organization_id, code),
  check (expected_back_on >= sent_on),
  check ((status = 'returned') = (returned_on is not null)),
  check ((status = 'returned') = (outcome is not null)),
  check (returned_on is null or returned_on >= sent_on),
  check (scope = 'complete_asset' or component_name is not null),
  foreign key (organization_id, work_order_id) references public.work_orders (organization_id, id) on delete restrict,
  foreign key (organization_id, asset_id) references public.assets (organization_id, id) on delete restrict,
  foreign key (organization_id, vendor_id) references public.vendors (organization_id, id) on delete restrict
);

create index outside_repairs_status_idx on public.outside_repairs (organization_id, status, expected_back_on);
create index outside_repairs_work_order_idx on public.outside_repairs (organization_id, work_order_id);
create index outside_repairs_asset_idx on public.outside_repairs (organization_id, asset_id);
create index outside_repairs_vendor_idx on public.outside_repairs (organization_id, vendor_id);
create index outside_repairs_recorded_by_idx on public.outside_repairs (recorded_by);
create index outside_repairs_returned_by_idx on public.outside_repairs (returned_by);

create function private.outside_repair_before_write()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  w record;
  today date := private.org_today(new.organization_id);
begin
  -- Links cleared by their foreign keys (a person deleted).
  if tg_op = 'UPDATE' and pg_trigger_depth() > 1
     and (to_jsonb(new) - 'recorded_by' - 'returned_by' - 'updated_at' - 'overdue_notified_at')
       = (to_jsonb(old) - 'recorded_by' - 'returned_by' - 'updated_at' - 'overdue_notified_at') then
    return new;
  end if;

  if tg_op = 'INSERT' then
    select x.kind, x.status, x.asset_id into w from public.work_orders x
    where x.id = new.work_order_id and x.organization_id = new.organization_id;
    if not found then
      raise exception 'Choose a job of this organisation.' using errcode = '23503';
    end if;
    if w.kind = 'housekeeping' then
      raise exception 'Only maintenance jobs send things out for repair.' using errcode = '22023';
    end if;
    if w.status not in ('scheduled', 'in_progress') then
      raise exception 'The job is already closed; open a new one to send something out.' using errcode = '22023';
    end if;
    new.code := private.make_number(new.organization_id, 'outside_repair', 'OSR', true);
    new.asset_id := w.asset_id;
    new.recorded_by := auth.uid();
    new.created_at := now();
    new.status := 'out';
    new.returned_on := null;
    new.outcome := null;
    new.actual_cost := null;
    new.return_remarks := null;
    new.return_photo := null;
    new.returned_by := null;
    new.overdue_notified_at := null;
    if new.sent_on > today then
      raise exception 'The sent date can''t be in the future.' using errcode = '22023';
    end if;
  else
    if old.status = 'returned' then
      raise exception 'This repair is back; it can''t be changed.' using errcode = '22023';
    end if;
    new.organization_id := old.organization_id;
    new.code := old.code;
    new.work_order_id := old.work_order_id;
    new.asset_id := old.asset_id;
    new.recorded_by := old.recorded_by;
    new.created_at := old.created_at;
    new.overdue_notified_at := case when new.expected_back_on is distinct from old.expected_back_on then null else old.overdue_notified_at end;
    if new.status = 'returned' then
      if new.returned_on is null or new.outcome is null then
        raise exception 'Enter the date it came back and the outcome.' using errcode = '22023';
      end if;
      if new.returned_on > today then
        raise exception 'The return date can''t be in the future.' using errcode = '22023';
      end if;
      new.returned_by := auth.uid();
    else
      new.returned_on := null;
      new.outcome := null;
      new.returned_by := null;
    end if;
  end if;

  if new.scope = 'complete_asset' then
    new.component_name := null;
  end if;
  new.component_name := nullif(trim(new.component_name), '');
  new.fault := nullif(trim(new.fault), '');
  new.dispatch_ref := nullif(trim(new.dispatch_ref), '');
  new.vendor_ref := nullif(trim(new.vendor_ref), '');
  new.return_remarks := nullif(trim(new.return_remarks), '');
  if new.scope = 'component' and new.component_name is null then
    raise exception 'Name the part that was sent.' using errcode = '22023';
  end if;
  if new.expected_back_on < new.sent_on then
    raise exception 'It can''t be expected back before it was sent.' using errcode = '22023';
  end if;
  return new;
end;
$$;

create trigger outside_repairs_before_write before insert or update on public.outside_repairs
  for each row execute function private.outside_repair_before_write();
create trigger outside_repairs_updated_at before update on public.outside_repairs
  for each row execute function private.set_updated_at();
create trigger outside_repairs_audit after insert or update or delete on public.outside_repairs
  for each row execute function private.audit_row();

-- The client's Admins (not support logins), for alerts.
create function private.org_admin_ids(p_org uuid)
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select m.user_id from public.memberships m
  where m.organization_id = p_org and 'admin' = any (m.roles)
    and not m.support_access and not private.user_is_support(m.user_id);
$$;

-- Admins are told when something is sent out (03 §6).
create function private.outside_repair_after_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  admin_id uuid;
  what text;
  vendor_name text;
begin
  select v.name into vendor_name from public.vendors v where v.id = new.vendor_id;
  what := coalesce(new.component_name, (select a.name from public.assets a where a.id = new.asset_id), 'An item');
  for admin_id in select * from private.org_admin_ids(new.organization_id) loop
    if admin_id is distinct from auth.uid() then
      perform private.notify(
        new.organization_id, admin_id, 'outside_repair_sent',
        'Sent for repair: ' || what,
        'To ' || coalesce(vendor_name, 'a vendor') || ', expected back ' || to_char(new.expected_back_on, 'DD-MM-YYYY'),
        'outside_repairs', new.id, new.code
      );
    end if;
  end loop;
  return null;
end;
$$;

create trigger outside_repairs_after_insert after insert on public.outside_repairs
  for each row execute function private.outside_repair_after_insert();

-- A work order can't be completed while anything is still out (03 §6).
create function private.work_order_block_open_repairs()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  open_codes text;
begin
  if new.status = 'completed' and old.status <> 'completed' then
    select string_agg(r.code, ', ' order by r.code) into open_codes
    from public.outside_repairs r
    where r.organization_id = new.organization_id and r.work_order_id = new.id and r.status = 'out';
    if open_codes is not null then
      raise exception 'Still out for repair (%). Record its return first.', open_codes using errcode = '22023';
    end if;
  end if;
  return new;
end;
$$;

create trigger work_orders_block_open_repairs before update of status on public.work_orders
  for each row execute function private.work_order_block_open_repairs();

-- Daily at 09:00 IST: tell Admins once about each repair past its
-- expected return date. Returns how many repairs were reported.
create function private.outside_repairs_overdue()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  r record;
  admin_id uuid;
  n integer := 0;
begin
  for r in
    select x.*, coalesce(x.component_name, a.name, 'An item') as what, v.name as vendor_name
    from public.outside_repairs x
    join public.organizations o on o.id = x.organization_id and o.status = 'active'
    left join public.assets a on a.id = x.asset_id
    left join public.vendors v on v.id = x.vendor_id
    where x.status = 'out' and x.overdue_notified_at is null
      and x.expected_back_on < private.org_today(x.organization_id)
      and private.org_has_module(x.organization_id, 'outside_repairs')
    for update of x skip locked
  loop
    for admin_id in select * from private.org_admin_ids(r.organization_id) loop
      perform private.notify(
        r.organization_id, admin_id, 'outside_repair_overdue',
        'Overdue from repair: ' || r.what,
        coalesce(r.vendor_name, 'The vendor') || ' was to return it by ' || to_char(r.expected_back_on, 'DD-MM-YYYY'),
        'outside_repairs', r.id, r.code
      );
    end loop;
    update public.outside_repairs set overdue_notified_at = now() where id = r.id;
    n := n + 1;
  end loop;
  return n;
end;
$$;

select cron.schedule('outside-repairs-overdue', '30 3 * * *', $$select private.outside_repairs_overdue()$$);

-- Plain reason when a vendor with repairs on record is deleted.
create function private.outside_repair_refs_before_delete()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  n integer;
begin
  if not exists (select 1 from public.organizations o where o.id = old.organization_id) then
    return old;
  end if;
  select count(*) into n from public.outside_repairs r where r.vendor_id = old.id;
  if n > 0 then
    raise exception 'This vendor has % on record, so it can''t be deleted.',
      case when n = 1 then '1 outside repair' else n || ' outside repairs' end
      using errcode = '23503';
  end if;
  return old;
end;
$$;

create trigger vendors_before_delete_outside_repairs before delete on public.vendors
  for each row execute function private.outside_repair_refs_before_delete();

-- ─────────────────────────────────────────────────────────────────────────
-- Row-level security: Admins, and the technician of the repair's job.
-- Outside repairs module. Nobody deletes.
-- ─────────────────────────────────────────────────────────────────────────

alter table public.outside_repairs enable row level security;

create function private.is_job_technician(p_job uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.work_orders w where w.id = p_job and w.assigned_to = (select auth.uid()));
$$;

create policy "admins and the job's technician read outside repairs" on public.outside_repairs for select to authenticated
  using (
    (
      organization_id in (select private.my_org_ids_with_role(array['admin']::public.app_role[]))
      or (organization_id in (select private.my_staff_org_ids()) and private.is_job_technician(work_order_id))
    )
    and (select private.org_has_module(organization_id, 'outside_repairs'))
  );
create policy "admins and the job's technician send items out" on public.outside_repairs for insert to authenticated
  with check (
    (
      organization_id in (select private.my_org_ids_with_role(array['admin']::public.app_role[]))
      or (organization_id in (select private.my_staff_org_ids()) and private.is_job_technician(work_order_id))
    )
    and (select private.org_has_module(organization_id, 'outside_repairs'))
  );
create policy "admins and the job's technician record returns" on public.outside_repairs for update to authenticated
  using (
    (
      organization_id in (select private.my_org_ids_with_role(array['admin']::public.app_role[]))
      or (organization_id in (select private.my_staff_org_ids()) and private.is_job_technician(work_order_id))
    )
    and (select private.org_has_module(organization_id, 'outside_repairs'))
  )
  with check (
    (
      organization_id in (select private.my_org_ids_with_role(array['admin']::public.app_role[]))
      or (organization_id in (select private.my_staff_org_ids()) and private.is_job_technician(work_order_id))
    )
    and (select private.org_has_module(organization_id, 'outside_repairs'))
  );

revoke all on public.outside_repairs from anon;
revoke insert, update, delete on public.outside_repairs from authenticated;
grant insert (organization_id, work_order_id, scope, component_name, fault, sent_by, vendor_id, sent_on, expected_back_on,
              dispatch_ref, vendor_ref, estimated_cost)
  on public.outside_repairs to authenticated;
grant update (expected_back_on, dispatch_ref, vendor_ref, estimated_cost, status, returned_on, outcome, actual_cost, return_remarks)
  on public.outside_repairs to authenticated;

revoke execute on function
  private.outside_repair_before_write(),
  private.outside_repair_after_insert(),
  private.work_order_block_open_repairs(),
  private.outside_repairs_overdue(),
  private.outside_repair_refs_before_delete(),
  private.org_admin_ids(uuid)
from public, anon, authenticated;
revoke execute on function private.is_job_technician(uuid) from public, anon;
grant execute on function private.is_job_technician(uuid) to authenticated;
