-- AssetNXG v2 · field app: requests from the phone and guest access (Phase 4).
-- Rules: 01 (guests sign in on "Guest access" with name, email and mobile;
-- each visit is a new anonymous account; a returning guest sees earlier
-- requests matched by email; a staff email is refused), 03 §11 (guests read
-- only their own rows, plus earlier requests raised by guests with the same
-- email; they may upload photos but not documents), 02 "Field app" (new
-- request with photos; my requests and their progress).

-- Photos on a request just raised: the requester, within 30 minutes, once;
-- their own uploads in this client's folder (up to 3).
create function public.field_attach_request_photos(p_org uuid, p_request uuid, p_paths text[])
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  r record;
  p text;
begin
  select * into r from public.service_requests s where s.id = p_request and s.organization_id = p_org for update;
  if not found or r.requested_by is distinct from auth.uid() then
    raise exception 'This request isn''t yours.' using errcode = '42501';
  end if;
  if cardinality(r.photo_paths) > 0 or r.created_at < now() - interval '30 minutes' then
    raise exception 'Photos can only be added when the request is raised.' using errcode = '22023';
  end if;
  if cardinality(coalesce(p_paths, '{}')) > 3 then
    raise exception 'Add up to 3 photos.' using errcode = '22023';
  end if;
  foreach p in array coalesce(p_paths, '{}') loop
    if split_part(p, '/', 2) <> 'service_requests' or not private.evidence_ok(p_org, p) then
      raise exception 'A photo didn''t finish uploading. Take it again.' using errcode = '22023';
    end if;
  end loop;
  perform set_config('assetnxg.request_move', 'on', true);
  update public.service_requests set photo_paths = coalesce(p_paths, '{}') where id = r.id;
  perform set_config('assetnxg.request_move', '', true);
end;
$$;

-- A returning guest also sees the earlier requests raised by guests with
-- the same email (03 §11).
create function private.my_guest_email(p_org uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select lower(p.email)
  from public.profiles p
  join public.memberships m on m.user_id = p.id and m.organization_id = p_org
  where p.id = (select auth.uid()) and m.roles = array['guest']::public.app_role[] and p.email is not null;
$$;

alter policy "read service requests" on public.service_requests
  using (
    (
      organization_id in (select private.my_org_ids_with_role(array['admin']::public.app_role[]))
      or (requested_by = (select auth.uid()) and organization_id in (select private.my_org_ids()))
      or exists (
        select 1 from public.work_orders w
        where w.id = work_order_id and w.assigned_to = (select auth.uid())
      )
      or (requester_role = 'guest' and lower(requester_email) = private.my_guest_email(organization_id))
    )
    and private.org_has_module(organization_id, private.request_module(kind))
  );

-- Before a guest session starts: is this email free for a guest here? A
-- staff member's email is refused (they sign in with their password).
create function public.guest_email_allowed(p_slug text, p_email text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select not exists (
    select 1
    from public.organizations o
    join public.memberships m on m.organization_id = o.id
    join public.profiles p on p.id = m.user_id
    where o.slug = lower(trim(p_slug))
      and lower(p.email) = lower(trim(p_email))
      and exists (select 1 from unnest(m.roles) r where r <> 'guest')
  )
  and not exists (select 1 from public.profiles p where lower(p.email) = lower(trim(p_email)) and p.is_support);
$$;

-- A visitor's anonymous session joins the client as a guest (each visit a
-- new account). The name is reused from the latest visit with this email
-- when it is left blank.
create function public.guest_join(p_org uuid, p_name text, p_email text, p_phone text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  v_email text := lower(trim(coalesce(p_email, '')));
  v_name text := nullif(trim(coalesce(p_name, '')), '');
  v_phone text := nullif(trim(coalesce(p_phone, '')), '');
begin
  if me is null or coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false) is not true then
    raise exception 'Guest access is for visitors without an account.' using errcode = '42501';
  end if;
  if not exists (select 1 from public.organizations o where o.id = p_org and o.status = 'active') then
    raise exception 'This organisation isn''t taking visitors at the moment.' using errcode = '22023';
  end if;
  if v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' or length(v_email) > 200 then
    raise exception 'Enter a valid email address.' using errcode = '22023';
  end if;
  if v_phone is null or length(regexp_replace(v_phone, '\D', '', 'g')) not between 6 and 15 then
    raise exception 'Enter your mobile number.' using errcode = '22023';
  end if;
  if not public.guest_email_allowed((select o.slug from public.organizations o where o.id = p_org), v_email) then
    raise exception 'This email belongs to a staff account. Use Staff sign in with your password instead.' using errcode = '22023';
  end if;
  if exists (select 1 from public.memberships m where m.user_id = me and m.organization_id = p_org) then
    return;
  end if;
  if v_name is null then
    select p.full_name into v_name
    from public.profiles p join public.memberships m on m.user_id = p.id and m.organization_id = p_org
    where lower(p.email) = v_email and m.roles = array['guest']::public.app_role[] and p.id <> me
    order by p.created_at desc limit 1;
  end if;
  update public.profiles set full_name = left(coalesce(v_name, 'Visitor'), 120), email = v_email, phone = left(v_phone, 30) where id = me;
  insert into public.memberships (organization_id, user_id, roles) values (p_org, me, array['guest']::public.app_role[]);
end;
$$;

revoke execute on function private.my_guest_email(uuid) from public, anon;
grant execute on function private.my_guest_email(uuid) to authenticated;
revoke execute on function public.field_attach_request_photos(uuid, uuid, text[]), public.guest_join(uuid, text, text, text) from public, anon;
grant execute on function public.field_attach_request_photos(uuid, uuid, text[]), public.guest_join(uuid, text, text, text) to authenticated;
revoke execute on function public.guest_email_allowed(text, text) from public;
grant execute on function public.guest_email_allowed(text, text) to anon, authenticated;
