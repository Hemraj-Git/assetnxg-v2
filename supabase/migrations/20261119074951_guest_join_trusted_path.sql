-- AssetNXG v2 · guest access: the one trusted way to give yourself a role.
-- Roles are never self-chosen (03 §11), except that a visitor's anonymous
-- session joins the client as a guest through guest_join(), which sets a
-- transaction flag. Only the guest role passes, and only on insert.

create or replace function private.prevent_self_role_change()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if auth.uid() is not null and new.user_id = auth.uid() then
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

create or replace function public.guest_join(p_org uuid, p_name text, p_email text, p_phone text)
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
  perform set_config('assetnxg.guest_join', 'on', true);
  insert into public.memberships (organization_id, user_id, roles) values (p_org, me, array['guest']::public.app_role[]);
  perform set_config('assetnxg.guest_join', '', true);
end;
$$;
