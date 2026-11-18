-- AssetNXG v2 · a guest's earlier check-in is found by email, ignoring case.
-- With search_path = '' the citext "=" isn't found, so the comparison fell
-- back to case-sensitive text. Compare lower() on both sides instead.

create or replace function public.room_check_out(p_org uuid, p_room uuid default null)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  m record;
  my_email text;
  n integer;
begin
  select * into m from public.memberships x where x.user_id = me and x.organization_id = p_org;
  if me is null or not found then
    raise exception 'Sign in to check out.' using errcode = '42501';
  end if;
  if m.roles = array['guest']::public.app_role[] then
    select lower(pr.email) into my_email from public.profiles pr where pr.id = me;
  end if;
  update public.room_access_logs l
  set checked_out_at = greatest(now(), l.checked_in_at)
  where l.organization_id = p_org
    and l.checked_out_at is null
    and (p_room is null or l.room_id = p_room)
    and (l.user_id = me or (my_email is not null and lower(l.guest_email::text) = my_email));
  get diagnostics n = row_count;
  if n = 0 then
    raise exception 'You''re not checked in%.', case when p_room is null then '' else ' here' end using errcode = '22023';
  end if;
  return n;
end;
$$;

alter policy "staff read the access log; guests their own" on public.room_access_logs
  using (
    organization_id in (select private.my_staff_org_ids())
    or (
      organization_id in (select private.my_org_ids())
      and (
        user_id = (select auth.uid())
        or (guest_email is not null
            and lower(guest_email::text) = (select lower(p.email) from public.profiles p where p.id = (select auth.uid())))
      )
    )
  );
