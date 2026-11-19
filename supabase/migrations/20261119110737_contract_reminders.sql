-- Warranty & AMC module (06 §A): reminders before a contract ends.
--
-- Recording contracts is core; this module only reads them. Every morning
-- at 08:00 IST it finds contracts ending in one of the client's reminder
-- days (default 90, 60, 30, 7 and 0) and tells the Admins and the people
-- the covered assets are assigned to. Each reminder day goes out once per
-- contract end date: moving the end date starts the reminders again. A
-- contract that was renewed or marked "Not renewing" gets no more.

-- The client's reminder days, largest first (organizations.settings).
create function private.contract_reminder_days(p_org uuid)
returns integer[]
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (select array_agg(distinct x::integer order by x::integer desc)
       from public.organizations o,
            jsonb_array_elements_text(
              case when jsonb_typeof(o.settings -> 'contract_reminder_days') = 'array'
                   then o.settings -> 'contract_reminder_days' end) x
      where o.id = p_org and x ~ '^\d{1,3}$' and x::integer <= 365),
    array[90, 60, 30, 7, 0]);
$$;

-- Admins choose the days (Warranty & AMC page).
create function public.set_contract_reminder_days(p_org uuid, p_days integer[])
returns integer[]
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_days integer[];
begin
  if not private.has_role(p_org, 'admin') then
    raise exception 'Only Admins change the reminder days.' using errcode = '42501';
  end if;
  if not private.org_has_module(p_org, 'warranty_amc') then
    raise exception 'Warranty & AMC reminders aren''t switched on for this organisation.' using errcode = '42501';
  end if;
  select coalesce(array_agg(distinct d order by d desc), '{}') into v_days
  from unnest(p_days) d where d is not null;
  if cardinality(v_days) = 0 then
    raise exception 'Choose at least one reminder day.' using errcode = '22023';
  end if;
  if cardinality(v_days) > 8 then
    raise exception 'Choose at most 8 reminder days.' using errcode = '22023';
  end if;
  if exists (select 1 from unnest(v_days) d where d < 0 or d > 365) then
    raise exception 'Each reminder is 0 to 365 days before the end.' using errcode = '22023';
  end if;
  update public.organizations
  set settings = coalesce(settings, '{}'::jsonb) || jsonb_build_object('contract_reminder_days', to_jsonb(v_days))
  where id = p_org;
  return v_days;
end;
$$;

revoke all on function public.set_contract_reminder_days(uuid, integer[]) from public, anon;
grant execute on function public.set_contract_reminder_days(uuid, integer[]) to authenticated;

-- What was sent: one row per contract, end date and reminder day.
create table public.contract_reminders (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  contract_id uuid not null references public.contracts (id) on delete cascade,
  ends_on date not null,
  days_before integer not null check (days_before between 0 and 365),
  days_left integer not null,
  recipients integer not null default 0,
  sent_at timestamptz not null default now(),
  unique (contract_id, ends_on, days_before)
);
create index contract_reminders_org on public.contract_reminders (organization_id);

alter table public.contract_reminders enable row level security;

-- Admins see when a contract was last reminded; only the job writes.
create policy "admins read contract reminders" on public.contract_reminders
for select to authenticated
using (
  (select private.has_role(organization_id, 'admin'))
  and (select private.org_has_module(organization_id, 'warranty_amc'))
);
revoke all on public.contract_reminders from anon;
revoke insert, update, delete, truncate, trigger, references on public.contract_reminders from authenticated;

-- The daily job. Returns how many contracts it reminded about.
create function private.notify_contracts_expiring()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  r record;
  v_user uuid;
  v_sent integer;
  v_title text;
  v_body text;
  v_kind text;
  n integer := 0;
begin
  for r in
    with base as (
      select c.*, private.org_today(c.organization_id) as today,
             private.contract_reminder_days(c.organization_id) as offsets
      from public.contracts c
      join public.organizations o on o.id = c.organization_id and o.status = 'active'
      where not c.not_renewing
        and not exists (select 1 from public.contracts x where x.renewed_from_id = c.id)
        and private.org_has_module(c.organization_id, 'warranty_amc')
    ),
    due as (
      select b.*, b.ends_on - b.today as days_left,
             (select min(d) from unnest(b.offsets) d where d >= b.ends_on - b.today) as offset_day
      from base b
      -- Up to 3 days late, so a missed morning still sends the last one.
      where b.ends_on - b.today between -3 and (select max(d) from unnest(b.offsets) d)
    )
    select due.*, v.name as vendor_name
    from due
    left join public.vendors v on v.id = due.vendor_id
    where due.offset_day is not null
  loop
    insert into public.contract_reminders (organization_id, contract_id, ends_on, days_before, days_left)
    values (r.organization_id, r.id, r.ends_on, r.offset_day, r.days_left)
    on conflict (contract_id, ends_on, days_before) do nothing;
    if not found then
      continue; -- this reminder already went out
    end if;

    v_kind := case r.kind when 'amc' then 'AMC' when 'camc' then 'Comprehensive AMC'
                          when 'warranty' then 'Warranty' else 'Extended warranty' end;
    v_title := v_kind || ' ' || case
      when r.days_left > 1 then 'ends in ' || r.days_left || ' days'
      when r.days_left = 1 then 'ends tomorrow'
      when r.days_left = 0 then 'ends today'
      when r.days_left = -1 then 'ended yesterday'
      else 'ended ' || -r.days_left || ' days ago' end;
    v_body := concat_ws(' · ',
      coalesce(r.vendor_name, case when r.kind in ('amc', 'camc') then null else 'From the maker' end),
      cardinality(r.asset_ids) || case when cardinality(r.asset_ids) = 1 then ' asset' else ' assets' end,
      'ends ' || to_char(r.ends_on, 'DD-MM-YYYY'))
      || '. Renew it or mark it as not renewing.';

    v_sent := 0;
    for v_user in
      select distinct u from (
        select * from private.org_admin_ids(r.organization_id)
        union
        select a.assigned_to from public.assets a
        where a.organization_id = r.organization_id and a.id = any (r.asset_ids)
          and a.assigned_to is not null and not private.user_is_support(a.assigned_to)
      ) s(u)
    loop
      if private.notify(r.organization_id, v_user, 'contract_expiring', v_title, v_body, 'contracts', r.id, r.code) is not null then
        v_sent := v_sent + 1;
      end if;
    end loop;

    update public.contract_reminders set recipients = v_sent
    where contract_id = r.id and ends_on = r.ends_on and days_before = r.offset_day;
    n := n + 1;
  end loop;
  return n;
end;
$$;

revoke execute on function
  private.contract_reminder_days(uuid),
  private.notify_contracts_expiring()
from public, anon, authenticated;

-- 08:00 IST.
select cron.schedule('contracts-expiring', '30 2 * * *', 'select private.notify_contracts_expiring()');
