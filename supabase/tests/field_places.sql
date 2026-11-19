-- AssetNXG v2 · field app scan screens: field_place, field_find. Rolls back.
-- "RESULT: n passed, 0 failed" = good.

do $test$
declare
  org_a uuid := gen_random_uuid(); org_b uuid := gen_random_uuid();
  u_tech uuid := gen_random_uuid(); u_guest uuid := gen_random_uuid(); u_b uuid := gen_random_uuid();
  room_a uuid; sub_a uuid; a1 uuid; key text; akey text; j jsonb; n int;
  report text := ''; passed int := 0; failed int := 0; ok boolean; label text;
begin
  insert into auth.users (id, email) values (u_tech, 'tech@test.invalid'), (u_guest, 'g@test.invalid'), (u_b, 'b@test.invalid');
  update public.profiles set full_name = 'Ravi Tech' where id = u_tech;
  insert into public.organizations (id, name, short_name, slug) values (org_a, 'Test Org A', 'TOA', 'zz-test-a'), (org_b, 'Test Org B', 'TOB', 'zz-test-b');
  insert into public.memberships (organization_id, user_id, roles) values (org_a, u_tech, '{technician}'), (org_a, u_guest, '{guest}'), (org_b, u_b, '{technician}');
  with c as (insert into public.campuses (organization_id, name) values (org_a, 'Main') returning id),
       b as (insert into public.buildings (organization_id, campus_id, name) select org_a, id, 'Block A' from c returning id)
  insert into public.rooms (organization_id, building_id, name, floor) select org_a, id, 'Lab 204', '2' from b returning id, qr_key into room_a, key;
  with c as (insert into public.categories (organization_id, name) values (org_a, 'HVAC') returning id)
  insert into public.sub_categories (organization_id, category_id, name, sla_priority) select org_a, id, 'Split AC', 'high' from c returning id into sub_a;
  insert into public.assets (organization_id, name, sub_category_id, room_id, serial_no) values (org_a, 'AC 1', sub_a, room_a, 'SN-9') returning id, qr_key into a1, akey;

  perform set_config('request.jwt.claims', json_build_object('sub', u_tech, 'role', 'authenticated')::text, true);
  perform set_config('request.headers', json_build_object('x-org-id', org_a)::text, true);
  execute 'set local role authenticated';
  perform public.room_check_in(org_a, room_a, 'AC service');

  perform set_config('request.jwt.claims', json_build_object('sub', u_guest, 'role', 'authenticated')::text, true);
  j := public.field_place(org_a, 'room', key);
  ok := j ->> 'name' = 'Lab 204' and j ->> 'building' = 'Block A' and j -> 'occupants' = '["Someone"]'::jsonb
        and jsonb_array_length(j -> 'assets') = 1 and jsonb_typeof(j -> 'last_use') = 'null';
  label := 'a guest scanning a room sees it, its assets, and that someone is in (not who)';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  j := public.field_place(org_a, 'asset', akey);
  ok := j ->> 'name' = 'AC 1' and j ->> 'priority' = 'high' and j ->> 'serial' is null and j -> 'room' ->> 'name' = 'Lab 204';
  label := 'a guest scanning an asset sees what it is and where, not its serial';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  perform set_config('request.jwt.claims', json_build_object('sub', u_tech, 'role', 'authenticated')::text, true);
  j := public.field_place(org_a, 'room', (select code from public.rooms where id = room_a));
  ok := j -> 'mine' ->> 'purpose' = 'AC service' and j -> 'occupants' = '[]'::jsonb;
  j := public.field_place(org_a, 'asset', a1::text);
  ok := ok and j ->> 'serial' = 'SN-9';
  select count(*) into n from public.field_find(org_a, 'room', 'lab');
  ok := ok and n = 1;
  select count(*) into n from public.field_find(org_a, 'asset', 'ac');
  ok := ok and n = 1;
  label := 'staff find by number or id, see their own check-in, and pick from a list';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  perform set_config('request.jwt.claims', json_build_object('sub', u_b, 'role', 'authenticated')::text, true);
  perform set_config('request.headers', json_build_object('x-org-id', org_b)::text, true);
  label := 'another client gets nothing';
  ok := true;
  begin perform public.field_place(org_a, 'room', key); ok := false; exception when insufficient_privilege then null; end;
  ok := ok and public.field_place(org_b, 'room', key) is null;
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  execute 'reset role';
  execute 'set local role anon';
  label := 'signed out: no access';
  begin perform public.field_place(org_a, 'room', key); ok := false; exception when insufficient_privilege then ok := true; end;
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;
  execute 'reset role';
  raise exception E'\n%RESULT: % passed, % failed', report, passed, failed;
end;
$test$;
