-- AssetNXG v2 · PM schedules tests: starting for many assets (scheduled /
-- skipped with reasons), first-date limits, only through the function, the
-- next job made from the day done, stopping, retiring, who may do what.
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
  sub_a     uuid;
  a1        uuid;
  a2        uuid;
  a_old     uuid;
  tpl       uuid;
  s1        uuid;
  s2        uuid;
  j1        uuid;
  j_next    uuid;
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
    (u_admin, 'admin@test.invalid'), (u_tech, 'tech@test.invalid'), (u_admin_b, 'adminb@test.invalid');
  insert into public.organizations (id, name, short_name, slug) values
    (org_a, 'Test Org A', 'TOA', 'zz-test-a'), (org_b, 'Test Org B', 'TOB', 'zz-test-b');
  insert into public.organization_modules (organization_id, module, enabled) values
    (org_a, 'maintenance', true), (org_b, 'maintenance', true);
  insert into public.memberships (organization_id, user_id, roles) values
    (org_a, u_admin, '{admin}'), (org_a, u_tech, '{technician}'), (org_b, u_admin_b, '{admin}');
  today := private.org_today(org_a);

  with c as (insert into public.campuses (organization_id, name) values (org_a, 'Main') returning id),
       b as (insert into public.buildings (organization_id, campus_id, name) select org_a, id, 'Block A' from c returning id)
  insert into public.rooms (organization_id, building_id, name) select org_a, id, 'Lab 204' from b returning id into room_a;
  with c as (insert into public.categories (organization_id, name) values (org_a, 'HVAC') returning id)
  insert into public.sub_categories (organization_id, category_id, name, sla_priority)
  select org_a, id, 'Split AC', 'high' from c returning id into sub_a;
  insert into public.assets (organization_id, name, sub_category_id, room_id) values (org_a, 'AC 1', sub_a, room_a) returning id into a1;
  insert into public.assets (organization_id, name, sub_category_id, room_id, sla_priority) values (org_a, 'AC 2', sub_a, room_a, 'critical') returning id into a2;
  insert into public.assets (organization_id, name, sub_category_id, room_id, status, retired_on, retire_reason)
  values (org_a, 'Old AC', sub_a, room_a, 'retired', today, 'Scrapped') returning id into a_old;
  insert into public.checklist_templates (organization_id, kind, title, repeats, items) values
    (org_a, 'pm', 'AC monthly', 'monthly', '[{"key":"filters","text":"Clean filters","response":"checkbox","mandatory":false,"photo_required":false}]')
  returning id into tpl;

  perform set_config('request.jwt.claims', json_build_object('sub', u_admin, 'role', 'authenticated')::text, true);
  perform set_config('request.headers', json_build_object('x-org-id', org_a)::text, true);
  execute 'set local role authenticated';

  select count(*) filter (where result = 'Scheduled') into n
  from public.start_schedules(org_a, tpl, array[a1, a2, a_old], today);
  ok := n = 2;
  select count(*) into n from public.schedules where organization_id = org_a and ended_at is null;
  ok := ok and n = 2;
  select * into rec from public.work_orders where asset_id = a1 and source = 'scheduled';
  ok := ok and rec.kind = 'preventive' and rec.code is null and rec.due_on = today and rec.repeats = 'monthly'
        and rec.priority = 'high' and jsonb_array_length(rec.checklist) = 1 and rec.title = 'AC monthly';
  ok := ok and (select priority from public.work_orders where asset_id = a2 and source = 'scheduled') = 'critical';
  label := 'starting for 3 assets schedules 2, skips the retired one; each gets its first job (priority from asset or sub-category)';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n';
  if ok then passed := passed + 1; else failed := failed + 1; end if;

  select result into label from public.start_schedules(org_a, tpl, array[a1], today + 3);
  ok := label = 'Skipped: already running this checklist.';
  label := 'never the same checklist twice on one asset';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n';
  if ok then passed := passed + 1; else failed := failed + 1; end if;

  label := 'the first job can''t be due before today, nor more than 2 years ahead';
  ok := true;
  begin perform public.start_schedules(org_a, tpl, array[a1], today - 1); ok := false;
  exception when invalid_parameter_value then null; end;
  begin perform public.start_schedules(org_a, tpl, array[a1], (today + interval '2 years 1 day')::date); ok := false;
  exception when invalid_parameter_value then null; end;
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n';
  if ok then passed := passed + 1; else failed := failed + 1; end if;

  label := 'schedules can''t be added directly, only with Start schedule';
  begin
    insert into public.schedules (organization_id, asset_id, template_id, first_due_on) values (org_a, a1, tpl, today);
    ok := false;
  exception when insufficient_privilege then ok := true;
  end;
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n';
  if ok then passed := passed + 1; else failed := failed + 1; end if;

  -- Complete a1's job: the next one is due a month after the day done.
  select id, source_id into j1, s1 from public.work_orders where asset_id = a1 and source = 'scheduled';
  update public.work_orders set assigned_to = u_tech where id = j1;
  execute 'reset role';
  update public.work_orders set completion_photo = 'org/photo.jpg' where id = j1;
  execute 'set local role authenticated';
  update public.work_orders set status = 'completed' where id = j1;
  select * into rec from public.work_orders where source_id = s1 and status = 'scheduled';
  j_next := rec.id;
  ok := rec.id is not null and rec.due_on = (today + interval '1 month')::date and rec.code is null
        and rec.assigned_to is null and rec.priority = 'high' and rec.template_id = tpl;
  label := 'completing a scheduled job makes the next one: due = day done + interval, unassigned';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n';
  if ok then passed := passed + 1; else failed := failed + 1; end if;

  select count(*) into n from public.work_orders where source_id = s1;
  ok := n = 2;
  label := 'only one next job is made';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n';
  if ok then passed := passed + 1; else failed := failed + 1; end if;

  -- Stop a1's schedule: it ends and its job not yet started is cancelled.
  n := public.stop_schedule(org_a, s1, 'Moved to AMC');
  ok := n = 1 and (select end_reason from public.schedules where id = s1) = 'Moved to AMC'
        and (select status from public.work_orders where id = j_next) = 'cancelled'
        and (select cancel_reason from public.work_orders where id = j_next) = 'Schedule stopped: Moved to AMC';
  label := 'stopping a schedule ends it and cancels its job not yet started';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n';
  if ok then passed := passed + 1; else failed := failed + 1; end if;

  label := 'an ended schedule can''t change; stopping needs a reason';
  ok := true;
  begin update public.schedules set end_reason = 'Other' where id = s1; ok := false;
  exception when invalid_parameter_value then null; end;
  begin perform public.stop_schedule(org_a, s1, '  '); ok := false;
  exception when invalid_parameter_value then null; end;
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n';
  if ok then passed := passed + 1; else failed := failed + 1; end if;

  select result into label from public.start_schedules(org_a, tpl, array[a1], today);
  ok := label = 'Scheduled';
  label := 'once stopped, the checklist can be started again';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n';
  if ok then passed := passed + 1; else failed := failed + 1; end if;

  -- Retire a2: its schedule ends, its job not yet started is cancelled.
  select source_id into s2 from public.work_orders where asset_id = a2 and source = 'scheduled';
  update public.assets set status = 'retired', retire_reason = 'Replaced' where id = a2;
  ok := (select end_reason from public.schedules where id = s2) = 'Asset retired'
        and (select status from public.work_orders where source_id = s2) = 'cancelled';
  label := 'retiring an asset ends its schedules and cancels its jobs not yet started';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n';
  if ok then passed := passed + 1; else failed := failed + 1; end if;

  -- Technician: reads, can't start or stop.
  perform set_config('request.jwt.claims', json_build_object('sub', u_tech, 'role', 'authenticated')::text, true);
  select count(*) into n from public.schedules;
  ok := n = 3;
  label := 'staff read schedules but can''t start or stop them';
  begin
    perform public.start_schedules(org_a, tpl, array[a1], today);
    ok := false;
  exception when insufficient_privilege then null;
  end;
  ok := ok and public.stop_schedule(org_a, (select id from public.schedules where asset_id = a1 and ended_at is null), 'No') = 0;
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n';
  if ok then passed := passed + 1; else failed := failed + 1; end if;

  -- Another client.
  perform set_config('request.jwt.claims', json_build_object('sub', u_admin_b, 'role', 'authenticated')::text, true);
  perform set_config('request.headers', json_build_object('x-org-id', org_b)::text, true);
  select count(*) into n from public.schedules where organization_id = org_a;
  ok := n = 0;
  label := 'another client sees none, and can''t start schedules on this one';
  begin
    perform public.start_schedules(org_a, tpl, array[a1], today);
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
    select count(*) into n from public.schedules;
    ok := false;
  exception when insufficient_privilege then ok := true;
  end;
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n';
  if ok then passed := passed + 1; else failed := failed + 1; end if;

  execute 'reset role';
  raise exception E'\n%RESULT: % passed, % failed', report, passed, failed;
end;
$test$;
