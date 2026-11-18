-- AssetNXG v2 · fix: the daily overdue check couldn't mark a repair as
-- reported (the write trigger kept the old, empty mark), so Admins would
-- have been told again every day. Only the overdue check may set the mark
-- now; a new expected date still clears it, so a fresh delay is reported.

create or replace function private.outside_repair_before_write()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  w record;
  today date := private.org_today(new.organization_id);
begin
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
    if coalesce(current_setting('assetnxg.repair_overdue', true), '') <> 'on' then
      new.overdue_notified_at := case when new.expected_back_on is distinct from old.expected_back_on then null else old.overdue_notified_at end;
    end if;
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

create or replace function private.outside_repairs_overdue()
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
    perform set_config('assetnxg.repair_overdue', 'on', true);
    update public.outside_repairs set overdue_notified_at = now() where id = r.id;
    perform set_config('assetnxg.repair_overdue', '', true);
    n := n + 1;
  end loop;
  return n;
end;
$$;

revoke execute on function private.outside_repair_before_write(), private.outside_repairs_overdue() from public, anon, authenticated;
