-- Each client's currency and number format drive every amount on screen
-- (owner, 11-12-2026), so "who am I in this client" now returns them with the
-- time zone. New columns go last; the app reads them by name and defaults to
-- INR / en-IN while this migration isn't in yet. Otherwise as in
-- 20261211090200_perf_context_and_schedules.sql.
drop function public.my_org_context(uuid);

create function public.my_org_context(p_org uuid)
returns table (
  roles public.app_role[],
  email text,
  full_name text,
  must_set_password boolean,
  time_zone text,
  modules public.app_module[],
  currency text,
  locale text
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
    ),
    trim(o.currency)::text,
    o.locale
  from public.memberships m
  join public.organizations o on o.id = m.organization_id and o.status = 'active'
  left join public.profiles p on p.id = m.user_id
  where m.organization_id = p_org
    and m.user_id = (select auth.uid());
$$;

revoke execute on function public.my_org_context(uuid) from public, anon;
grant execute on function public.my_org_context(uuid) to authenticated;
