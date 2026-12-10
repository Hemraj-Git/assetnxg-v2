-- AssetNXG v2 · Assign reminders (owner, 09-12-2026): unassigned inspections
-- and preventive jobs due within 7 days, or overdue, are listed to each Admin
-- once a day; support logins and other roles aren't told; nothing with the
-- module off; nothing once everything has someone.
--
-- Leaves NOTHING behind. "RESULT: n passed, 0 failed" = good. (10-12-2026: 8 passed.)

do $test$
declare
  org_a     uuid := gen_random_uuid();
  org_b     uuid := gen_random_uuid();
  u_admin   uuid := gen_random_uuid();
  u_tech    uuid := gen_random_uuid();
  u_support uuid := gen_random_uuid();
  u_admin_b uuid := gen_random_uuid();
  room_a uuid; room_b uuid; sub_a uuid; sub_b uuid; a1 uuid; b1 uuid; tpl uuid; tpl_i uuid; tpl_b uuid;
  pm1 uuid; pm2 uuid; pm3 uuid; pm4 uuid; pm5 uuid; ins1 uuid;
  today date;
  n int;
  rec record;
  report text := ''; passed int := 0; failed int := 0; ok boolean; label text;
begin
  insert into auth.users (id, email, raw_user_meta_data) values
    (u_admin, 'admin@test.invalid', '{}'), (u_tech, 'tech@test.invalid', '{}'),
    (u_support, 'support.t@assetnxg.app', '{"full_name":"Support"}'), (u_admin_b, 'adminb@test.invalid', '{}');
  insert into public.organizations (id, name, short_name, slug) values
    (org_a, 'Test Org A', 'TOA', 'zz-test-a'), (org_b, 'Test Org B', 'TOB', 'zz-test-b');
  -- Client B has neither module switched on.
  insert into public.organization_modules (organization_id, module, enabled) values
    (org_a, 'maintenance', true), (org_a, 'inspections', true);
  insert into public.memberships (organization_id, user_id, roles) values
    (org_a, u_admin, '{admin}'), (org_a, u_tech, '{technician}'), (org_a, u_support, '{admin}'), (org_b, u_admin_b, '{admin}');
  today := private.org_today(org_a);

  with c as (insert into public.campuses (organization_id, name) values (org_a, 'Main') returning id),
       b as (insert into public.buildings (organization_id, campus_id, name) select org_a, id, 'Block A' from c returning id)
  insert into public.rooms (organization_id, building_id, name) select org_a, id, 'Room 1' from b returning id into room_a;
  with c as (insert into public.categories (organization_id, name) values (org_a, 'HVAC') returning id)
  insert into public.sub_categories (organization_id, category_id, name) select org_a, id, 'Split AC' from c returning id into sub_a;
  insert into public.assets (organization_id, name, sub_category_id, room_id) values (org_a, 'AC 1', sub_a, room_a) returning id into a1;
  with c as (insert into public.campuses (organization_id, name) values (org_b, 'B') returning id),
       b as (insert into public.buildings (organization_id, campus_id, name) select org_b, id, 'B' from c returning id)
  insert into public.rooms (organization_id, building_id, name) select org_b, id, 'B' from b returning id into room_b;
  with c as (insert into public.categories (organization_id, name) values (org_b, 'HVAC') returning id)
  insert into public.sub_categories (organization_id, category_id, name) select org_b, id, 'B AC' from c returning id into sub_b;
  insert into public.assets (organization_id, name, sub_category_id, room_id) values (org_b, 'B AC', sub_b, room_b) returning id into b1;
  insert into public.checklist_templates (organization_id, kind, title, repeats, items) values
    (org_a, 'pm', 'AC monthly', 'monthly', '[{"key":"f","text":"Clean the filter","response":"checkbox","mandatory":true,"photo_required":false}]')
  returning id into tpl;
  insert into public.checklist_templates (organization_id, kind, title, repeats, items) values
    (org_a, 'inspection', 'Fire check', 'quarterly', '[{"key":"p","text":"Pressure in green","response":"pass_fail","mandatory":true,"photo_required":false}]')
  returning id into tpl_i;

  -- The work, as the Admin.
  perform set_config('request.jwt.claims', json_build_object('sub', u_admin, 'role', 'authenticated')::text, true);
  perform set_config('request.headers', json_build_object('x-org-id', org_a)::text, true);
  insert into public.work_orders (organization_id, kind, title, asset_id, template_id, due_on) values (org_a, 'preventive', 'PM in 3 days', a1, tpl, today + 3) returning id into pm1;
  insert into public.work_orders (organization_id, kind, title, asset_id, template_id, due_on) values (org_a, 'preventive', 'PM overdue', a1, tpl, today) returning id into pm2;
  update public.work_orders set due_on = today - 2 where id = pm2;
  insert into public.work_orders (organization_id, kind, title, asset_id, template_id, due_on) values (org_a, 'preventive', 'PM in 8 days', a1, tpl, today + 8) returning id into pm3;
  insert into public.work_orders (organization_id, kind, title, asset_id, template_id, due_on, assigned_to) values (org_a, 'preventive', 'PM assigned', a1, tpl, today + 1, u_tech) returning id into pm4;
  insert into public.work_orders (organization_id, kind, title, asset_id, template_id, due_on) values (org_a, 'preventive', 'PM cancelled', a1, tpl, today + 2) returning id into pm5;
  update public.work_orders set status = 'cancelled', cancel_reason = 'Test: not needed' where id = pm5;
  insert into public.inspections (organization_id, title, asset_id, template_id, due_on) values (org_a, '', a1, tpl_i, today + 5) returning id into ins1;
  -- Client B: unassigned work, but its modules are off.
  perform set_config('request.jwt.claims', json_build_object('sub', u_admin_b, 'role', 'authenticated')::text, true);
  perform set_config('request.headers', json_build_object('x-org-id', org_b)::text, true);
  begin
    insert into public.work_orders (organization_id, kind, title, asset_id, due_on) values (org_b, 'corrective', 'B job', b1, today + 1);
  exception when others then null;
  end;
  perform set_config('request.jwt.claims', '', true);
  perform set_config('request.headers', '', true);
  delete from public.notifications where organization_id in (org_a, org_b);

  -- ── The daily run ───────────────────────────────────────────────────────
  perform private.remind_unassigned();

  select count(*) into n from public.notifications where organization_id = org_a and user_id = u_admin and type = 'needs_assignee';
  ok := n = 2;
  label := 'an Admin gets one notice per kind (inspections, preventive jobs)';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || ' (' || n || ')' || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  select * into rec from public.notifications where user_id = u_admin and type = 'needs_assignee' and ref_table = 'preventive_unassigned';
  -- Each job is listed by its asset and due date (all are on "AC 1" here), so
  -- the dates tell which were included.
  ok := rec.title = 'No one assigned yet: 2 preventive jobs due by ' || to_char(today + 3, 'DD-MM-YYYY') || ' (1 overdue)'
        and rec.body = 'AC 1 · due ' || to_char(today - 2, 'DD-MM-YYYY') || '; AC 1 · due ' || to_char(today + 3, 'DD-MM-YYYY');
  label := 'preventive: due within 7 days or overdue, unassigned, not cancelled; listed by asset and date, soonest first';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || ' [' || coalesce(rec.body, '-') || ']' || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  select * into rec from public.notifications where user_id = u_admin and type = 'needs_assignee' and ref_table = 'inspections';
  ok := rec.ref_id = ins1 and rec.title = 'No inspector yet: 1 inspection due by ' || to_char(today + 5, 'DD-MM-YYYY');
  label := 'a single inspection opens that inspection';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  select count(*) into n from public.notifications where type = 'needs_assignee' and user_id in (u_tech, u_support, u_admin_b);
  ok := n = 0;
  label := 'technicians, support logins and other clients are not told';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  perform private.remind_unassigned();
  select count(*) into n from public.notifications where user_id = u_admin and type = 'needs_assignee';
  ok := n = 2;
  label := 'running again the same day sends nothing more';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  -- Next day (today's notices gone), with the preventive jobs assigned.
  update public.work_orders set assigned_to = u_tech where id in (pm1, pm2);
  delete from public.notifications where organization_id = org_a;
  perform private.remind_unassigned();
  select count(*) into n from public.notifications where user_id = u_admin and type = 'needs_assignee';
  ok := n = 1 and exists (select 1 from public.notifications where user_id = u_admin and type = 'needs_assignee' and ref_table = 'inspections');
  label := 'once assigned, the preventive notice stops; the inspection one goes on';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  -- Module off: nothing for that kind.
  update public.organization_modules set enabled = false where organization_id = org_a and module = 'inspections';
  delete from public.notifications where organization_id = org_a;
  perform private.remind_unassigned();
  select count(*) into n from public.notifications where user_id = u_admin and type = 'needs_assignee';
  ok := n = 0;
  label := 'with Inspections switched off, nothing about inspections';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  label := 'only the scheduler runs it';
  perform set_config('request.jwt.claims', json_build_object('sub', u_admin, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  begin
    perform private.remind_unassigned();
    ok := false;
  exception when insufficient_privilege then ok := true; end;
  execute 'reset role';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  raise exception E'\n%RESULT: % passed, % failed', report, passed, failed;
end;
$test$;
