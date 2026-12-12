-- AssetNXG v2 · check-in/out, access log, reservations. Run in the Supabase
-- SQL editor (or the MCP tool). Rolls back: leaves nothing behind.
-- "RESULT: n passed, 0 failed" = good.

do $test$
declare
  org_a     uuid := gen_random_uuid();
  org_b     uuid := gen_random_uuid();
  u_admin   uuid := gen_random_uuid();
  u_tech    uuid := gen_random_uuid();
  u_guest   uuid := gen_random_uuid();
  u_guest2  uuid := gen_random_uuid();
  u_admin_b uuid := gen_random_uuid();
  room_a    uuid;
  room_2    uuid;
  room_x    uuid;
  v_code    text;
  grp       uuid := gen_random_uuid();
  res1      uuid;
  today     date;
  tomorrow  date;
  hour_now  int;
  rec       record;
  n         int;
  report    text := '';
  passed    int := 0;
  failed    int := 0;
  ok        boolean;
  label     text;
begin
  insert into auth.users (id, email) values
    (u_admin, 'admin@test.invalid'), (u_tech, 'tech@test.invalid'), (u_guest, 'visitor@test.invalid'),
    (u_guest2, null), (u_admin_b, 'adminb@test.invalid');
  update public.profiles set email = 'Visitor@test.invalid', full_name = 'Visitor Two' where id = u_guest2;
  update public.profiles set full_name = 'Ravi Tech' where id = u_tech;
  insert into public.organizations (id, name, short_name, slug) values
    (org_a, 'Test Org A', 'TOA', 'zz-test-a'), (org_b, 'Test Org B', 'TOB', 'zz-test-b');
  insert into public.organization_modules (organization_id, module, enabled) values
    (org_a, 'reservations', true), (org_b, 'reservations', true);
  insert into public.memberships (organization_id, user_id, roles) values
    (org_a, u_admin, '{admin}'), (org_a, u_tech, '{technician}'), (org_a, u_guest, '{guest}'),
    (org_a, u_guest2, '{guest}'), (org_b, u_admin_b, '{admin}');
  today := private.org_today(org_a);
  tomorrow := today + 1;
  hour_now := extract(hour from now() at time zone private.org_time_zone(org_a))::int;

  with c as (insert into public.campuses (organization_id, name) values (org_a, 'Main') returning id),
       b as (insert into public.buildings (organization_id, campus_id, name) select org_a, id, 'Block A' from c returning id)
  insert into public.rooms (organization_id, building_id, name) select org_a, id, 'Lab 204' from b returning id into room_a;
  insert into public.rooms (organization_id, building_id, name) select org_a, building_id, 'Seminar Hall' from public.rooms where id = room_a returning id into room_2;
  insert into public.rooms (organization_id, building_id, name, is_reservable) select org_a, building_id, 'Store', false from public.rooms where id = room_a returning id into room_x;

  -- ── Check-in ──────────────────────────────────────────────────────────
  perform set_config('request.jwt.claims', json_build_object('sub', u_tech, 'role', 'authenticated')::text, true);
  perform set_config('request.headers', json_build_object('x-org-id', org_a)::text, true);
  execute 'set local role authenticated';

  v_code := public.room_check_in(org_a, room_a, '  AC service ');
  select * into rec from public.room_access_logs where code = 'AL-A0001';
  ok := v_code = 'AL-A0001' and rec.user_name = 'Ravi Tech' and rec.user_role = 'technician' and rec.purpose = 'AC service'
        and rec.guest_email is null and rec.checked_out_at is null;
  label := 'check-in gives AL-A0001 with name, role and purpose';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  label := 'one room at a time; a purpose is needed';
  ok := true;
  begin perform public.room_check_in(org_a, room_2, 'Meeting'); ok := false;
  exception when invalid_parameter_value then ok := sqlerrm = 'You''re checked in to Lab 204. Check out there first.'; end;
  begin perform public.room_check_in(org_a, room_2, '  '); ok := false;
  exception when invalid_parameter_value then null; end;
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  label := 'nobody writes the log directly';
  begin
    insert into public.room_access_logs (organization_id, code, room_id, user_name, purpose) values (org_a, 'X', room_a, 'X', 'X');
    ok := false;
  exception when insufficient_privilege then ok := true;
  end;
  begin
    update public.room_access_logs set purpose = 'Edited' where code = 'AL-A0001';
    ok := false;
  exception when insufficient_privilege then ok := ok;
  end;
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  n := public.room_check_out(org_a, room_a);
  ok := n = 1 and (select checked_out_at is not null and not forced from public.room_access_logs where code = 'AL-A0001');
  label := 'check-out closes it';
  begin perform public.room_check_out(org_a); ok := false;
  exception when invalid_parameter_value then ok := ok and sqlerrm = 'You''re not checked in.'; end;
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  -- ── Guests ────────────────────────────────────────────────────────────
  perform set_config('request.jwt.claims', json_build_object('sub', u_guest, 'role', 'authenticated')::text, true);
  v_code := public.room_check_in(org_a, room_2, 'Interview');
  select count(*) into n from public.room_access_logs;
  ok := v_code = 'AL-A0002' and n = 1
        and (select guest_email::text = 'visitor@test.invalid' and user_role = 'guest' from public.room_access_logs where code = 'AL-A0002');
  label := 'a guest checks in (email kept) and reads only their own entries';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  perform set_config('request.jwt.claims', json_build_object('sub', u_guest2, 'role', 'authenticated')::text, true);
  select count(*) into n from public.room_access_logs;
  ok := n = 1;
  n := public.room_check_out(org_a);
  ok := ok and n = 1 and (select checked_out_at is not null from public.room_access_logs where code = 'AL-A0002');
  label := 'the same guest on a later visit (same email) sees and checks out the earlier check-in';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  perform set_config('request.jwt.claims', json_build_object('sub', u_tech, 'role', 'authenticated')::text, true);
  select count(*) into n from public.room_access_logs;
  ok := n = 2;
  label := 'staff read the whole log';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  v_code := public.room_check_in(org_a, room_2, 'Lecture');
  execute 'reset role';
  -- Since 20261212120000 it runs after the client's midnight: "tomorrow".
  n := private.run_auto_checkouts(org_a, now() + interval '1 day');
  select * into rec from public.room_access_logs where code = 'AL-A0003';
  ok := n = 1 and rec.forced and rec.checked_out_at is not null and rec.note like 'Checked out automatically%'
        and exists (select 1 from public.notifications where user_id = u_tech and type = 'auto_checkout' and ref_id = rec.id);
  label := 'end of day: still checked in → checked out, forced, with a note and an alert';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  -- ── Reservations ──────────────────────────────────────────────────────
  perform set_config('request.jwt.claims', json_build_object('sub', u_admin, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  insert into public.reservations (organization_id, room_id, booked_on, slot_hour, purpose, booked_for, group_id) values
    (org_a, room_2, tomorrow, 10, ' Guest lecture ', ' Dr Rao ', grp), (org_a, room_2, tomorrow, 11, ' Guest lecture ', ' Dr Rao ', grp),
    (org_a, room_2, tomorrow + 1, 10, ' Guest lecture ', ' Dr Rao ', grp), (org_a, room_2, tomorrow + 1, 11, ' Guest lecture ', ' Dr Rao ', grp);
  select count(*) into n from public.reservations where group_id = grp and status = 'confirmed' and code like 'RSV-%' and booked_by = u_admin
    and purpose = 'Guest lecture' and booked_for = 'Dr Rao';
  ok := n = 4;
  label := 'two dates × two slots in one booking: 4 RSV numbers';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  label := 'a clash anywhere refuses the whole booking (plain reason)';
  begin
    insert into public.reservations (organization_id, room_id, booked_on, slot_hour, purpose) values
      (org_a, room_2, tomorrow, 9, 'Exam'), (org_a, room_2, tomorrow, 10, 'Exam');
    ok := false;
  exception when unique_violation then ok := sqlerrm = 'Seminar Hall is already booked on ' || to_char(tomorrow, 'DD-MM-YYYY') || ' at 10:00.';
  end;
  ok := ok and not exists (select 1 from public.reservations where purpose = 'Exam');
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  label := 'no past date, no slot already started today, not a room that can''t be booked';
  ok := true;
  begin insert into public.reservations (organization_id, room_id, booked_on, slot_hour, purpose) values (org_a, room_a, today - 1, 10, 'X'); ok := false;
  exception when invalid_parameter_value then null; end;
  begin insert into public.reservations (organization_id, room_id, booked_on, slot_hour, purpose) values (org_a, room_a, today, hour_now, 'X'); ok := false;
  exception when invalid_parameter_value then null; end;
  begin insert into public.reservations (organization_id, room_id, booked_on, slot_hour, purpose) values (org_a, room_x, tomorrow, 10, 'X'); ok := false;
  exception when invalid_parameter_value then ok := ok and sqlerrm = 'Store can''t be booked.'; end;
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  select id into res1 from public.reservations where group_id = grp and booked_on = tomorrow and slot_hour = 10;
  label := 'a booking is only cancelled, with a reason';
  ok := true;
  begin update public.reservations set purpose = 'Changed' where id = res1; ok := false;
  exception when insufficient_privilege then null; end;
  begin update public.reservations set status = 'cancelled' where id = res1; ok := false;
  exception when invalid_parameter_value then ok := ok and sqlerrm = 'Say why the booking is cancelled.'; end;
  begin update public.reservations set status = 'completed' where id = res1; ok := false;
  exception when invalid_parameter_value then null; end;
  update public.reservations set status = 'cancelled', cancel_reason = 'Speaker unwell' where id = res1;
  select * into rec from public.reservations where id = res1;
  ok := ok and rec.status = 'cancelled' and rec.cancelled_by = u_admin and rec.cancelled_at is not null;
  begin update public.reservations set status = 'cancelled', cancel_reason = 'Again' where id = res1; ok := false;
  exception when invalid_parameter_value then null; end;
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  insert into public.reservations (organization_id, room_id, booked_on, slot_hour, purpose) values (org_a, room_2, tomorrow, 10, 'Exam');
  ok := (select count(*) from public.reservations where booked_on = tomorrow and slot_hour = 10 and room_id = room_2) = 2;
  label := 'a cancelled slot can be booked again';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  perform set_config('request.jwt.claims', json_build_object('sub', u_tech, 'role', 'authenticated')::text, true);
  select count(*) into n from public.reservations;
  ok := n = 5;
  begin
    insert into public.reservations (organization_id, room_id, booked_on, slot_hour, purpose) values (org_a, room_a, tomorrow, 15, 'Mine');
    ok := false;
  exception when insufficient_privilege then null;
  end;
  update public.reservations set status = 'cancelled', cancel_reason = 'No' where room_id = room_2;
  get diagnostics n = row_count;
  ok := ok and n = 0;
  label := 'staff see the bookings but don''t book or cancel';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  perform set_config('request.jwt.claims', json_build_object('sub', u_guest, 'role', 'authenticated')::text, true);
  select count(*) into n from public.reservations;
  ok := n = 0;
  label := 'guests never see reservations';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  -- Past bookings become Completed at the end of the day.
  execute 'reset role';
  alter table public.reservations disable trigger reservations_before_write;
  insert into public.reservations (organization_id, code, room_id, booked_on, slot_hour, purpose, status)
  values (org_a, 'RSV-OLD', room_2, today - 2, 9, 'Old', 'confirmed');
  alter table public.reservations enable trigger reservations_before_write;
  n := private.run_auto_checkouts();
  ok := (select status from public.reservations where code = 'RSV-OLD') = 'completed'
        and (select count(*) from public.reservations where room_id = room_2 and booked_on >= tomorrow and status = 'confirmed') = 4;
  label := 'end of day marks past bookings Completed, leaves future ones';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  perform set_config('request.jwt.claims', json_build_object('sub', u_admin_b, 'role', 'authenticated')::text, true);
  perform set_config('request.headers', json_build_object('x-org-id', org_b)::text, true);
  execute 'set local role authenticated';
  ok := (select count(*) from public.reservations) = 0 and (select count(*) from public.room_access_logs) = 0;
  label := 'another client: no bookings, no log entries, can''t check in to its rooms';
  begin perform public.room_check_in(org_a, room_a, 'Sneak'); ok := false;
  exception when insufficient_privilege then null; end;
  begin perform public.room_check_in(org_b, room_a, 'Sneak'); ok := false;
  exception when invalid_parameter_value then null; end;
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  execute 'reset role';
  update public.organization_modules set enabled = false where organization_id = org_a and module = 'reservations';
  perform set_config('request.jwt.claims', json_build_object('sub', u_admin, 'role', 'authenticated')::text, true);
  perform set_config('request.headers', json_build_object('x-org-id', org_a)::text, true);
  execute 'set local role authenticated';
  ok := (select count(*) from public.reservations) = 0 and (select count(*) from public.room_access_logs) = 3;
  label := 'Reservations off hides bookings; the access log stays (core)';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  execute 'reset role';
  perform set_config('request.jwt.claims', '', true);
  execute 'set local role anon';
  label := 'signed out: no access';
  ok := true;
  begin select count(*) into n from public.reservations; ok := false; exception when insufficient_privilege then null; end;
  begin select count(*) into n from public.room_access_logs; ok := false; exception when insufficient_privilege then null; end;
  begin perform public.room_check_in(org_a, room_a, 'X'); ok := false; exception when insufficient_privilege then null; end;
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  execute 'reset role';
  raise exception E'\n%RESULT: % passed, % failed', report, passed, failed;
end;
$test$;
