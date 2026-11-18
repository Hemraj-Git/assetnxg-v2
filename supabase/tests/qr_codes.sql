-- AssetNXG v2 · QR codes tests: what a signed-out scan shows (name and
-- number only, only on the client's own address, active clients only), and
-- who may record printing.
--
-- Leaves NOTHING behind. "RESULT: n passed, 0 failed" = good.

do $test$
declare
  org_a     uuid := gen_random_uuid();
  org_b     uuid := gen_random_uuid();
  u_admin   uuid := gen_random_uuid();
  u_tech    uuid := gen_random_uuid();
  u_admin_b uuid := gen_random_uuid();
  room_a    uuid;
  room_b    uuid;
  sub_a     uuid;
  a1        uuid;
  k_room    text;
  k_asset   text;
  k_room_b  text;
  rec       record;
  n         int;
  report    text := '';
  passed    int := 0;
  failed    int := 0;
  ok        boolean;
  label     text;
begin
  insert into auth.users (id, email) values
    (u_admin, 'admin@test.invalid'), (u_tech, 'tech@test.invalid'), (u_admin_b, 'adminb@test.invalid');
  insert into public.organizations (id, name, short_name, slug) values
    (org_a, 'Test Org A', 'TOA', 'zz-test-a'), (org_b, 'Test Org B', 'TOB', 'zz-test-b');
  insert into public.memberships (organization_id, user_id, roles) values
    (org_a, u_admin, '{admin}'), (org_a, u_tech, '{technician}'), (org_b, u_admin_b, '{admin}');
  with c as (insert into public.campuses (organization_id, name) values (org_a, 'Main') returning id),
       b as (insert into public.buildings (organization_id, campus_id, name) select org_a, id, 'Block A' from c returning id)
  insert into public.rooms (organization_id, building_id, name) select org_a, id, 'Lab 204' from b returning id, qr_key into room_a, k_room;
  with c as (insert into public.campuses (organization_id, name) values (org_b, 'B') returning id),
       b as (insert into public.buildings (organization_id, campus_id, name) select org_b, id, 'B' from c returning id)
  insert into public.rooms (organization_id, building_id, name) select org_b, id, 'B room' from b returning id, qr_key into room_b, k_room_b;
  with c as (insert into public.categories (organization_id, name) values (org_a, 'HVAC') returning id)
  insert into public.sub_categories (organization_id, category_id, name) select org_a, id, 'Split AC' from c returning id into sub_a;
  insert into public.assets (organization_id, name, sub_category_id, room_id) values (org_a, 'Split AC 1.5 T', sub_a, room_a)
  returning id, qr_key into a1, k_asset;

  -- Signed out.
  execute 'set local role anon';
  select * into rec from public.qr_target('zz-test-a', k_room);
  ok := rec.kind = 'room' and rec.name = 'Lab 204' and rec.code = 'ROM-0001';
  label := 'a signed-out scan of a room shows its name and number';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n';
  if ok then passed := passed + 1; else failed := failed + 1; end if;

  select * into rec from public.qr_target('ZZ-TEST-A', k_asset);
  ok := rec.kind = 'asset' and rec.name = 'Split AC 1.5 T' and rec.code = 'AST-0001';
  label := 'a signed-out scan of an asset shows its name and number';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n';
  if ok then passed := passed + 1; else failed := failed + 1; end if;

  select count(*) into n from public.qr_target('zz-test-a', k_room_b);
  ok := n = 0;
  select count(*) into n from public.qr_target('zz-test-b', k_room);
  ok := ok and n = 0;
  select count(*) into n from public.qr_target('zz-test-a', 'not-a-key');
  ok := ok and n = 0;
  label := 'a key shows nothing on another client''s address, and unknown keys show nothing';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n';
  if ok then passed := passed + 1; else failed := failed + 1; end if;

  label := 'signed out: rooms and their keys can''t be listed';
  begin
    select count(*) into n from public.rooms;
    ok := false;
  exception when insufficient_privilege then ok := true;
  end;
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n';
  if ok then passed := passed + 1; else failed := failed + 1; end if;

  label := 'signed out: printing can''t be recorded';
  begin
    perform public.mark_qr_printed(org_a, 'room', array[room_a]);
    ok := false;
  exception when insufficient_privilege then ok := true;
  end;
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n';
  if ok then passed := passed + 1; else failed := failed + 1; end if;
  execute 'reset role';

  -- A paused client's labels show nothing.
  update public.organizations set status = 'suspended' where id = org_a;
  execute 'set local role anon';
  select count(*) into n from public.qr_target('zz-test-a', k_room);
  ok := n = 0;
  label := 'a paused client''s labels show nothing';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n';
  if ok then passed := passed + 1; else failed := failed + 1; end if;
  execute 'reset role';
  update public.organizations set status = 'active' where id = org_a;

  -- Admin records printing; only this client's rows change.
  perform set_config('request.jwt.claims', json_build_object('sub', u_admin, 'role', 'authenticated')::text, true);
  perform set_config('request.headers', json_build_object('x-org-id', org_a)::text, true);
  execute 'set local role authenticated';
  n := public.mark_qr_printed(org_a, 'room', array[room_a, room_b]);
  ok := n = 1 and (select last_printed_at from public.rooms where id = room_a) is not null;
  n := public.mark_qr_printed(org_a, 'asset', array[a1]);
  ok := ok and n = 1 and (select last_printed_at from public.assets where id = a1) is not null;
  label := 'an Admin records printing for rooms and assets (only this client''s)';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n';
  if ok then passed := passed + 1; else failed := failed + 1; end if;

  label := 'the print date can''t be written directly';
  begin
    update public.assets set last_printed_at = null where id = a1;
    ok := false;
  exception when insufficient_privilege then ok := true;
  end;
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n';
  if ok then passed := passed + 1; else failed := failed + 1; end if;

  -- Technician and another client's Admin can't.
  perform set_config('request.jwt.claims', json_build_object('sub', u_tech, 'role', 'authenticated')::text, true);
  label := 'staff and other clients can''t record printing';
  begin
    perform public.mark_qr_printed(org_a, 'room', array[room_a]);
    ok := false;
  exception when insufficient_privilege then ok := true;
  end;
  perform set_config('request.jwt.claims', json_build_object('sub', u_admin_b, 'role', 'authenticated')::text, true);
  perform set_config('request.headers', json_build_object('x-org-id', org_b)::text, true);
  begin
    perform public.mark_qr_printed(org_a, 'room', array[room_a]);
    ok := false;
  exception when insufficient_privilege then null;
  end;
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n';
  if ok then passed := passed + 1; else failed := failed + 1; end if;

  execute 'reset role';
  raise exception E'\n%RESULT: % passed, % failed', report, passed, failed;
end;
$test$;
