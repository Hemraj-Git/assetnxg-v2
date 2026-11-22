-- New people sign in first with a temporary password and must choose their
-- own (owner, 22-11-2026). The account is created with the secret key (auth
-- only); the flag is set here with the Admin's own session, checked by the
-- database. A temporary password works for 7 days. Guests are unchanged.

alter table public.profiles
  add column must_set_password boolean not null default false,
  add column temp_password_until timestamptz;

-- An Admin of the client (or a platform admin, from the console) marks a
-- member who hasn't set their own password yet as signing in with a
-- temporary one.
create function public.mark_temp_password(p_org uuid, p_user uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  p public.profiles;
begin
  if not (p_org in (select private.my_org_ids_with_role(array['admin']::public.app_role[])) or private.is_platform_admin()) then
    raise exception 'Only an Admin of this organisation can do this.' using errcode = '42501';
  end if;
  if not exists (select 1 from public.memberships m where m.organization_id = p_org and m.user_id = p_user and not m.support_access) then
    raise exception 'That person isn''t in this organisation.' using errcode = '42501';
  end if;
  select * into p from public.profiles where id = p_user for update;
  if not found or p.is_support then
    raise exception 'That person isn''t in this organisation.' using errcode = '42501';
  end if;
  if not p.must_set_password and p.first_signed_in_at is not null then
    raise exception 'They have already set their own password. They can use Forgot password.' using errcode = '22023';
  end if;
  update public.profiles set must_set_password = true, temp_password_until = now() + interval '7 days' where id = p_user;
end;
$$;

-- The person has chosen their own password.
create function public.password_set()
returns void
language sql
security definer
set search_path = ''
as $$
  update public.profiles set must_set_password = false, temp_password_until = null where id = (select auth.uid());
$$;

revoke execute on function public.mark_temp_password(uuid, uuid), public.password_set() from public, anon;
grant execute on function public.mark_temp_password(uuid, uuid), public.password_set() to authenticated;
