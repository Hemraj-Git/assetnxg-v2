-- AssetNXG v2 · outside repairs tests: OSR- numbers, sent from an open
-- maintenance job, part names, dates, the job can't close while something
-- is out, returns, Admin alerts (sent, overdue once), who sees what.
--
-- Leaves NOTHING behind. "RESULT: n passed, 0 failed" = good.

do $test$
declare
  org_a     uuid := gen_random_uuid();
  org_b     uuid := gen_random_uuid();
  u_admin   uuid := gen_random_uuid();
  u_admin2  uuid := gen_random_uuid();
  u_tech    uuid := gen_random_uuid();
  u_tech2   uuid := gen_random_uuid();
  u_admin_b uuid := gen_random_uuid();
  room_a    uuid;
  sub_a     uuid;
  a1        uuid;
  vend      uuid;
  job       uuid;
  hk        uuid;
  r1        uuid;
  r2        uuid;
  yr        text;
  today     date;
  rec       record;
  n         int;
  report    text := '';
  passed    int := 0;
  failed    int := 0;
  ok        boolean;
  label     text;
begin
  insert into auth.users (id, email) values
    (u_admin, 'admin@test.invalid'), (u_admin2, 'admin2@test.invalid'), (u_tech, 'tech@test.invalid'),
    (u_tech2, 'tech2@test.invalid'), (u_admin_b, 'adminb@test.invalid');
  insert into public.organizations (id, name, short_name, slug) values
    (org_a, 'Test Org A', 'TOA', 'zz-test-a'), (org_b, 'Test Org B', 'TOB', 'zz-test-b');
  insert into public.organization_modules (organization_id, module, enabled) values
    (org_a, 'maintenance', true), (org_a, 'housekeeping', true), (org_a, 'outside_repairs', true),
    (org_b, 'maintenance', true), (org_b, 'outside_repairs', true);
  insert into public.memberships (organization_id, user_id, roles) values
    (org_a, u_admin, '{admin}'), (org_a, u_admin2, '{admin}'), (org_a, u_tech, '{technician}'),
    (org_a, u_tech2, '{technician}'), (org_b, u_admin_b, '{admin}');
  yr := extract(year from private.org_today(org_a))::int::text;
  today := private.org_today(org_a);

  with c as (insert into public.campuses (organization_id, name) values (org_a, 'Main') returning id),
       b as (insert into public.buildings (organization_id, campus_id, name) select org_a, id, 'Block A' from c returning id)
  insert into public.rooms (organization_id, building_id, name) select org_a, id, 'Lab 204' from b returning id into room_a;
  with c as (insert into public.categories (organization_id, name) values (org_a, 'HVAC') returning id)
  insert into public.sub_categories (organization_id, category_id, name) select org_a, id, 'Split AC' from c returning id into sub_a;
  insert into public.assets (organization_id, name, sub_category_id, room_id) values (org_a, 'AC 1', sub_a, room_a) returning id into a1;
  insert into public.vendors (organization_id, name) values (org_a, 'Cool Air Workshop') returning id into vend;

  perform set_config('request.jwt.claims', json_build_object('sub', u_admin, 'role', 'authenticated')::text, true);
  perform set_config('request.headers', json_build_object('x-org-id', org_a)::text, true);
  execute 'set local role authenticated';

  insert into public.work_orders (organization_id, kind, title, asset_id, due_on, assigned_to)
  values (org_a, 'corrective', 'Compressor noise', a1, today, u_tech) returning id into job;
  insert into public.work_orders (organization_id, kind, title, room_id, due_on, assigned_to)
  values (org_a, 'housekeeping', 'Clean', room_a, today, u_tech) returning id into hk;

  insert into public.outside_repairs (organization_id, work_order_id, scope, component_name, fault, vendor_id, sent_on, expected_back_on, dispatch_ref)
  values (org_a, job, 'component', ' Compressor ', 'Grinding noise', vend, today, today + 7, 'GP-0042')
  returning id into r1;
  select * into rec from public.outside_repairs where id = r1;
  ok := rec.code = 'OSR-' || yr || '-0001' and rec.asset_id = a1 and rec.recorded_by = u_admin
        and rec.status = 'out' and rec.component_name = 'Compressor';
  label := 'OSR-<year>-0001 from an open job; asset from the job; who recorded it';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n';
  if ok then passed := passed + 1; else failed := failed + 1; end if;

  execute 'reset role';
  ok := exists (select 1 from public.notifications where user_id = u_admin2 and type = 'outside_repair_sent' and ref_id = r1)
        and not exists (select 1 from public.notifications where user_id = u_admin and type = 'outside_repair_sent');
  execute 'set local role authenticated';
  label := 'the other Admins are told it was sent out (not the one who sent it)';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n';
  if ok then passed := passed + 1; else failed := failed + 1; end if;

  label := 'a part needs its name; dates must make sense';
  ok := true;
  begin
    insert into public.outside_repairs (organization_id, work_order_id, scope, vendor_id, sent_on, expected_back_on)
    values (org_a, job, 'component', vend, today, today + 3);
    ok := false;
  exception when invalid_parameter_value or check_violation then null; end;
  begin
    insert into public.outside_repairs (organization_id, work_order_id, scope, vendor_id, sent_on, expected_back_on)
    values (org_a, job, 'complete_asset', vend, today + 1, today + 3);
    ok := false;
  exception when invalid_parameter_value then null; end;
  begin
    insert into public.outside_repairs (organization_id, work_order_id, scope, vendor_id, sent_on, expected_back_on)
    values (org_a, job, 'complete_asset', vend, today, today - 1);
    ok := false;
  exception when invalid_parameter_value or check_violation then null; end;
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n';
  if ok then passed := passed + 1; else failed := failed + 1; end if;

  label := 'housekeeping jobs don''t send things out';
  begin
    insert into public.outside_repairs (organization_id, work_order_id, scope, vendor_id, sent_on, expected_back_on)
    values (org_a, hk, 'complete_asset', vend, today, today + 3);
    ok := false;
  exception when invalid_parameter_value then ok := true;
  end;
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n';
  if ok then passed := passed + 1; else failed := failed + 1; end if;

  label := 'the job can''t be completed while something is out';
  begin
    update public.work_orders set status = 'completed', solution = 'Fixed' where id = job;
    ok := false;
  exception when invalid_parameter_value then ok := sqlerrm = 'Still out for repair (OSR-' || yr || '-0001). Record its return first.';
  end;
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n';
  if ok then passed := passed + 1; else failed := failed + 1; end if;

  -- The job's technician sees and records it; another technician doesn't.
  perform set_config('request.jwt.claims', json_build_object('sub', u_tech2, 'role', 'authenticated')::text, true);
  select count(*) into n from public.outside_repairs;
  ok := n = 0;
  update public.outside_repairs set vendor_ref = 'X' where id = r1;
  get diagnostics n = row_count;
  ok := ok and n = 0;
  label := 'another technician neither sees nor changes it';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n';
  if ok then passed := passed + 1; else failed := failed + 1; end if;

  perform set_config('request.jwt.claims', json_build_object('sub', u_tech, 'role', 'authenticated')::text, true);
  label := 'returning needs the date and the outcome';
  begin
    update public.outside_repairs set status = 'returned', returned_on = today where id = r1;
    ok := false;
  exception when invalid_parameter_value or check_violation then ok := true;
  end;
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n';
  if ok then passed := passed + 1; else failed := failed + 1; end if;

  update public.outside_repairs
  set status = 'returned', returned_on = today, outcome = 'repaired', actual_cost = 3200, return_remarks = 'Bearings replaced', vendor_ref = 'CA-771'
  where id = r1;
  select * into rec from public.outside_repairs where id = r1;
  ok := rec.status = 'returned' and rec.returned_by = u_tech and rec.outcome = 'repaired' and rec.actual_cost = 3200;
  label := 'the job''s technician records the return';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n';
  if ok then passed := passed + 1; else failed := failed + 1; end if;

  label := 'a returned repair can''t be changed';
  begin
    update public.outside_repairs set return_remarks = 'Edited' where id = r1;
    ok := false;
  exception when invalid_parameter_value then ok := true;
  end;
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n';
  if ok then passed := passed + 1; else failed := failed + 1; end if;

  perform set_config('request.jwt.claims', json_build_object('sub', u_admin, 'role', 'authenticated')::text, true);
  update public.work_orders set status = 'completed', solution = 'Compressor repaired by vendor' where id = job;
  ok := (select status from public.work_orders where id = job) = 'completed';
  label := 'once everything is back, the job completes';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n';
  if ok then passed := passed + 1; else failed := failed + 1; end if;

  -- Overdue: once per repair, to every Admin.
  insert into public.work_orders (organization_id, kind, title, asset_id, due_on) values (org_a, 'corrective', 'Motor', a1, today) returning id into job;
  insert into public.outside_repairs (organization_id, work_order_id, scope, vendor_id, sent_on, expected_back_on)
  values (org_a, job, 'complete_asset', vend, today - 10, today - 1) returning id into r2;
  execute 'reset role';
  n := private.outside_repairs_overdue();
  ok := (select count(*) from public.notifications where type = 'outside_repair_overdue' and ref_id = r2) = 2
        and (select overdue_notified_at from public.outside_repairs where id = r2) is not null;
  n := private.outside_repairs_overdue();
  ok := ok and (select count(*) from public.notifications where type = 'outside_repair_overdue' and ref_id = r2) = 2;
  label := 'the daily check tells every Admin once when a repair is overdue';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n';
  if ok then passed := passed + 1; else failed := failed + 1; end if;
  execute 'set local role authenticated';

  perform set_config('request.jwt.claims', json_build_object('sub', u_tech, 'role', 'authenticated')::text, true);
  label := 'only an Admin or the job''s technician can send something out';
  begin
    insert into public.outside_repairs (organization_id, work_order_id, scope, vendor_id, sent_on, expected_back_on)
    values (org_a, job, 'complete_asset', vend, today, today + 3);
    ok := false;
  exception when insufficient_privilege then ok := true;
  end;
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n';
  if ok then passed := passed + 1; else failed := failed + 1; end if;

  perform set_config('request.jwt.claims', json_build_object('sub', u_admin_b, 'role', 'authenticated')::text, true);
  perform set_config('request.headers', json_build_object('x-org-id', org_b)::text, true);
  select count(*) into n from public.outside_repairs where organization_id = org_a;
  ok := n = 0;
  label := 'another client sees none';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n';
  if ok then passed := passed + 1; else failed := failed + 1; end if;

  execute 'reset role';
  update public.organization_modules set enabled = false where organization_id = org_a and module = 'outside_repairs';
  perform set_config('request.jwt.claims', json_build_object('sub', u_admin, 'role', 'authenticated')::text, true);
  perform set_config('request.headers', json_build_object('x-org-id', org_a)::text, true);
  execute 'set local role authenticated';
  select count(*) into n from public.outside_repairs;
  ok := n = 0;
  label := 'with the module off, outside repairs are hidden';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n';
  if ok then passed := passed + 1; else failed := failed + 1; end if;

  execute 'reset role';
  perform set_config('request.jwt.claims', '', true);
  execute 'set local role anon';
  label := 'signed out: no access';
  begin
    select count(*) into n from public.outside_repairs;
    ok := false;
  exception when insufficient_privilege then ok := true;
  end;
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n';
  if ok then passed := passed + 1; else failed := failed + 1; end if;

  execute 'reset role';
  raise exception E'\n%RESULT: % passed, % failed', report, passed, failed;
end;
$test$;
