-- AssetNXG v2 · room check-in/out, access log, reservations (Phase 3)
-- Rules: 03 §9 (check-in and out only through functions, each with a
-- purpose and an activity number AL-A####; Occupied while someone is in;
-- a guest's open check-in found by email across visits; auto check-out at
-- 23:59 IST, marked forced, with a note and a notification; the access log
-- is the audit trail, guests read only their own), §1 (RSV-YYYY-####, by
-- the database in v2), reservations (only reservable rooms, one-hour slots,
-- no two bookings for one room, date and slot, no past date nor a slot
-- already started today in IST, a multi-date / multi-slot booking is one
-- insert, all or none, Confirmed / Completed / Cancelled), 05 gap 5 (delete
-- reservation), gap 8 (access log by date).
--
-- - Occupancy is worked out from open check-ins (not stored on the room), so
--   it can never disagree with the log. One open check-in per person.
-- - Reservations are in the Reservations module; check-in is core.

create type public.reservation_status as enum ('confirmed', 'completed', 'cancelled');

-- ─────────────────────────────────────────────────────────────────────────
-- Access log
-- ─────────────────────────────────────────────────────────────────────────

create table public.room_access_logs (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations (id) on delete cascade,
  code             text not null,
  room_id          uuid not null,
  user_id          uuid references public.profiles (id) on delete set null,
  user_name        text not null,
  user_role        public.app_role,
  guest_email      extensions.citext,
  purpose          text not null check (length(purpose) between 1 and 200),
  checked_in_at    timestamptz not null default now(),
  checked_out_at   timestamptz,
  forced           boolean not null default false,
  note             text,
  unique (organization_id, id),
  unique (organization_id, code),
  check (checked_out_at is null or checked_out_at >= checked_in_at),
  foreign key (organization_id, room_id) references public.rooms (organization_id, id) on delete restrict
);

create index room_access_logs_room_idx on public.room_access_logs (organization_id, room_id, checked_in_at desc);
create index room_access_logs_user_idx on public.room_access_logs (user_id);
create index room_access_logs_open_idx on public.room_access_logs (organization_id, room_id) where checked_out_at is null;
create unique index room_access_logs_one_open_per_user on public.room_access_logs (organization_id, user_id) where checked_out_at is null;

create trigger room_access_logs_audit after insert or update or delete on public.room_access_logs
  for each row execute function private.audit_row();

-- Check in to a room (any member of its client, guests too). Returns the
-- activity number.
create function public.room_check_in(p_org uuid, p_room uuid, p_purpose text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  m record;
  p record;
  room_name text;
  open_room text;
  why text := nullif(trim(p_purpose), '');
  n record;
  new_code text;
  v_role public.app_role;
begin
  select * into m from public.memberships x where x.user_id = me and x.organization_id = p_org;
  if me is null or not found then
    raise exception 'Sign in to check in.' using errcode = '42501';
  end if;
  if why is null then
    raise exception 'Say what you''re here for.' using errcode = '22023';
  end if;
  select r.name into room_name from public.rooms r where r.id = p_room and r.organization_id = p_org;
  if room_name is null then
    raise exception 'This room was removed. Scan again.' using errcode = '22023';
  end if;
  select r.name into open_room
  from public.room_access_logs l join public.rooms r on r.id = l.room_id
  where l.organization_id = p_org and l.user_id = me and l.checked_out_at is null;
  if open_room is not null then
    raise exception 'You''re checked in to %. Check out there first.', open_room using errcode = '22023';
  end if;

  select pr.full_name, pr.email into p from public.profiles pr where pr.id = me;
  v_role := case
    when 'admin' = any (m.roles) then 'admin'::public.app_role
    when m.roles = array['guest']::public.app_role[] then 'guest'::public.app_role
    else (select r from unnest(m.roles) r where r <> 'guest' limit 1)
  end;
  select * into n from private.next_number(p_org, 'access', false);
  new_code := 'AL-A' || case when length(n.n_value::text) < 4 then lpad(n.n_value::text, 4, '0') else n.n_value::text end;

  insert into public.room_access_logs (organization_id, code, room_id, user_id, user_name, user_role, guest_email, purpose)
  values (
    p_org, new_code, p_room, me,
    coalesce(nullif(trim(p.full_name), ''), p.email, 'Unnamed'),
    v_role,
    case when v_role = 'guest' then p.email end,
    left(why, 200)
  );
  return new_code;
end;
$$;

-- Check out: closes my open check-in (a guest's earlier visit is found by
-- email). p_room null = wherever I am. Returns how many were closed.
create function public.room_check_out(p_org uuid, p_room uuid default null)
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
    select pr.email into my_email from public.profiles pr where pr.id = me;
  end if;
  update public.room_access_logs l
  set checked_out_at = greatest(now(), l.checked_in_at)
  where l.organization_id = p_org
    and l.checked_out_at is null
    and (p_room is null or l.room_id = p_room)
    and (l.user_id = me or (my_email is not null and l.guest_email = my_email::extensions.citext));
  get diagnostics n = row_count;
  if n = 0 then
    raise exception 'You''re not checked in%.', case when p_room is null then '' else ' here' end using errcode = '22023';
  end if;
  return n;
end;
$$;

-- 23:59 in each client's time zone (pg_cron at 18:29 UTC = 23:59 IST):
-- everyone still checked in is checked out, marked forced, and told. Today's
-- reservations whose last hour has begun are marked Completed with earlier
-- ones. Returns how many check-ins were closed.
create function private.run_auto_checkouts()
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
  for r in
    update public.room_access_logs l
    set checked_out_at = greatest(now(), l.checked_in_at), forced = true, note = v_note
    where l.checked_out_at is null
      and (l.checked_in_at at time zone private.org_time_zone(l.organization_id))::date <= private.org_today(l.organization_id)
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

  perform set_config('assetnxg.reservation_complete', 'on', true);
  update public.reservations v
  set status = 'completed'
  where v.status = 'confirmed'
    and (v.booked_on < private.org_today(v.organization_id)
         or (v.booked_on = private.org_today(v.organization_id)
             and v.slot_hour <= extract(hour from now() at time zone private.org_time_zone(v.organization_id))));
  perform set_config('assetnxg.reservation_complete', '', true);
  return n;
end;
$$;

-- Plain reason when a room with history is deleted.
create function private.room_history_before_delete()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  n integer;
begin
  if not exists (select 1 from public.organizations o where o.id = old.organization_id) then
    return old;
  end if;
  select count(*) into n from public.room_access_logs l where l.room_id = old.id;
  if n > 0 then
    raise exception 'This room has % on record, so it can''t be deleted.',
      case when n = 1 then '1 check-in' else n || ' check-ins' end using errcode = '23503';
  end if;
  select count(*) into n from public.reservations v where v.room_id = old.id and v.status = 'confirmed';
  if n > 0 then
    raise exception 'This room has % booked. Cancel %s first.',
      case when n = 1 then '1 slot' else n || ' slots' end,
      case when n = 1 then 'it' else 'them' end using errcode = '23503';
  end if;
  return old;
end;
$$;

-- ─────────────────────────────────────────────────────────────────────────
-- Reservations
-- ─────────────────────────────────────────────────────────────────────────

create table public.reservations (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations (id) on delete cascade,
  code             text not null default '',
  room_id          uuid not null,
  booked_on        date not null,
  slot_hour        smallint not null check (slot_hour between 0 and 23),
  purpose          text not null check (length(purpose) between 1 and 200),
  booked_for       text check (booked_for is null or length(booked_for) <= 120),
  department_id    uuid,
  group_id         uuid not null default gen_random_uuid(),
  status           public.reservation_status not null default 'confirmed',
  cancel_reason    text check (cancel_reason is null or length(cancel_reason) <= 300),
  booked_by        uuid references public.profiles (id) on delete set null,
  cancelled_by     uuid references public.profiles (id) on delete set null,
  cancelled_at     timestamptz,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  unique (organization_id, id),
  unique (organization_id, code),
  check ((status = 'cancelled') = (cancelled_at is not null)),
  foreign key (organization_id, room_id) references public.rooms (organization_id, id) on delete cascade,
  foreign key (organization_id, department_id) references public.departments (organization_id, id) on delete set null (department_id)
);

-- No two bookings for one room, date and slot (cancelled ones don't count).
create unique index reservations_one_per_slot on public.reservations (organization_id, room_id, booked_on, slot_hour)
  where status <> 'cancelled';
create index reservations_day_idx on public.reservations (organization_id, booked_on, room_id);
create index reservations_group_idx on public.reservations (organization_id, group_id);
create index reservations_department_idx on public.reservations (organization_id, department_id);
create index reservations_booked_by_idx on public.reservations (booked_by);
create index reservations_cancelled_by_idx on public.reservations (cancelled_by);

create function private.reservation_before_write()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  rm record;
  tz text := private.org_time_zone(new.organization_id);
  now_local timestamp := now() at time zone tz;
begin
  -- Links cleared by their foreign keys (a person or department deleted).
  if tg_op = 'UPDATE' and pg_trigger_depth() > 1
     and (to_jsonb(new) - 'booked_by' - 'cancelled_by' - 'department_id' - 'updated_at')
       = (to_jsonb(old) - 'booked_by' - 'cancelled_by' - 'department_id' - 'updated_at') then
    return new;
  end if;

  if tg_op = 'INSERT' then
    select r.name, r.is_reservable into rm from public.rooms r where r.id = new.room_id and r.organization_id = new.organization_id;
    if not found then
      raise exception 'Choose a room of this organisation.' using errcode = '23503';
    end if;
    if not rm.is_reservable then
      raise exception '% can''t be booked.', rm.name using errcode = '22023';
    end if;
    if new.booked_on < now_local::date
       or (new.booked_on = now_local::date and new.slot_hour <= extract(hour from now_local)) then
      raise exception '% at %:00 has already started or passed.', to_char(new.booked_on, 'DD-MM-YYYY'), lpad(new.slot_hour::text, 2, '0')
        using errcode = '22023';
    end if;
    if new.booked_on > now_local::date + 365 then
      raise exception 'Book up to a year ahead.' using errcode = '22023';
    end if;
    if exists (
      select 1 from public.reservations v
      where v.organization_id = new.organization_id and v.room_id = new.room_id and v.booked_on = new.booked_on
        and v.slot_hour = new.slot_hour and v.status <> 'cancelled'
    ) then
      raise exception '% is already booked on % at %:00.', rm.name, to_char(new.booked_on, 'DD-MM-YYYY'), lpad(new.slot_hour::text, 2, '0')
        using errcode = '23505';
    end if;
    new.code := private.make_number(new.organization_id, 'reservation', 'RSV', true);
    new.status := 'confirmed';
    new.booked_by := auth.uid();
    new.cancel_reason := null;
    new.cancelled_by := null;
    new.cancelled_at := null;
    new.created_at := now();
  else
    if current_setting('assetnxg.reservation_complete', true) = 'on' then
      return new;
    end if;
    -- Only one change from the desk: Confirmed → Cancelled, with a reason.
    if old.status <> 'confirmed' then
      raise exception 'This booking is already %.', old.status using errcode = '22023';
    end if;
    if new.status <> 'cancelled'
       or (to_jsonb(new) - 'status' - 'cancel_reason' - 'cancelled_by' - 'cancelled_at' - 'updated_at')
          is distinct from (to_jsonb(old) - 'status' - 'cancel_reason' - 'cancelled_by' - 'cancelled_at' - 'updated_at') then
      raise exception 'A booking can only be cancelled. Cancel it and book again.' using errcode = '22023';
    end if;
    new.cancel_reason := nullif(trim(new.cancel_reason), '');
    if new.cancel_reason is null then
      raise exception 'Say why the booking is cancelled.' using errcode = '22023';
    end if;
    new.cancelled_by := auth.uid();
    new.cancelled_at := now();
  end if;
  new.purpose := trim(new.purpose);
  new.booked_for := nullif(trim(new.booked_for), '');
  return new;
end;
$$;

create trigger reservations_before_write before insert or update on public.reservations
  for each row execute function private.reservation_before_write();
create trigger reservations_updated_at before update on public.reservations
  for each row execute function private.set_updated_at();
create trigger reservations_audit after insert or update or delete on public.reservations
  for each row execute function private.audit_row();

create trigger rooms_before_delete_history before delete on public.rooms
  for each row execute function private.room_history_before_delete();

select cron.schedule('auto-checkout', '29 18 * * *', $$select private.run_auto_checkouts()$$);

-- ─────────────────────────────────────────────────────────────────────────
-- Row-level security
-- ─────────────────────────────────────────────────────────────────────────

alter table public.room_access_logs enable row level security;
alter table public.reservations enable row level security;

-- Staff read the whole log; a guest reads their own entries, and earlier
-- guest visits with the same email (03 §9, §11). Writes only through the
-- functions above.
create policy "staff read the access log; guests their own" on public.room_access_logs for select to authenticated
  using (
    organization_id in (select private.my_staff_org_ids())
    or (
      organization_id in (select private.my_org_ids())
      and (
        user_id = (select auth.uid())
        or (guest_email is not null and guest_email = (select p.email from public.profiles p where p.id = (select auth.uid()))::extensions.citext)
      )
    )
  );

revoke all on public.room_access_logs from anon;
revoke insert, update, delete, truncate, references, trigger on public.room_access_logs from authenticated;

-- Staff read reservations; Admins book, cancel and delete. Guests never
-- read them. Reservations module.
create policy "staff read reservations" on public.reservations for select to authenticated
  using (
    organization_id in (select private.my_staff_org_ids())
    and (select private.org_has_module(organization_id, 'reservations'))
  );
create policy "admins book rooms" on public.reservations for insert to authenticated
  with check (
    organization_id in (select private.my_org_ids_with_role(array['admin']::public.app_role[]))
    and (select private.org_has_module(organization_id, 'reservations'))
  );
create policy "admins cancel bookings" on public.reservations for update to authenticated
  using (
    organization_id in (select private.my_org_ids_with_role(array['admin']::public.app_role[]))
    and (select private.org_has_module(organization_id, 'reservations'))
  )
  with check (
    organization_id in (select private.my_org_ids_with_role(array['admin']::public.app_role[]))
    and (select private.org_has_module(organization_id, 'reservations'))
  );
create policy "admins delete bookings" on public.reservations for delete to authenticated
  using (
    organization_id in (select private.my_org_ids_with_role(array['admin']::public.app_role[]))
    and (select private.org_has_module(organization_id, 'reservations'))
  );

revoke all on public.reservations from anon;
revoke insert, update, truncate, references, trigger on public.reservations from authenticated;
grant insert (organization_id, room_id, booked_on, slot_hour, purpose, booked_for, department_id, group_id)
  on public.reservations to authenticated;
grant update (status, cancel_reason) on public.reservations to authenticated;

revoke execute on function
  private.run_auto_checkouts(),
  private.room_history_before_delete(),
  private.reservation_before_write()
from public, anon, authenticated;
revoke execute on function public.room_check_in(uuid, uuid, text), public.room_check_out(uuid, uuid) from public, anon;
grant execute on function public.room_check_in(uuid, uuid, text), public.room_check_out(uuid, uuid) to authenticated;
