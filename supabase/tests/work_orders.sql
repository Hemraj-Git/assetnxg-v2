-- AssetNXG v2 · work orders tests: numbering on assignment (shared counter
-- per type, IST year), checklist copies, where a job is, assignees, status
-- flow, "Can start from", closing rules, asset status, notifications, who
-- may read and write, modules.
-- Deletes: see work_orders_deletes.sql (SQL editor).
--
-- Leaves NOTHING behind. "RESULT: n passed, 0 failed" = good.

do $test$
declare
  org_a     uuid := gen_random_uuid();
  org_b     uuid := gen_random_uuid();
  u_admin   uuid := gen_random_uuid();
  u_tech    uuid := gen_random_uuid();
  u_tech2   uuid := gen_random_uuid();
  u_guest   uuid := gen_random_uuid();
  u_admin_b uuid := gen_random_uuid();
  room_a    uuid;
  room_b    uuid;
  sub_a     uuid;
  a1        uuid;
  a_old     uuid;
  tpl       uuid;
  w1        uuid;
  w2        uuid;
  pm        uuid;
  hk        uuid;
  yr        text;
  v_code    text;
  rec       record;
  n         int;
  report    text := '';
  passed    int := 0;
  failed    int := 0;
  ok        boolean;
  label     text;
begin
  insert into auth.users (id, email) values
    (u_admin, 'admin@test.invalid'), (u_tech, 'tech@test.invalid'), (u_tech2, 'tech2@test.invalid'),
    (u_guest, 'guest@test.invalid'), (u_admin_b, 'adminb@test.invalid');
  insert into public.organizations (id, name, short_name, slug) values
    (org_a, 'Test Org A', 'TOA', 'zz-test-a'), (org_b, 'Test Org B', 'TOB', 'zz-test-b');
  insert into public.organization_modules (organization_id, module, enabled) values
    (org_a, 'maintenance', true), (org_a, 'housekeeping', true), (org_b, 'maintenance', true);
  insert into public.memberships (organization_id, user_id, roles) values
    (org_a, u_admin, '{admin}'), (org_a, u_tech, '{technician}'), (org_a, u_tech2, '{technician}'),
    (org_a, u_guest, '{guest}'), (org_b, u_admin_b, '{admin}');
  yr := extract(year from private.org_today(org_a))::int::text;

  with c as (insert into public.campuses (organization_id, name) values (org_a, 'Main') returning id),
       b as (insert into public.buildings (organization_id, campus_id, name) select org_a, id, 'Block A' from c returning id)
  insert into public.rooms (organization_id, building_id, name) select org_a, id, 'Lab 204' from b returning id into room_a;
  with c as (insert into public.campuses (organization_id, name) values (org_b, 'B') returning id),
       b as (insert into public.buildings (organization_id, campus_id, name) select org_b, id, 'B' from c returning id)
  insert into public.rooms (organization_id, building_id, name) select org_b, id, 'B room' from b returning id into room_b;
  with c as (insert into public.categories (organization_id, name) values (org_a, 'HVAC') returning id)
  insert into public.sub_categories (organization_id, category_id, name) select org_a, id, 'Split AC' from c returning id into sub_a;
  insert into public.assets (organization_id, name, sub_category_id, room_id) values (org_a, 'AC 1', sub_a, room_a) returning id into a1;
  insert into public.assets (organization_id, name, sub_category_id, room_id, status, retired_on, retire_reason)
  values (org_a, 'Old AC', sub_a, room_a, 'retired', private.org_today(org_a), 'Scrapped') returning id into a_old;
  insert into public.checklist_templates (organization_id, kind, title, repeats, items) values
    (org_a, 'pm', 'AC monthly', 'monthly',
     '[{"key":"filters","text":"Clean filters","response":"checkbox","mandatory":true,"photo_required":false},
       {"key":"gas","text":"Gas pressure","response":"numeric","unit":"psi","mandatory":false,"photo_required":true}]')
  returning id into tpl;

  perform set_config('request.jwt.claims', json_build_object('sub', u_admin, 'role', 'authenticated')::text, true);
  perform set_config('request.headers', json_build_object('x-org-id', org_a)::text, true);
  execute 'set local role authenticated';

  -- A breakdown logged without anyone assigned.
  insert into public.work_orders (organization_id, kind, title, asset_id, due_on, issue_logged)
  values (org_a, 'corrective', ' AC not cooling ', a1, private.org_today(org_a), 'Warm air from the vent')
  returning id into w1;
  select * into rec from public.work_orders where id = w1;
  ok := rec.code is null and rec.status = 'scheduled' and rec.room_id = room_a and rec.title = 'AC not cooling'
        and rec.checklist = '[]'::jsonb and rec.created_by = u_admin;
  label := 'an unassigned job has no number yet ("Pending Assignment"); room comes from the asset';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n';
  if ok then passed := passed + 1; else failed := failed + 1; end if;

  update public.work_orders set assigned_to = u_tech where id = w1;
  select * into rec from public.work_orders where id = w1;
  ok := rec.code = 'WO-CR-' || yr || '-0001' and rec.assigned_at is not null
        and (select status from public.assets where id = a1) = 'under_maintenance';
  label := 'first assignment numbers it (WO-CR-<IST year>-0001) and puts the asset under maintenance';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n';
  if ok then passed := passed + 1; else failed := failed + 1; end if;

  execute 'reset role';
  select count(*) into n from public.notifications
  where user_id = u_tech and type = 'wo_assigned' and ref_id = w1 and ref_number = rec.code;
  ok := n = 1;
  label := 'the person assigned is notified';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n';
  if ok then passed := passed + 1; else failed := failed + 1; end if;
  execute 'set local role authenticated';

  insert into public.work_orders (organization_id, kind, title, room_id, due_on, assigned_to)
  values (org_a, 'corrective', 'Door hinge broken', room_a, private.org_today(org_a), u_tech2)
  returning id, code into w2, v_code;
  ok := v_code = 'WO-CR-' || yr || '-0002';
  label := 'a job created assigned takes the next number from the same counter (0002)';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n';
  if ok then passed := passed + 1; else failed := failed + 1; end if;

  label := 'only staff of this client can be assigned (not a guest, not another client)';
  ok := true;
  begin update public.work_orders set assigned_to = u_guest where id = w2; ok := false;
  exception when invalid_parameter_value then null; end;
  begin update public.work_orders set assigned_to = u_admin_b where id = w2; ok := false;
  exception when invalid_parameter_value then null; end;
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n';
  if ok then passed := passed + 1; else failed := failed + 1; end if;

  label := 'a retired asset takes no new jobs';
  begin
    insert into public.work_orders (organization_id, kind, title, asset_id, due_on) values (org_a, 'corrective', 'X', a_old, current_date);
    ok := false;
  exception when invalid_parameter_value then ok := true;
  end;
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n';
  if ok then passed := passed + 1; else failed := failed + 1; end if;

  -- Preventive from a template, due in a month: the checklist is a copy.
  insert into public.work_orders (organization_id, kind, title, asset_id, template_id, due_on, assigned_to)
  values (org_a, 'preventive', 'AC monthly PM', a1, tpl, private.org_today(org_a) + 30, u_tech)
  returning id into pm;
  select * into rec from public.work_orders where id = pm;
  ok := rec.code = 'WO-PM-' || yr || '-0001' and rec.repeats = 'monthly' and rec.template_version = 1
        and jsonb_array_length(rec.checklist) = 2;
  label := 'a PM job copies its template''s checklist and interval (WO-PM-…-0001)';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n';
  if ok then passed := passed + 1; else failed := failed + 1; end if;

  label := 'a recurring PM job can''t start before its window ("Can start from")';
  begin
    update public.work_orders set status = 'in_progress' where id = pm;
    ok := false;
  exception when invalid_parameter_value then
    ok := sqlerrm = 'This job can start from ' || to_char(private.org_today(org_a) + 23, 'DD-MM-YYYY') || '.';
  end;
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n';
  if ok then passed := passed + 1; else failed := failed + 1; end if;

  update public.work_orders set due_on = private.org_today(org_a) + 5, status = 'in_progress' where id = pm;
  label := 'inside the window it starts; completing still needs the photo and required steps';
  begin
    update public.work_orders set status = 'completed' where id = pm;
    ok := false;
  exception when invalid_parameter_value then ok := sqlerrm = 'Add the completion photo first.';
  end;
  ok := ok and (select started_at from public.work_orders where id = pm) is not null;
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n';
  if ok then passed := passed + 1; else failed := failed + 1; end if;

  ok := private.checklist_gap((select checklist from public.work_orders where id = pm), '{}') = 'Finish the required step “Clean filters” first.'
        and private.checklist_gap((select checklist from public.work_orders where id = pm), '{"filters":{"value":true}}') = 'Add the photo for “Gas pressure” first.'
        and private.checklist_gap((select checklist from public.work_orders where id = pm), '{"filters":{"value":true},"gas":{"value":"62","photo":"p.jpg"}}') is null;
  label := 'required steps and photos are checked before closing';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n';
  if ok then passed := passed + 1; else failed := failed + 1; end if;

  -- The breakdown: start, then complete with the solution.
  update public.work_orders set status = 'in_progress' where id = w1;
  label := 'a job under way can''t be left with no one assigned';
  begin
    update public.work_orders set assigned_to = null where id = w1;
    ok := false;
  exception when invalid_parameter_value then ok := sqlerrm like 'A job under way needs someone assigned%';
  end;
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n';
  if ok then passed := passed + 1; else failed := failed + 1; end if;

  label := 'a breakdown needs the solution before it can be completed';
  begin
    update public.work_orders set status = 'completed' where id = w1;
    ok := false;
  exception when invalid_parameter_value then ok := sqlerrm = 'Say what was done to fix it.';
  end;
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n';
  if ok then passed := passed + 1; else failed := failed + 1; end if;

  update public.work_orders
  set status = 'completed', diagnosis = 'Low gas', solution = 'Refilled gas, fixed leak',
      parts_used = '[{"name":"R32 gas","qty":1}]'
  where id = w1;
  select * into rec from public.work_orders where id = w1;
  ok := rec.status = 'completed' and rec.completed_at is not null and rec.started_at is not null
        and (select status from public.assets where id = a1) = 'operational';
  label := 'completing stamps the time and returns the asset to service';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n';
  if ok then passed := passed + 1; else failed := failed + 1; end if;

  label := 'a completed job can''t be changed';
  begin
    update public.work_orders set title = 'Edited' where id = w1;
    ok := false;
  exception when invalid_parameter_value then ok := true;
  end;
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n';
  if ok then passed := passed + 1; else failed := failed + 1; end if;

  label := 'a job can''t go back to Scheduled; cancelling needs a reason';
  ok := true;
  begin update public.work_orders set status = 'scheduled' where id = pm; ok := false;
  exception when invalid_parameter_value then null; end;
  begin update public.work_orders set status = 'cancelled' where id = w2; ok := false;
  exception when invalid_parameter_value then null; end;
  update public.work_orders set status = 'cancelled', cancel_reason = 'Duplicate of WO-CR' where id = w2;
  ok := ok and (select cancelled_at from public.work_orders where id = w2) is not null;
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n';
  if ok then passed := passed + 1; else failed := failed + 1; end if;

  label := 'the number, type and checklist can''t be changed by the app';
  ok := true;
  begin update public.work_orders set code = 'WO-1' where id = pm; ok := false;
  exception when insufficient_privilege then null; end;
  begin update public.work_orders set kind = 'corrective' where id = pm; ok := false;
  exception when insufficient_privilege then null; end;
  begin update public.work_orders set checklist = '[]' where id = pm; ok := false;
  exception when insufficient_privilege then null; end;
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n';
  if ok then passed := passed + 1; else failed := failed + 1; end if;

  -- Housekeeping: a room, the fixed checklist, done from the desk.
  label := 'housekeeping needs a room';
  begin
    insert into public.work_orders (organization_id, kind, title, due_on) values (org_a, 'housekeeping', 'Clean', current_date);
    ok := false;
  exception when invalid_parameter_value then ok := true;
  end;
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n';
  if ok then passed := passed + 1; else failed := failed + 1; end if;

  insert into public.work_orders (organization_id, kind, title, room_id, due_on, assigned_to)
  values (org_a, 'housekeeping', 'Daily clean', room_a, private.org_today(org_a), u_tech2) returning id into hk;
  update public.work_orders set status = 'completed' where id = hk;
  select * into rec from public.work_orders where id = hk;
  ok := rec.code = 'WO-HK-' || yr || '-0001' and jsonb_array_length(rec.checklist) = 5
        and rec.status = 'completed' and rec.solution like 'Room sanitised%';
  label := 'housekeeping gets the fixed 5-step room checklist and can be marked done from the desk';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n';
  if ok then passed := passed + 1; else failed := failed + 1; end if;

  -- Technician: own jobs only, changes nothing from the desk API.
  perform set_config('request.jwt.claims', json_build_object('sub', u_tech, 'role', 'authenticated')::text, true);
  select count(*) into n from public.work_orders;
  ok := n = 2;
  update public.work_orders set title = 'Mine now' where id = pm;
  get diagnostics n = row_count;
  ok := ok and n = 0;
  label := 'a technician sees only the jobs assigned to them, and can''t edit them through the desk';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n';
  if ok then passed := passed + 1; else failed := failed + 1; end if;

  label := 'a technician can''t create jobs';
  begin
    insert into public.work_orders (organization_id, kind, title, room_id, due_on) values (org_a, 'corrective', 'X', room_a, current_date);
    ok := false;
  exception when insufficient_privilege then ok := true;
  end;
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n';
  if ok then passed := passed + 1; else failed := failed + 1; end if;

  -- Another client.
  perform set_config('request.jwt.claims', json_build_object('sub', u_admin_b, 'role', 'authenticated')::text, true);
  perform set_config('request.headers', json_build_object('x-org-id', org_b)::text, true);
  select count(*) into n from public.work_orders where organization_id = org_a;
  ok := n = 0;
  label := 'another client sees none of the jobs';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n';
  if ok then passed := passed + 1; else failed := failed + 1; end if;

  -- Housekeeping module off: its jobs are hidden.
  execute 'reset role';
  update public.organization_modules set enabled = false where organization_id = org_a and module = 'housekeeping';
  perform set_config('request.jwt.claims', json_build_object('sub', u_admin, 'role', 'authenticated')::text, true);
  perform set_config('request.headers', json_build_object('x-org-id', org_a)::text, true);
  execute 'set local role authenticated';
  select count(*) into n from public.work_orders where kind = 'housekeeping';
  ok := n = 0 and (select count(*) from public.work_orders) = 3;
  label := 'with the Housekeeping module off, cleaning jobs are hidden';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n';
  if ok then passed := passed + 1; else failed := failed + 1; end if;

  execute 'reset role';
  perform set_config('request.jwt.claims', '', true);
  execute 'set local role anon';
  label := 'signed out: no access';
  begin
    select count(*) into n from public.work_orders;
    ok := false;
  exception when insufficient_privilege then ok := true;
  end;
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n';
  if ok then passed := passed + 1; else failed := failed + 1; end if;

  execute 'reset role';
  raise exception E'\n%RESULT: % passed, % failed', report, passed, failed;
end;
$test$;
