-- AssetNXG v2 · check-ins and reservations: deletes (run in the Supabase SQL
-- editor; the MCP tool declines statements that delete). Leaves NOTHING behind.
-- "RESULT: n passed, 0 failed" = good.

do $test$
declare
  org_a     uuid := gen_random_uuid();
  u_admin   uuid := gen_random_uuid();
  u_tech    uuid := gen_random_uuid();
  room_a    uuid;
  room_2    uuid;
  room_3    uuid;
  grp       uuid := gen_random_uuid();
  n         int;
  report    text := '';
  passed    int := 0;
  failed    int := 0;
  ok        boolean;
  label     text;
begin
  insert into auth.users (id, email) values (u_admin, 'admin@test.invalid'), (u_tech, 'tech@test.invalid');
  insert into public.organizations (id, name, short_name, slug) values (org_a, 'Test Org A', 'TOA', 'zz-test-a');
  insert into public.organization_modules (organization_id, module, enabled) values (org_a, 'reservations', true);
  insert into public.memberships (organization_id, user_id, roles) values (org_a, u_admin, '{admin}'), (org_a, u_tech, '{technician}');
  with c as (insert into public.campuses (organization_id, name) values (org_a, 'Main') returning id),
       b as (insert into public.buildings (organization_id, campus_id, name) select org_a, id, 'Block A' from c returning id)
  insert into public.rooms (organization_id, building_id, name) select org_a, id, 'Lab 204' from b returning id into room_a;
  insert into public.rooms (organization_id, building_id, name) select org_a, building_id, 'Seminar Hall' from public.rooms where id = room_a returning id into room_2;
  insert into public.rooms (organization_id, building_id, name) select org_a, building_id, 'Store' from public.rooms where id = room_a returning id into room_3;

  perform set_config('request.jwt.claims', json_build_object('sub', u_tech, 'role', 'authenticated')::text, true);
  perform set_config('request.headers', json_build_object('x-org-id', org_a)::text, true);
  execute 'set local role authenticated';
  perform public.room_check_in(org_a, room_a, 'AC service');
  perform public.room_check_out(org_a);

  label := 'nobody deletes log entries; staff don''t delete bookings';
  ok := true;
  begin
    delete from public.room_access_logs where room_id = room_a;
    ok := false;
  exception when insufficient_privilege then null;
  end;
  delete from public.reservations where room_id = room_a;
  get diagnostics n = row_count;
  ok := ok and n = 0;
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n';
  if ok then passed := passed + 1; else failed := failed + 1; end if;

  perform set_config('request.jwt.claims', json_build_object('sub', u_admin, 'role', 'authenticated')::text, true);
  insert into public.reservations (organization_id, room_id, booked_on, slot_hour, purpose, group_id) values
    (org_a, room_2, private.org_today(org_a) + 1, 10, 'Lecture', grp), (org_a, room_2, private.org_today(org_a) + 1, 11, 'Lecture', grp);

  label := 'a room with check-ins on record can''t be deleted (plain reason)';
  begin delete from public.rooms where id = room_a; ok := false;
  exception when foreign_key_violation then ok := sqlerrm = 'This room has 1 check-in on record, so it can''t be deleted.'; end;
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n';
  if ok then passed := passed + 1; else failed := failed + 1; end if;

  label := 'a room with slots still booked can''t be deleted (plain reason)';
  begin delete from public.rooms where id = room_2; ok := false;
  exception when foreign_key_violation then ok := sqlerrm = 'This room has 2 slots booked. Cancel them first.'; end;
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n';
  if ok then passed := passed + 1; else failed := failed + 1; end if;

  delete from public.reservations where group_id = grp and slot_hour = 11;
  get diagnostics n = row_count;
  ok := n = 1;
  update public.reservations set status = 'cancelled', cancel_reason = 'Moved' where group_id = grp;
  delete from public.rooms where id = room_2;
  ok := ok and not exists (select 1 from public.rooms where id = room_2) and not exists (select 1 from public.reservations where group_id = grp);
  label := 'an Admin deletes a booking; once nothing is booked the room can go (its cancelled bookings with it)';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n';
  if ok then passed := passed + 1; else failed := failed + 1; end if;

  execute 'reset role';
  delete from auth.users where id = u_tech;
  ok := exists (select 1 from public.room_access_logs where room_id = room_a and user_id is null and user_name <> '');
  label := 'deleting a person keeps their check-ins (name kept, link cleared)';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n';
  if ok then passed := passed + 1; else failed := failed + 1; end if;

  raise exception E'\n%RESULT: % passed, % failed', report, passed, failed;
end;
$test$;
