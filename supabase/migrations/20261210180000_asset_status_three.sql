-- Asset status: only Operational, Under maintenance and Retired (owner, 10-12-2026).
-- "In storage" is removed. No asset used it when this was written; any that did
-- would become Operational.
--
-- Postgres can't drop a value from an enum, so the type is made again and the
-- one column that uses it (assets.status) is moved across. The things that
-- depend on that column (its default, the retired check and the "update of
-- status" trigger) are dropped first and put back after.

drop trigger assets_retired_schedules on public.assets;
alter table public.assets drop constraint assets_check2;
alter table public.assets alter column status drop default;

alter type public.asset_status rename to asset_status_old;
create type public.asset_status as enum ('operational', 'under_maintenance', 'retired');

alter table public.assets
  alter column status type public.asset_status
  using (case when status::text = 'in_storage' then 'operational' else status::text end)::public.asset_status;

alter table public.assets alter column status set default 'operational';
alter table public.assets add constraint assets_check2
  check ((status = 'retired') = (retired_on is not null));

create trigger assets_retired_schedules
  after update of status on public.assets
  for each row execute function private.asset_retired_schedules();

-- Work orders set the asset's status; they named 'in_storage', which no longer exists.
create or replace function private.work_order_after_write()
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
      where x.id = new.asset_id and x.status <> 'retired' and x.status <> next_status;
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

drop type public.asset_status_old;
