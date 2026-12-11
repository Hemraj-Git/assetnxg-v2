-- Speed review 11-12-2026: two reads the app made as many calls, made as one.

-- 1. Who am I in this client. Every page and every /api/q answer asked four
--    things one call each (membership, profile, time zone, modules); this
--    returns them together. The same rules as those four reads: only the
--    signed-in person's own membership, only while the client is active
--    (as private.my_org_ids), and nothing when they aren't a member.
create or replace function public.my_org_context(p_org uuid)
returns table (
  roles public.app_role[],
  email text,
  full_name text,
  must_set_password boolean,
  time_zone text,
  modules public.app_module[]
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    m.roles,
    p.email,
    p.full_name,
    coalesce(p.must_set_password, false),
    o.time_zone,
    coalesce(
      (select array_agg(om.module order by om.module)
       from public.organization_modules om
       where om.organization_id = o.id and om.enabled),
      '{}'::public.app_module[]
    )
  from public.memberships m
  join public.organizations o on o.id = m.organization_id and o.status = 'active'
  left join public.profiles p on p.id = m.user_id
  where m.organization_id = p_org
    and m.user_id = (select auth.uid());
$$;

revoke execute on function public.my_org_context(uuid) from public, anon;
grant execute on function public.my_org_context(uuid) to authenticated;

-- 2. Payment schedules for many orders at once (the payments report and
--    "parts to ask for" read one order at a time: up to 2,000 calls). The
--    same answer as po_payment_schedule for each order, plus the part's own
--    columns, and the same check: only people who see payments.
create or replace function public.po_payment_schedules(p_org uuid, p_pos uuid[])
returns table (
  po_id uuid,
  part_id uuid,
  "position" smallint,
  label text,
  percent numeric,
  amount numeric,
  due text,
  days_after smallint,
  due_date date,
  event_on date,
  pay_by date,
  requested numeric,
  paid numeric
)
language sql
stable
security definer
set search_path = ''
as $$
  select t.po_id, t.id, t.position, t.label, t.percent, t.amount, t.due, t.days_after, t.due_date,
         e.on_day, coalesce(e.on_day + t.days_after, t.due_date),
         private.payment_part_requested(t.id), private.payment_part_paid(t.id)
  from public.po_payment_parts t
  cross join lateral (select private.payment_part_event_on(t.id) as on_day) e
  where t.po_id = any(p_pos) and t.organization_id = p_org and p_org in (select private.my_payment_org_ids())
  order by t.po_id, t.position;
$$;

revoke execute on function public.po_payment_schedules(uuid, uuid[]) from public, anon;
grant execute on function public.po_payment_schedules(uuid, uuid[]) to authenticated;
