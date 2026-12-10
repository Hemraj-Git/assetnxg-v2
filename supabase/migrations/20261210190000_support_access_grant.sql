-- Support access could not be turned on (owner, 10-12-2026).
--
-- platform_grant_support() adds the platform admin to the client as an Admin
-- with support_access, inside the assetnxg.platform_op flag. The guest-join
-- change (20261119074951) rewrote prevent_self_role_change() and dropped the
-- platform_op exception that 20261117105453 had, so every grant since then
-- failed with "You cannot give yourself a role."
--
-- This puts both exceptions back together: a platform function run by a
-- platform admin, and a visitor joining as a guest (insert, guest role only).
create or replace function private.prevent_self_role_change()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if auth.uid() is not null
     and new.user_id = auth.uid()
     and not (
       coalesce(current_setting('assetnxg.platform_op', true), '') = 'on'
       and private.is_platform_admin()
     )
  then
    if tg_op = 'INSERT' then
      if current_setting('assetnxg.guest_join', true) = 'on' and new.roles = array['guest']::public.app_role[] then
        return new;
      end if;
      raise exception 'You cannot give yourself a role.'
        using errcode = '42501';
    elsif new.roles is distinct from old.roles then
      raise exception 'You cannot change your own role.'
        using errcode = '42501';
    end if;
  end if;
  return new;
end;
$$;
