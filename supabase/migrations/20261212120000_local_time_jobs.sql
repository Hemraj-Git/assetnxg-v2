-- Reminders and auto check-out at each client's local time (owner, 11-12-2026).
--
-- Until now ten pg_cron jobs ran at fixed UTC times that suited India only
-- (08:00, 08:30 and 09:00 IST; auto check-out at 23:59 IST). Now one job runs
-- every 15 minutes and, for each client, starts each daily reminder once its
-- local clock has passed the reminder's time and it hasn't run on that local
-- date yet. So it catches up after a missed run, never repeats on the same
-- day, and works in any zone: +05:30, +05:45, and zones with summer time.
--
-- Auto check-out: anyone still checked in from before the client's local
-- midnight is checked out as of 23:59:59 on the day they checked in (the
-- note already says "at 11:59 PM"). Past bookings are marked Completed on
-- every run, as before.
--
-- Each reminder function keeps its name and body; a version taking the
-- client (p_org) is added beside it, and the old one now calls it for every
-- client, so existing callers and tests work unchanged.

-- ── What has run, per client and local date ────────────────────────────
create table private.scheduled_job_runs (
  organization_id uuid not null references public.organizations (id) on delete cascade,
  job             text not null,
  local_date      date not null,
  ran_at          timestamptz not null default now(),
  result          integer,
  primary key (organization_id, job, local_date)
);
alter table private.scheduled_job_runs enable row level security;
revoke all on private.scheduled_job_runs from public, anon, authenticated;

-- ── The daily reminders and their local times (the old UTC times in IST) ─
create function private.daily_jobs()
returns table (job text, fn text, at_local time)
language sql
immutable
set search_path = ''
as $$
  values
    ('assign-reminders',             'remind_unassigned',          time '08:00'),
    ('contracts-expiring',           'notify_contracts_expiring',  time '08:00'),
    ('due-today',                    'notify_due_today',           time '08:00'),
    ('approval-reminders',           'remind_pending_approvals',   time '08:30'),
    ('asset-registration-reminders', 'remind_unregistered_assets', time '09:00'),
    ('delivery-reminders',           'remind_overdue_deliveries',  time '09:00'),
    ('evaluation-reminders',         'remind_vendor_evaluations',  time '09:00'),
    ('outside-repairs-overdue',      'outside_repairs_overdue',    time '09:00'),
    ('payment-reminders',            'remind_payments',            time '09:00')
$$;
revoke execute on function private.daily_jobs() from public, anon, authenticated;

-- ── The nine daily reminders, per client ────────────────────────────────
-- Bodies unchanged except one filter on the client join: "and (p_org is null
-- or o.id = p_org)". The no-argument versions run them for every client.

-- notify_due_today (from 20261118194918_push_and_due_today.sql)
create function private.notify_due_today(p_org uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  r record;
  n integer := 0;
begin
  for r in
    with due as (
      select w.organization_id as org, w.assigned_to as uid, 'work_orders'::text as tbl, w.id, w.code as num,
             coalesce(a.name, w.title) as what, 1 as pm, 0 as insp
      from public.work_orders w
      left join public.assets a on a.id = w.asset_id
      where w.kind = 'preventive' and w.status in ('scheduled', 'in_progress') and w.assigned_to is not null
        and w.due_on = private.org_today(w.organization_id)
        and private.org_has_module(w.organization_id, 'maintenance')
      union all
      select i.organization_id, i.assigned_to, 'inspections', i.id, i.code, coalesce(a.name, i.title), 0, 1
      from public.inspections i
      left join public.assets a on a.id = i.asset_id
      where i.status in ('scheduled', 'in_progress') and i.assigned_to is not null
        and i.due_on = private.org_today(i.organization_id)
        and private.org_has_module(i.organization_id, 'inspections')
    )
    select d.org, d.uid, sum(d.pm)::int as pms, sum(d.insp)::int as insps, count(*)::int as total,
           string_agg(coalesce(d.num, 'Pending Assignment') || ' ' || d.what, '; ' order by d.num) as items,
           min(d.tbl) as one_tbl, max(d.tbl) as other_tbl,
           (array_agg(d.id))[1] as one_id, (array_agg(d.num))[1] as one_num
    from due d
    join public.organizations o on o.id = d.org and o.status = 'active' and (p_org is null or o.id = p_org)
    join public.memberships m on m.organization_id = d.org and m.user_id = d.uid
    where not exists (
      select 1 from public.notifications x
      where x.user_id = d.uid and x.organization_id = d.org and x.type = 'due_today'
        and x.created_at >= (private.org_today(d.org)::timestamp at time zone private.org_time_zone(d.org))
    )
    group by d.org, d.uid
  loop
    perform private.notify(
      r.org, r.uid, 'due_today',
      'Due today: ' || concat_ws(', ',
        case when r.pms = 1 then '1 preventive job' when r.pms > 1 then r.pms || ' preventive jobs' end,
        case when r.insps = 1 then '1 inspection' when r.insps > 1 then r.insps || ' inspections' end),
      left(r.items, 300),
      case when r.one_tbl = r.other_tbl then r.one_tbl end,
      case when r.total = 1 then r.one_id end,
      case when r.total = 1 then r.one_num end
    );
    n := n + 1;
  end loop;
  return n;
end;
$$;

create or replace function private.notify_due_today()
returns integer
language sql
security definer
set search_path = ''
as $$
  select private.notify_due_today(null::uuid);
$$;

revoke execute on function private.notify_due_today(uuid) from public, anon, authenticated;
revoke execute on function private.notify_due_today() from public, anon, authenticated;

-- remind_pending_approvals (from 20261124160000_procurement_workflow_v2.sql)
create function private.remind_pending_approvals(p_org uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  a public.approvals;
  s record;
  v_user uuid;
  n integer := 0;
begin
  for a in
    select x.* from public.approvals x
    join public.procurement_settings st on st.organization_id = x.organization_id and st.approval_reminder_days > 0
    join public.organizations o on o.id = x.organization_id and o.status = 'active' and (p_org is null or o.id = p_org)
    where x.status = 'pending'
      and x.pending_since < now() - make_interval(days => st.approval_reminder_days)
      and (x.reminded_at is null or x.reminded_at < now() - make_interval(days => st.approval_reminder_days))
      and private.org_has_module(x.organization_id, 'procurement')
    for update of x skip locked
  loop
    select * into s from private.approval_subject(a.entity_table, a.entity_id);
    for v_user in select * from private.approval_deciders(a) loop
      perform private.notify(a.organization_id, v_user, 'approval_requested',
        'Still waiting for you: ' || s.code,
        s.title || ' · ' || a.label || ' · waiting since ' || to_char(a.pending_since at time zone
          (select o.time_zone from public.organizations o where o.id = a.organization_id), 'DD-MM-YYYY'),
        a.entity_table, a.entity_id, s.code);
    end loop;
    update public.approvals set reminded_at = now() where id = a.id;
    n := n + 1;
  end loop;
  return n;
end;
$$;

create or replace function private.remind_pending_approvals()
returns integer
language sql
security definer
set search_path = ''
as $$
  select private.remind_pending_approvals(null::uuid);
$$;

revoke execute on function private.remind_pending_approvals(uuid) from public, anon, authenticated;
revoke execute on function private.remind_pending_approvals() from public, anon, authenticated;

-- remind_unregistered_assets (from 20261128120000_procurement_types.sql)
create function private.remind_unregistered_assets(p_org uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  x record;
  n integer := 0;
begin
  for x in
    select u.organization_id, u.requester_id, u.requisition_id, r.code, count(*) as units
    from public.issued_units u
    join public.requisitions r on r.id = u.requisition_id
    join public.organizations o on o.id = u.organization_id and o.status = 'active' and (p_org is null or o.id = p_org)
    where u.registered_at is null and u.requester_id is not null
      and u.created_at < now() - interval '2 days'
      and (u.reminded_on is null or u.reminded_on < private.org_today(u.organization_id))
    group by u.organization_id, u.requester_id, u.requisition_id, r.code
  loop
    perform private.notify(x.organization_id, x.requester_id, 'procurement_task', 'Still to register: ' || x.code,
      x.units || case when x.units = 1 then ' asset is' else ' assets are' end || ' waiting for where ' ||
      case when x.units = 1 then 'it is' else 'they are' end || ' and the serial number.', 'requisitions', x.requisition_id, x.code);
    update public.issued_units set reminded_on = private.org_today(x.organization_id)
    where requisition_id = x.requisition_id and requester_id = x.requester_id and registered_at is null;
    n := n + 1;
  end loop;
  return n;
end;
$$;

create or replace function private.remind_unregistered_assets()
returns integer
language sql
security definer
set search_path = ''
as $$
  select private.remind_unregistered_assets(null::uuid);
$$;

revoke execute on function private.remind_unregistered_assets(uuid) from public, anon, authenticated;
revoke execute on function private.remind_unregistered_assets() from public, anon, authenticated;

-- remind_unassigned (from 20261210130100_assign_reminders.sql)
create function private.remind_unassigned(p_org uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  r record;
  admin uuid;
  n integer := 0;
begin
  for r in
    with work as (
      select i.organization_id as org, 'inspection'::text as kind, i.id, i.code as num,
             coalesce(a.name, i.title) as what, i.due_on
      from public.inspections i
      left join public.assets a on a.id = i.asset_id
      where i.status = 'scheduled' and i.assigned_to is null
        and i.due_on <= private.org_today(i.organization_id) + 7
        and private.org_has_module(i.organization_id, 'inspections')
      union all
      select w.organization_id, 'pm', w.id, w.code, coalesce(a.name, w.title), w.due_on
      from public.work_orders w
      left join public.assets a on a.id = w.asset_id
      where w.kind = 'preventive' and w.status = 'scheduled' and w.assigned_to is null
        and w.due_on <= private.org_today(w.organization_id) + 7
        and private.org_has_module(w.organization_id, 'maintenance')
    )
    select x.org, x.kind, count(*)::int as total,
           count(*) filter (where x.due_on < private.org_today(x.org))::int as overdue,
           max(x.due_on) as last_due,
           string_agg(x.what || ' · due ' || to_char(x.due_on, 'DD-MM-YYYY'), '; ' order by x.due_on, x.what) as items,
           (array_agg(x.id order by x.due_on))[1] as one_id,
           (array_agg(x.num order by x.due_on))[1] as one_num
    from work x
    join public.organizations o on o.id = x.org and o.status = 'active' and (p_org is null or o.id = p_org)
    group by x.org, x.kind
  loop
    for admin in select * from private.org_admin_ids(r.org) loop
      -- Once a day per kind: the same check as "Due today".
      continue when exists (
        select 1 from public.notifications y
        where y.user_id = admin and y.organization_id = r.org and y.type = 'needs_assignee'
          and y.ref_table in (
            case when r.kind = 'inspection' then 'inspections' else 'work_orders' end,
            case when r.kind = 'inspection' then 'inspections_unassigned' else 'preventive_unassigned' end)
          and y.created_at >= (private.org_today(r.org)::timestamp at time zone private.org_time_zone(r.org))
      );
      perform private.notify(
        r.org, admin, 'needs_assignee',
        case when r.kind = 'inspection' then 'No inspector yet: ' else 'No one assigned yet: ' end
          || r.total || ' '
          || case when r.kind = 'inspection' then (case when r.total = 1 then 'inspection' else 'inspections' end)
                  else (case when r.total = 1 then 'preventive job' else 'preventive jobs' end) end
          || ' due by ' || to_char(r.last_due, 'DD-MM-YYYY')
          || case when r.overdue > 0 then ' (' || r.overdue || ' overdue)' else '' end,
        left(r.items, 300),
        case when r.total = 1 then (case when r.kind = 'inspection' then 'inspections' else 'work_orders' end)
             else (case when r.kind = 'inspection' then 'inspections_unassigned' else 'preventive_unassigned' end) end,
        case when r.total = 1 then r.one_id end,
        case when r.total = 1 then r.one_num end
      );
      n := n + 1;
    end loop;
  end loop;
  return n;
end;
$$;

create or replace function private.remind_unassigned()
returns integer
language sql
security definer
set search_path = ''
as $$
  select private.remind_unassigned(null::uuid);
$$;

revoke execute on function private.remind_unassigned(uuid) from public, anon, authenticated;
revoke execute on function private.remind_unassigned() from public, anon, authenticated;

-- notify_contracts_expiring (from 20261119110737_contract_reminders.sql)
create function private.notify_contracts_expiring(p_org uuid)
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
      join public.organizations o on o.id = c.organization_id and o.status = 'active' and (p_org is null or o.id = p_org)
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

create or replace function private.notify_contracts_expiring()
returns integer
language sql
security definer
set search_path = ''
as $$
  select private.notify_contracts_expiring(null::uuid);
$$;

revoke execute on function private.notify_contracts_expiring(uuid) from public, anon, authenticated;
revoke execute on function private.notify_contracts_expiring() from public, anon, authenticated;

-- remind_overdue_deliveries (from 20261128181403_procurement_vendor_updates.sql)
create function private.remind_overdue_deliveries(p_org uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  p record;
  n integer := 0;
begin
  for p in
    select x.id, x.organization_id, x.code, coalesce(x.expected_on, x.deliver_by) as due, v.name as vendor, r.title,
           (select count(*) from public.po_items i where i.po_id = x.id and i.received_quantity < i.quantity) as lines_due
    from public.purchase_orders x
    join public.organizations o on o.id = x.organization_id and o.status = 'active' and (p_org is null or o.id = p_org)
    join public.requisitions r on r.id = x.requisition_id
    left join public.vendors v on v.id = x.vendor_id
    where x.status in ('issued', 'acknowledged', 'part_received')
      and coalesce(x.expected_on, x.deliver_by) is not null and coalesce(x.expected_on, x.deliver_by) < private.org_today(x.organization_id)
      and (x.delivery_reminded_on is null or x.delivery_reminded_on < private.org_today(x.organization_id))
      and private.org_has_module(x.organization_id, 'procurement')
    for update of x skip locked
  loop
    perform private.notify_roles(p.organization_id, array['procurement_executive', 'procurement_manager']::public.app_role[], null,
      'procurement_task', 'Delivery overdue: ' || p.code,
      coalesce(p.vendor, 'The vendor') || ' · was due ' || to_char(p.due, 'DD-MM-YYYY') || ' · ' ||
      p.lines_due || case when p.lines_due = 1 then ' item' else ' items' end || ' still due · ' || p.title,
      'purchase_orders', p.id, p.code);
    update public.purchase_orders set delivery_reminded_on = private.org_today(p.organization_id) where id = p.id;
    n := n + 1;
  end loop;
  return n;
end;
$$;

create or replace function private.remind_overdue_deliveries()
returns integer
language sql
security definer
set search_path = ''
as $$
  select private.remind_overdue_deliveries(null::uuid);
$$;

revoke execute on function private.remind_overdue_deliveries(uuid) from public, anon, authenticated;
revoke execute on function private.remind_overdue_deliveries() from public, anon, authenticated;

-- remind_vendor_evaluations (from 20261201130000_procurement_vendor_evaluation.sql)
create function private.remind_vendor_evaluations(p_org uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  x record;
  n integer := 0;
begin
  for x in
    select p.id, p.code, p.organization_id, r.requester_id, r.title, v.name as vendor
    from public.purchase_orders p
    join public.organizations o on o.id = p.organization_id and o.status = 'active' and (p_org is null or o.id = p_org)
    join public.requisitions r on r.id = p.requisition_id
    left join public.vendors v on v.id = p.vendor_id
    where p.evaluation_asked_at < now() - interval '2 days'
      and (p.evaluation_reminded_on is null or p.evaluation_reminded_on < private.org_today(p.organization_id))
      and not exists (select 1 from public.vendor_evaluations e where e.po_id = p.id)
      and private.org_has_module(p.organization_id, 'procurement')
    for update of p skip locked
  loop
    perform private.notify_roles(x.organization_id, array['procurement_executive', 'procurement_manager']::public.app_role[], x.requester_id,
      'procurement_task', 'Still to evaluate: ' || x.code, coalesce(x.vendor, 'The vendor') || ' · ' || x.title, 'purchase_orders', x.id, x.code);
    update public.purchase_orders set evaluation_reminded_on = private.org_today(x.organization_id) where id = x.id;
    n := n + 1;
  end loop;
  return n;
end;
$$;

create or replace function private.remind_vendor_evaluations()
returns integer
language sql
security definer
set search_path = ''
as $$
  select private.remind_vendor_evaluations(null::uuid);
$$;

revoke execute on function private.remind_vendor_evaluations(uuid) from public, anon, authenticated;
revoke execute on function private.remind_vendor_evaluations() from public, anon, authenticated;

-- outside_repairs_overdue (from 20261118190822_fix_outside_repair_overdue_mark.sql)
create function private.outside_repairs_overdue(p_org uuid)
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
    join public.organizations o on o.id = x.organization_id and o.status = 'active' and (p_org is null or o.id = p_org)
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

create or replace function private.outside_repairs_overdue()
returns integer
language sql
security definer
set search_path = ''
as $$
  select private.outside_repairs_overdue(null::uuid);
$$;

revoke execute on function private.outside_repairs_overdue(uuid) from public, anon, authenticated;
revoke execute on function private.outside_repairs_overdue() from public, anon, authenticated;

-- remind_payments (from 20261201110000_procurement_payments.sql)
create function private.remind_payments(p_org uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  x record;
  n integer := 0;
begin
  -- The Manager: a part that can be asked for and hasn't been, in full.
  for x in
    select t.id, t.label, p.id as po_id, p.organization_id, p.code, v.name as vendor, e.on_day + t.days_after as pay_by,
           t.amount - private.payment_part_requested(t.id) as left_over
    from public.po_payment_parts t
    join public.purchase_orders p on p.id = t.po_id and p.status in ('issued', 'acknowledged', 'part_received', 'received')
    join public.organizations o on o.id = p.organization_id and o.status = 'active' and (p_org is null or o.id = p_org)
    left join public.vendors v on v.id = p.vendor_id
    cross join lateral (select private.payment_part_event_on(t.id) as on_day) e
    where e.on_day is not null and t.amount > private.payment_part_requested(t.id)
      and (t.reminded_on is null or t.reminded_on < private.org_today(p.organization_id))
      and private.org_has_module(p.organization_id, 'procurement')
    for update of t skip locked
  loop
    perform private.notify_roles(x.organization_id, array['procurement_manager']::public.app_role[], null, 'procurement_task',
      'Payment to ask for: ' || x.code,
      coalesce(x.vendor, 'The vendor') || ' · ' || x.label || ' · ' || trim(to_char(x.left_over, 'FM99999999999990.00')) ||
      ' · pay by ' || to_char(x.pay_by, 'DD-MM-YYYY'), 'purchase_orders', x.po_id, x.code);
    update public.po_payment_parts set reminded_on = private.org_today(x.organization_id) where id = x.id;
    n := n + 1;
  end loop;
  -- Accounts: approved more than 2 days ago and not paid in full.
  for x in
    select pr.id, pr.code, pr.organization_id, p.code as po_code, pr.amount - private.payment_request_paid(pr.id) as left_over, pr.approved_at
    from public.payment_requests pr
    join public.purchase_orders p on p.id = pr.po_id
    join public.organizations o on o.id = pr.organization_id and o.status = 'active' and (p_org is null or o.id = p_org)
    where pr.status in ('approved', 'part_paid') and pr.approved_at < now() - interval '2 days'
      and (pr.reminded_on is null or pr.reminded_on < private.org_today(pr.organization_id))
      and private.org_has_module(pr.organization_id, 'procurement')
    for update of pr skip locked
  loop
    perform private.notify_roles(x.organization_id, array['accounts']::public.app_role[], null, 'procurement_task',
      'Still to pay: ' || x.code, x.po_code || ' · ' || trim(to_char(x.left_over, 'FM99999999999990.00')) || ' · approved ' ||
      to_char(x.approved_at at time zone private.org_time_zone(x.organization_id), 'DD-MM-YYYY'), 'payment_requests', x.id, x.code);
    update public.payment_requests set reminded_on = private.org_today(x.organization_id) where id = x.id;
    n := n + 1;
  end loop;
  return n;
end;
$$;

create or replace function private.remind_payments()
returns integer
language sql
security definer
set search_path = ''
as $$
  select private.remind_payments(null::uuid);
$$;

revoke execute on function private.remind_payments(uuid) from public, anon, authenticated;
revoke execute on function private.remind_payments() from public, anon, authenticated;

-- ── Auto check-out and past bookings, per client, at a given moment ──────
create function private.run_auto_checkouts(p_org uuid, p_now timestamptz)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  r record;
  n integer := 0;
  v_note text := 'Checked out automatically at 11:59 PM (end of day).';
begin
  -- Still checked in from before the client's local midnight: out as of
  -- 23:59:59 on the day they checked in.
  for r in
    update public.room_access_logs l
    set checked_out_at = greatest(
          least(p_now, ((l.checked_in_at at time zone z.tz)::date + time '23:59:59') at time zone z.tz),
          l.checked_in_at),
        forced = true,
        note = v_note
    from (select o.id, private.org_time_zone(o.id) as tz
          from public.organizations o where p_org is null or o.id = p_org) z
    where z.id = l.organization_id
      and l.checked_out_at is null
      and (l.checked_in_at at time zone z.tz)::date < (p_now at time zone z.tz)::date
    returning l.*
  loop
    n := n + 1;
    if r.user_id is not null then
      perform private.notify(
        r.organization_id, r.user_id, 'auto_checkout', 'Checked out automatically',
        'You were checked out of ' || coalesce((select x.name from public.rooms x where x.id = r.room_id), 'the room') || ' at the end of the day.',
        'room_access_logs', r.id, r.code
      );
    end if;
  end loop;

  -- Bookings whose hour has passed, in the client's own time.
  perform set_config('assetnxg.reservation_complete', 'on', true);
  update public.reservations v
  set status = 'completed'
  from (select o.id, private.org_time_zone(o.id) as tz
        from public.organizations o where p_org is null or o.id = p_org) z
  where z.id = v.organization_id
    and v.status = 'confirmed'
    and (v.booked_on < (p_now at time zone z.tz)::date
         or (v.booked_on = (p_now at time zone z.tz)::date
             and v.slot_hour <= extract(hour from p_now at time zone z.tz)));
  perform set_config('assetnxg.reservation_complete', '', true);
  return n;
end;
$$;

create or replace function private.run_auto_checkouts()
returns integer
language sql
security definer
set search_path = ''
as $$
  select private.run_auto_checkouts(null::uuid, now());
$$;

revoke execute on function private.run_auto_checkouts(uuid, timestamptz) from public, anon, authenticated;
revoke execute on function private.run_auto_checkouts() from public, anon, authenticated;

-- ── Which daily reminders are due for a client at a moment ───────────────
-- Due = the local time has reached the reminder's time and it hasn't run on
-- this local date.
create function private.scheduled_jobs_due(p_org uuid, p_now timestamptz)
returns table (job text, fn text, local_date date)
language sql
stable
security definer
set search_path = ''
as $$
  with here as (select (p_now at time zone private.org_time_zone(p_org)) as local_now)
  select d.job, d.fn, h.local_now::date
  from private.daily_jobs() d
  cross join here h
  where h.local_now::time >= d.at_local
    and not exists (
      select 1 from private.scheduled_job_runs r
      where r.organization_id = p_org and r.job = d.job and r.local_date = h.local_now::date
    )
  order by d.at_local, d.job;
$$;
revoke execute on function private.scheduled_jobs_due(uuid, timestamptz) from public, anon, authenticated;

-- ── The one scheduled job: every 15 minutes ──────────────────────────────
-- p_org limits it to one client (the tests use it); the scheduler passes none.
create function private.run_scheduled_jobs(p_now timestamptz default now(), p_org uuid default null)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  o record;
  j record;
  v_n integer;
  v_runs integer := 0;
begin
  begin
    perform private.run_auto_checkouts(p_org, p_now);
  exception when others then
    raise warning 'Auto check-out failed: %', sqlerrm;
  end;

  for o in
    select x.id from public.organizations x
    where x.status = 'active' and (p_org is null or x.id = p_org)
    order by x.id
  loop
    begin
      for j in select * from private.scheduled_jobs_due(o.id, p_now) loop
        begin
          -- Claim it first: a second run at the same moment skips it.
          insert into private.scheduled_job_runs (organization_id, job, local_date, ran_at)
          values (o.id, j.job, j.local_date, p_now)
          on conflict do nothing;
          continue when not found;
          execute format('select private.%I($1)', j.fn) into v_n using o.id;
          update private.scheduled_job_runs set result = v_n
          where organization_id = o.id and job = j.job and local_date = j.local_date;
          v_runs := v_runs + 1;
        exception when others then
          -- Its work and its claim are undone; the next run tries again.
          raise warning 'Scheduled job % for client % failed: %', j.job, o.id, sqlerrm;
        end;
      end loop;
    exception when others then
      raise warning 'Scheduled jobs for client % failed: %', o.id, sqlerrm;
    end;
  end loop;

  delete from private.scheduled_job_runs where local_date < (p_now at time zone 'UTC')::date - 60;
  return v_runs;
end;
$$;
revoke execute on function private.run_scheduled_jobs(timestamptz, uuid) from public, anon, authenticated;

-- ── Switch over ───────────────────────────────────────────────────────────
-- Every client is on Asia/Kolkata today, so the old jobs have already run
-- for each reminder whose local time has passed: mark those done for today.
insert into private.scheduled_job_runs (organization_id, job, local_date, ran_at)
select o.id, d.job, (now() at time zone private.org_time_zone(o.id))::date, now()
from public.organizations o
cross join private.daily_jobs() d
where o.status = 'active'
  and (now() at time zone private.org_time_zone(o.id))::time >= d.at_local
on conflict do nothing;

select cron.unschedule(jobname) from cron.job
where jobname in ('approval-reminders', 'asset-registration-reminders', 'assign-reminders', 'auto-checkout',
                  'contracts-expiring', 'delivery-reminders', 'due-today', 'evaluation-reminders',
                  'outside-repairs-overdue', 'payment-reminders');

select cron.schedule('scheduled-jobs', '*/15 * * * *', $$select private.run_scheduled_jobs()$$);
