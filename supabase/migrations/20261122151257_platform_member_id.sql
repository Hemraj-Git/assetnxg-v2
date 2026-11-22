-- The console (platform admins only) finds a client member's account by
-- email, to give someone who hasn't set their own password yet a new
-- temporary one (owner, 22-11-2026). Support logins are never returned.
create function public.platform_member_id(p_org uuid, p_email text)
returns uuid
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.assert_platform_admin();
  return (
    select m.user_id
    from public.memberships m
    join public.profiles p on p.id = m.user_id
    where m.organization_id = p_org and lower(p.email) = lower(trim(p_email)) and not m.support_access and not p.is_support
    limit 1
  );
end;
$$;

revoke execute on function public.platform_member_id(uuid, text) from public, anon;
grant execute on function public.platform_member_id(uuid, text) to authenticated;
