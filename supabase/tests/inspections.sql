-- AssetNXG v2 · inspections tests: INSP- numbers, checklist copy, closing
-- rules (required answers, "What is wrong" on fail, photos), the result,
-- the corrective job from a failed inspection, cancel, notifications, who
-- sees what, the module; inspection schedules (first, next, stop, retire).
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
  tpl       uuid;
  tpl_pm    uuid;
  i1        uuid;
  i2        uuid;
  i3        uuid;
  s1        uuid;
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
    (u_admin, 'admin@test.invalid'), (u_tech, 'tech@test.invalid'), (u_admin_b, 'adminb@test.invalid');
  insert into public.organizations (id, name, short_name, slug) values
    (org_a, 'Test Org A', 'TOA', 'zz-test-a'), (org_b, 'Test Org B', 'TOB', 'zz-test-b');
  insert into public.organization_modules (organization_id, module, enabled) values
    (org_a, 'inspections', true), (org_a, 'maintenance', true), (org_b, 'inspections', true);
  insert into public.memberships (organization_id, user_id, roles) values
    (org_a, u_admin, '{admin}'), (org_a, u_tech, '{technician}'), (org_b, u_admin_b, '{admin}');
  yr := extract(year from private.org_today(org_a))::int::text;
  today := private.org_today(org_a);

  with c as (insert into public.campuses (organization_id, name) values (org_a, 'Main') returning id),
       b as (insert into public.buildings (organization_id, campus_id, name) select org_a, id, 'Block A' from c returning id)
  insert into public.rooms (organization_id, building_id, name) select org_a, id, 'Lab 204' from b returning id into room_a;
  with c as (insert into public.categories (organization_id, name) values (org_a, 'Fire') returning id)
  insert into public.sub_categories (organization_id, category_id, name) select org_a, id, 'Extinguisher' from c returning id into sub_a;
  insert into public.assets (organization_id, name, sub_category_id, room_id) values (org_a, 'Extinguisher 1', sub_a, room_a) returning id into a1;
  insert into public.assets (organization_id, name, sub_category_id, room_id) values (org_a, 'Extinguisher 2', sub_a, room_a) returning id into a2;
  insert into public.checklist_templates (organization_id, kind, title, repeats, items) values
    (org_a, 'inspection', 'Fire extinguisher monthly', 'monthly',
     '[{"key":"pressure","text":"Pressure gauge in green","response":"pass_fail","mandatory":true,"photo_required":false},
       {"key":"seal","text":"Safety pin and seal intact","response":"pass_fail","mandatory":true,"photo_required":true},
       {"key":"note","text":"Location sign visible","response":"pass_fail","mandatory":false,"photo_required":false}]')
  returning id into tpl;
  insert into public.checklist_templates (organization_id, kind, title, repeats, items) values
    (org_a, 'pm', 'Some PM', 'monthly', '[{"key":"a","text":"A","response":"checkbox","mandatory":false,"photo_required":false}]')
  returning id into tpl_pm;

  perform set_config('request.jwt.claims', json_build_object('sub', u_admin, 'role', 'authenticated')::text, true);
  perform set_config('request.headers', json_build_object('x-org-id', org_a)::text, true);
  execute 'set local role authenticated';

  insert into public.inspections (organization_id, title, asset_id, template_id, due_on)
  values (org_a, '', a1, tpl, today) returning id into i1;
  select * into rec from public.inspections where id = i1;
  ok := rec.code = 'INSP-' || yr || '-0001' and rec.title = 'Fire extinguisher monthly' and rec.room_id = room_a
        and jsonb_array_length(rec.checklist) = 3 and rec.template_version = 1 and rec.repeats is null and rec.status = 'scheduled';
  label := 'INSP-<year>-0001 on creation; checklist copied; title from the checklist; room from the asset';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n';
  if ok then passed := passed + 1; else failed := failed + 1; end if;

  label := 'only inspection checklists can be used';
  begin
    insert into public.inspections (organization_id, title, asset_id, template_id, due_on) values (org_a, 'X', a1, tpl_pm, today);
    ok := false;
  exception when foreign_key_violation then ok := true;
  end;
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n';
  if ok then passed := passed + 1; else failed := failed + 1; end if;

  update public.inspections set assigned_to = u_tech, instructions = 'Check every floor' where id = i1;
  execute 'reset role';
  ok := exists (select 1 from public.notifications where user_id = u_tech and type = 'inspection_assigned' and ref_id = i1);
  execute 'set local role authenticated';
  label := 'the inspector is told';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n';
  if ok then passed := passed + 1; else failed := failed + 1; end if;

  label := 'required checkpoints must be answered';
  begin
    update public.inspections set status = 'completed' where id = i1;
    ok := false;
  exception when invalid_parameter_value then ok := sqlerrm = 'Answer “Pressure gauge in green” first.';
  end;
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n';
  if ok then passed := passed + 1; else failed := failed + 1; end if;

  label := 'a failed checkpoint needs "What is wrong"';
  begin
    update public.inspections set responses = '{"pressure":{"value":"fail"},"seal":{"value":"na"}}', status = 'completed' where id = i1;
    ok := false;
  exception when invalid_parameter_value then ok := sqlerrm = 'Say what is wrong for “Pressure gauge in green”.';
  end;
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n';
  if ok then passed := passed + 1; else failed := failed + 1; end if;

  label := 'a photo-required checkpoint needs its photo (unless N/A)';
  begin
    update public.inspections set responses = '{"pressure":{"value":"pass"},"seal":{"value":"pass"}}', status = 'completed' where id = i1;
    ok := false;
  exception when invalid_parameter_value then ok := sqlerrm = 'Add the photo for “Safety pin and seal intact” first.';
  end;
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n';
  if ok then passed := passed + 1; else failed := failed + 1; end if;

  update public.inspections
  set responses = '{"pressure":{"value":"pass"},"seal":{"value":"pass","photo":"org/seal.jpg"},"note":{"value":"pass"}}',
      remarks = 'All good', status = 'completed'
  where id = i1;
  select * into rec from public.inspections where id = i1;
  ok := rec.status = 'completed' and rec.result = 'pass' and rec.corrective_job_id is null and rec.completed_at is not null;
  label := 'all checkpoints passed: result Pass, no corrective job';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n';
  if ok then passed := passed + 1; else failed := failed + 1; end if;

  label := 'a completed inspection can''t be changed';
  begin
    update public.inspections set remarks = 'Edited' where id = i1;
    ok := false;
  exception when invalid_parameter_value then ok := true;
  end;
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n';
  if ok then passed := passed + 1; else failed := failed + 1; end if;

  -- A failed inspection makes a corrective job.
  insert into public.inspections (organization_id, title, asset_id, template_id, due_on, assigned_to)
  values (org_a, '', a2, tpl, today, u_tech) returning id into i2;
  update public.inspections
  set responses = '{"pressure":{"value":"fail","remarks":"Needle in red"},"seal":{"value":"na"}}', status = 'completed'
  where id = i2;
  select * into rec from public.inspections where id = i2;
  ok := rec.result = 'fail' and rec.corrective_job_id is not null;
  select * into rec from public.work_orders where id = rec.corrective_job_id;
  ok := ok and rec.kind = 'corrective' and rec.source = 'failed_inspection' and rec.source_id = i2 and rec.assigned_to is null
        and rec.asset_id = a2 and rec.issue_logged like '%Pressure gauge in green: Needle in red%' and rec.priority = 'high';
  label := 'a failed inspection makes an unassigned corrective job, linked, listing what is wrong';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n';
  if ok then passed := passed + 1; else failed := failed + 1; end if;

  insert into public.inspections (organization_id, title, room_id, template_id, due_on, assigned_to)
  values (org_a, 'Room check', room_a, tpl, today, u_tech) returning id into i3;
  update public.inspections set responses = '{"pressure":{"value":"na"},"seal":{"value":"na"}}', status = 'completed' where id = i3;
  ok := (select result from public.inspections where id = i3) = 'not_applicable';
  label := 'every answer N/A: result Not applicable';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n';
  if ok then passed := passed + 1; else failed := failed + 1; end if;

  -- Cancel.
  insert into public.inspections (organization_id, title, asset_id, template_id, due_on) values (org_a, '', a1, tpl, today) returning id into i3;
  label := 'cancelling needs a reason';
  begin
    update public.inspections set status = 'cancelled' where id = i3;
    ok := false;
  exception when invalid_parameter_value then ok := true;
  end;
  update public.inspections set status = 'cancelled', cancel_reason = 'Duplicate' where id = i3;
  ok := ok and (select cancelled_at from public.inspections where id = i3) is not null;
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n';
  if ok then passed := passed + 1; else failed := failed + 1; end if;

  -- Inspection schedules (only once schedules accept inspection checklists).
  if exists (select 1 from pg_constraint where conrelid = 'public.schedules'::regclass and conname = 'schedules_kind_check') then
    report := report || 'SKIP inspection schedules: run 20261119000000_schedules_allow_inspections.sql first' || E'\n';
  else
    select count(*) filter (where result = 'Scheduled') into n from public.start_schedules(org_a, tpl, array[a1], today + 30);
    select id into s1 from public.schedules where asset_id = a1 and template_id = tpl and ended_at is null;
    select * into rec from public.inspections where source_id = s1;
    ok := n = 1 and rec.source = 'scheduled' and rec.repeats = 'monthly' and rec.due_on = today + 30
          and (select kind from public.schedules where id = s1) = 'inspection';
    label := 'an inspection checklist can be scheduled; the first inspection is made';
    report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n';
    if ok then passed := passed + 1; else failed := failed + 1; end if;

    update public.inspections set assigned_to = u_tech where id = rec.id;
    label := 'a scheduled inspection can''t start before its window';
    begin
      update public.inspections set status = 'in_progress' where id = rec.id;
      ok := false;
    exception when invalid_parameter_value then ok := sqlerrm like 'This inspection can start from%';
    end;
    report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n';
    if ok then passed := passed + 1; else failed := failed + 1; end if;

    update public.inspections set due_on = today,
      responses = '{"pressure":{"value":"pass"},"seal":{"value":"pass","photo":"p.jpg"}}', status = 'completed'
    where id = rec.id;
    select * into rec from public.inspections where source_id = s1 and status = 'scheduled';
    ok := rec.id is not null and rec.due_on = (today + interval '1 month')::date and rec.assigned_to is null;
    label := 'completing it makes the next inspection: day done + interval';
    report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n';
    if ok then passed := passed + 1; else failed := failed + 1; end if;

    perform public.stop_schedule(org_a, s1, 'Moved to vendor');
    ok := (select status from public.inspections where id = rec.id) = 'cancelled';
    label := 'stopping the schedule cancels its inspection not yet started';
    report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n';
    if ok then passed := passed + 1; else failed := failed + 1; end if;

    perform public.start_schedules(org_a, tpl, array[a2], today);
    select id into s1 from public.schedules where asset_id = a2 and template_id = tpl and ended_at is null;
    update public.assets set status = 'retired', retire_reason = 'Expired' where id = a2;
    ok := (select status from public.inspections where source_id = s1) = 'cancelled'
          and (select ended_at from public.schedules where id = s1) is not null;
    label := 'retiring an asset cancels its inspections not yet started and ends the schedule';
    report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n';
    if ok then passed := passed + 1; else failed := failed + 1; end if;
  end if;

  -- Technician: own only; nothing through the desk API.
  perform set_config('request.jwt.claims', json_build_object('sub', u_tech, 'role', 'authenticated')::text, true);
  select count(*) into n from public.inspections where assigned_to <> u_tech or assigned_to is null;
  ok := n = 0 and (select count(*) from public.inspections) > 0;
  update public.inspections set remarks = 'Mine' where assigned_to = u_tech;
  get diagnostics n = row_count;
  ok := ok and n = 0;
  label := 'an inspector sees only their own inspections and can''t change them through the desk';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n';
  if ok then passed := passed + 1; else failed := failed + 1; end if;

  perform set_config('request.jwt.claims', json_build_object('sub', u_admin_b, 'role', 'authenticated')::text, true);
  perform set_config('request.headers', json_build_object('x-org-id', org_b)::text, true);
  select count(*) into n from public.inspections where organization_id = org_a;
  ok := n = 0;
  label := 'another client sees none';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n';
  if ok then passed := passed + 1; else failed := failed + 1; end if;

  execute 'reset role';
  update public.organization_modules set enabled = false where organization_id = org_a and module = 'inspections';
  perform set_config('request.jwt.claims', json_build_object('sub', u_admin, 'role', 'authenticated')::text, true);
  perform set_config('request.headers', json_build_object('x-org-id', org_a)::text, true);
  execute 'set local role authenticated';
  select count(*) into n from public.inspections;
  ok := n = 0;
  label := 'with the Inspections module off, inspections are hidden';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n';
  if ok then passed := passed + 1; else failed := failed + 1; end if;

  execute 'reset role';
  perform set_config('request.jwt.claims', '', true);
  execute 'set local role anon';
  label := 'signed out: no access';
  begin
    select count(*) into n from public.inspections;
    ok := false;
  exception when insufficient_privilege then ok := true;
  end;
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n';
  if ok then passed := passed + 1; else failed := failed + 1; end if;

  execute 'reset role';
  raise exception E'\n%RESULT: % passed, % failed', report, passed, failed;
end;
$test$;
