-- AssetNXG v2 · service requests tests: SR- numbers, requester stamped from
-- the session, priority locked from the asset / sub-category, SLA deadline
-- from the client's hours, equipment rules, rate limits, request → job →
-- In Progress → Resolved, cancel → Open, dismiss, notifications, who sees
-- what, organisation row protected.
--
-- Leaves NOTHING behind. "RESULT: n passed, 0 failed" = good.

do $test$
declare
  org_a     uuid := gen_random_uuid();
  org_b     uuid := gen_random_uuid();
  u_admin   uuid := gen_random_uuid();
  u_tech    uuid := gen_random_uuid();
  u_fac     uuid := gen_random_uuid();
  u_guest   uuid := gen_random_uuid();
  u_admin_b uuid := gen_random_uuid();
  room_a    uuid;
  room_2    uuid;
  room_b    uuid;
  sub_a     uuid;
  a1        uuid;
  r1        uuid;
  r2        uuid;
  job       uuid;
  yr        text;
  rec       record;
  n         int;
  i         int;
  report    text := '';
  passed    int := 0;
  failed    int := 0;
  ok        boolean;
  label     text;
begin
  insert into auth.users (id, email) values
    (u_admin, 'admin@test.invalid'), (u_tech, 'tech@test.invalid'), (u_fac, 'faculty@test.invalid'),
    (u_guest, 'guest@test.invalid'), (u_admin_b, 'adminb@test.invalid');
  update public.profiles set full_name = 'Dr Meera Iyer', phone = '+91 98450 11111' where id = u_fac;
  insert into public.organizations (id, name, short_name, slug) values
    (org_a, 'Test Org A', 'TOA', 'zz-test-a'), (org_b, 'Test Org B', 'TOB', 'zz-test-b');
  insert into public.organization_modules (organization_id, module, enabled) values
    (org_a, 'maintenance', true), (org_a, 'housekeeping', true), (org_b, 'maintenance', true);
  insert into public.memberships (organization_id, user_id, roles) values
    (org_a, u_admin, '{admin}'), (org_a, u_tech, '{technician}'), (org_a, u_fac, '{faculty}'),
    (org_a, u_guest, '{guest}'), (org_b, u_admin_b, '{admin}');
  yr := extract(year from private.org_today(org_a))::int::text;

  with c as (insert into public.campuses (organization_id, name) values (org_a, 'Main') returning id),
       b as (insert into public.buildings (organization_id, campus_id, name) select org_a, id, 'Block A' from c returning id)
  insert into public.rooms (organization_id, building_id, name) select org_a, id, 'Lab 204' from b returning id into room_a;
  insert into public.rooms (organization_id, building_id, name)
  select org_a, building_id, 'Corridor' from public.rooms where id = room_a returning id into room_2;
  with c as (insert into public.campuses (organization_id, name) values (org_b, 'B') returning id),
       b as (insert into public.buildings (organization_id, campus_id, name) select org_b, id, 'B' from c returning id)
  insert into public.rooms (organization_id, building_id, name) select org_b, id, 'B room' from b returning id into room_b;
  with c as (insert into public.categories (organization_id, name) values (org_a, 'HVAC') returning id)
  insert into public.sub_categories (organization_id, category_id, name, sla_priority) select org_a, id, 'Split AC', 'high' from c returning id into sub_a;
  insert into public.assets (organization_id, name, sub_category_id, room_id) values (org_a, 'AC 1', sub_a, room_a) returning id into a1;

  -- Faculty raises a request about the AC.
  perform set_config('request.jwt.claims', json_build_object('sub', u_fac, 'role', 'authenticated')::text, true);
  perform set_config('request.headers', json_build_object('x-org-id', org_a)::text, true);
  execute 'set local role authenticated';

  label := 'equipment is required when the room has some';
  begin
    insert into public.service_requests (organization_id, kind, description, room_id) values (org_a, 'maintenance', 'Too warm', room_a);
    ok := false;
  exception when invalid_parameter_value then ok := sqlerrm = 'Choose the equipment the request is about.';
  end;
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n';
  if ok then passed := passed + 1; else failed := failed + 1; end if;

  label := 'equipment must be in the chosen room';
  begin
    insert into public.service_requests (organization_id, kind, description, room_id, asset_id) values (org_a, 'maintenance', 'Too warm', room_2, a1);
    ok := false;
  exception when invalid_parameter_value then ok := true;
  end;
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n';
  if ok then passed := passed + 1; else failed := failed + 1; end if;

  insert into public.service_requests (organization_id, kind, description, room_id, asset_id, priority)
  values (org_a, 'maintenance', '  AC is blowing warm air since morning  ', room_a, a1, 'low')
  returning id into r1;
  execute 'reset role';
  select * into rec from public.service_requests where id = r1;
  ok := rec.code = 'SR-' || yr || '-0001' and rec.requested_by = u_fac and rec.requester_name = 'Dr Meera Iyer'
        and rec.requester_role = 'faculty' and rec.requester_phone = '+91 98450 11111'
        and rec.priority = 'high' and rec.priority_locked and rec.sla_hours = 12
        and abs(extract(epoch from (rec.due_at - (rec.created_at + interval '12 hours')))) < 2
        and rec.title = 'AC is blowing warm air since morning' and rec.status = 'open';
  label := 'SR-<year>-0001; requester stamped from the session; priority locked from the sub-category (High); deadline now + 12 h';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n';
  if ok then passed := passed + 1; else failed := failed + 1; end if;

  select count(*) into n from public.notifications where user_id = u_admin and type = 'request_raised' and ref_id = r1;
  ok := n = 1;
  label := 'Admins are told about a new request';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n';
  if ok then passed := passed + 1; else failed := failed + 1; end if;

  -- With no asset priority, the requester chooses; housekeeping needs no equipment.
  perform set_config('request.jwt.claims', json_build_object('sub', u_fac, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  insert into public.service_requests (organization_id, kind, description, room_id, priority)
  values (org_a, 'housekeeping', 'Spill near the door', room_2, 'critical') returning id into r2;
  select priority, priority_locked, sla_hours into rec from public.service_requests where id = r2;
  ok := rec.priority = 'critical' and not rec.priority_locked and rec.sla_hours = 4;
  label := 'without an asset priority the requester chooses (Critical, 4 h); housekeeping needs no equipment';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n';
  if ok then passed := passed + 1; else failed := failed + 1; end if;

  label := 'requests can''t be edited directly';
  begin
    update public.service_requests set status = 'resolved' where id = r1;
    ok := false;
  exception when insufficient_privilege then ok := true;
  end;
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n';
  if ok then passed := passed + 1; else failed := failed + 1; end if;

  select count(*) into n from public.service_requests;
  ok := n = 2;
  label := 'a requester sees their own requests';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n';
  if ok then passed := passed + 1; else failed := failed + 1; end if;

  -- Guests: 5 an hour.
  perform set_config('request.jwt.claims', json_build_object('sub', u_guest, 'role', 'authenticated')::text, true);
  for i in 1..5 loop
    insert into public.service_requests (organization_id, kind, description, room_id) values (org_a, 'housekeeping', 'Guest ' || i, room_2);
  end loop;
  label := 'a guest can raise 5 requests an hour, not a 6th';
  begin
    insert into public.service_requests (organization_id, kind, description, room_id) values (org_a, 'housekeeping', 'Guest 6', room_2);
    ok := false;
  exception when invalid_parameter_value then ok := sqlerrm like 'You''ve raised 5 requests in the last hour%';
  end;
  ok := ok and (select count(*) from public.service_requests) = 5;
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n';
  if ok then passed := passed + 1; else failed := failed + 1; end if;

  -- Admin: request → job, assigned → In Progress.
  perform set_config('request.jwt.claims', json_build_object('sub', u_admin, 'role', 'authenticated')::text, true);
  select count(*) into n from public.service_requests;
  ok := n = 7;
  job := public.request_to_job(org_a, r1, null, null, 'Check the gas first');
  select * into rec from public.work_orders where id = job;
  ok := ok and rec.kind = 'corrective' and rec.source = 'service_request' and rec.source_id = r1 and rec.priority = 'high'
        and rec.asset_id = a1 and rec.code is null and rec.instructions = 'Check the gas first'
        and (select status from public.service_requests where id = r1) = 'open'
        and (select work_order_id from public.service_requests where id = r1) = job;
  label := 'an Admin sees every request and turns one into a corrective job (Pending Assignment, request still Open)';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n';
  if ok then passed := passed + 1; else failed := failed + 1; end if;

  label := 'a request gets only one job';
  begin
    perform public.request_to_job(org_a, r1);
    ok := false;
  exception when invalid_parameter_value then ok := true;
  end;
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n';
  if ok then passed := passed + 1; else failed := failed + 1; end if;

  update public.work_orders set assigned_to = u_tech where id = job;
  ok := (select status from public.service_requests where id = r1) = 'in_progress';
  label := 'assigning its job puts the request In Progress';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n';
  if ok then passed := passed + 1; else failed := failed + 1; end if;

  -- The technician on the job sees the request.
  perform set_config('request.jwt.claims', json_build_object('sub', u_tech, 'role', 'authenticated')::text, true);
  select count(*) into n from public.service_requests;
  ok := n = 1;
  label := 'the person on the job sees that request only';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n';
  if ok then passed := passed + 1; else failed := failed + 1; end if;

  perform set_config('request.jwt.claims', json_build_object('sub', u_admin, 'role', 'authenticated')::text, true);
  label := 'a request with a job open can''t be dismissed';
  begin
    perform public.dismiss_request(org_a, r1, 'Not needed');
    ok := false;
  exception when invalid_parameter_value then ok := sqlerrm like '% has a job open. Cancel the job first.';
  end;
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n';
  if ok then passed := passed + 1; else failed := failed + 1; end if;

  update public.work_orders set status = 'completed', solution = 'Refilled gas' where id = job;
  execute 'reset role';
  ok := (select status from public.service_requests where id = r1) = 'resolved'
        and (select resolved_at from public.service_requests where id = r1) is not null
        and exists (select 1 from public.notifications where user_id = u_fac and type = 'request_resolved' and ref_id = r1 and body = 'Refilled gas');
  label := 'completing the job resolves the request and tells the requester what was done';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n';
  if ok then passed := passed + 1; else failed := failed + 1; end if;
  execute 'set local role authenticated';

  -- Housekeeping request → cleaning job, cancelled → Open again, then dismissed.
  job := public.request_to_job(org_a, r2, u_tech);
  ok := (select kind from public.work_orders where id = job) = 'housekeeping'
        and (select status from public.service_requests where id = r2) = 'in_progress';
  update public.work_orders set status = 'cancelled', cancel_reason = 'Raised twice' where id = job;
  ok := ok and (select status from public.service_requests where id = r2) = 'open'
        and (select work_order_id from public.service_requests where id = r2) is null;
  label := 'a housekeeping request becomes a cleaning job; cancelling the job reopens the request';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n';
  if ok then passed := passed + 1; else failed := failed + 1; end if;

  label := 'dismissing needs a reason';
  begin
    perform public.dismiss_request(org_a, r2, '   ');
    ok := false;
  exception when invalid_parameter_value then ok := true;
  end;
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n';
  if ok then passed := passed + 1; else failed := failed + 1; end if;

  perform public.dismiss_request(org_a, r2, 'Already cleaned by the event team');
  execute 'reset role';
  select * into rec from public.service_requests where id = r2;
  ok := rec.status = 'closed' and rec.closed_by = u_admin and rec.close_reason = 'Already cleaned by the event team'
        and exists (select 1 from public.notifications where user_id = u_fac and type = 'request_closed' and ref_id = r2);
  label := 'dismissing closes it with the reason and tells the requester';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n';
  if ok then passed := passed + 1; else failed := failed + 1; end if;
  execute 'set local role authenticated';

  -- SLA hours: Admin only, new requests only.
  perform public.set_sla_hours(org_a, 2, 8, 24, 72);
  ok := (select sla_hours from public.service_requests where id = r1) = 12
        and (select sla_hours ->> 'critical' from public.organizations where id = org_a) = '2';
  label := 'SLA hours change for new requests only';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n';
  if ok then passed := passed + 1; else failed := failed + 1; end if;

  label := 'an Admin can''t rewrite the organisation row directly (slug, status, logos)';
  begin
    update public.organizations set slug = 'zz-taken' where id = org_a;
    ok := false;
  exception when insufficient_privilege then ok := true;
  end;
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n';
  if ok then passed := passed + 1; else failed := failed + 1; end if;

  perform set_config('request.jwt.claims', json_build_object('sub', u_tech, 'role', 'authenticated')::text, true);
  label := 'staff can''t change SLA hours, make jobs from requests or dismiss them';
  ok := true;
  begin perform public.set_sla_hours(org_a, 1, 1, 1, 1); ok := false; exception when insufficient_privilege then null; end;
  begin perform public.request_to_job(org_a, r1); ok := false; exception when insufficient_privilege then null; end;
  begin perform public.dismiss_request(org_a, r1, 'x'); ok := false; exception when insufficient_privilege then null; end;
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n';
  if ok then passed := passed + 1; else failed := failed + 1; end if;

  -- Another client.
  perform set_config('request.jwt.claims', json_build_object('sub', u_admin_b, 'role', 'authenticated')::text, true);
  perform set_config('request.headers', json_build_object('x-org-id', org_b)::text, true);
  select count(*) into n from public.service_requests where organization_id = org_a;
  ok := n = 0;
  label := 'another client sees none, and can''t raise one in this client';
  begin
    insert into public.service_requests (organization_id, kind, description, room_id) values (org_a, 'housekeeping', 'X', room_2);
    ok := false;
  exception when insufficient_privilege then ok := ok;
  end;
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n';
  if ok then passed := passed + 1; else failed := failed + 1; end if;

  execute 'reset role';
  perform set_config('request.jwt.claims', '', true);
  execute 'set local role anon';
  label := 'signed out: no access';
  begin
    select count(*) into n from public.service_requests;
    ok := false;
  exception when insufficient_privilege then ok := true;
  end;
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n';
  if ok then passed := passed + 1; else failed := failed + 1; end if;

  execute 'reset role';
  raise exception E'\n%RESULT: % passed, % failed', report, passed, failed;
end;
$test$;
