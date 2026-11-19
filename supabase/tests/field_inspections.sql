-- AssetNXG v2 · field app inspections: field_save_inspection. Rolls back.
-- "RESULT: n passed, 0 failed" = good. (Run 19-11-2026: 5 passed.)

do $test$
declare
  org_a uuid := gen_random_uuid();
  u_admin uuid := gen_random_uuid();
  u_insp uuid := gen_random_uuid();
  u_x uuid := gen_random_uuid();
  room_a uuid; sub_a uuid; a1 uuid; tpl uuid; ins uuid;
  p_s text; p_e text; p_c text; p_x text; v_code text; rec record;
  report text := ''; passed int := 0; failed int := 0; ok boolean; label text;
begin
  insert into auth.users (id, email) values (u_admin, 'admin@test.invalid'), (u_insp, 'insp@test.invalid'), (u_x, 'x@test.invalid');
  insert into public.organizations (id, name, short_name, slug) values (org_a, 'Test Org A', 'TOA', 'zz-test-a');
  insert into public.organization_modules (organization_id, module, enabled) values (org_a, 'inspections', true), (org_a, 'maintenance', true);
  insert into public.memberships (organization_id, user_id, roles) values (org_a, u_admin, '{admin}'), (org_a, u_insp, '{faculty}'), (org_a, u_x, '{technician}');
  with c as (insert into public.campuses (organization_id, name) values (org_a, 'Main') returning id),
       b as (insert into public.buildings (organization_id, campus_id, name) select org_a, id, 'Block A' from c returning id)
  insert into public.rooms (organization_id, building_id, name) select org_a, id, 'Lab 204' from b returning id into room_a;
  with c as (insert into public.categories (organization_id, name) values (org_a, 'Fire') returning id)
  insert into public.sub_categories (organization_id, category_id, name) select org_a, id, 'Extinguisher' from c returning id into sub_a;
  insert into public.assets (organization_id, name, sub_category_id, room_id) values (org_a, 'Extinguisher 1', sub_a, room_a) returning id into a1;
  insert into public.checklist_templates (organization_id, kind, title, repeats, items) values
    (org_a, 'inspection', 'Fire monthly', 'monthly', '[{"key":"p","text":"Pressure gauge in green","response":"pass_fail","mandatory":true,"photo_required":true},{"key":"s","text":"Safety pin in place","response":"pass_fail","mandatory":true,"photo_required":false}]')
  returning id into tpl;
  perform set_config('request.jwt.claims', json_build_object('sub', u_admin, 'role', 'authenticated')::text, true);
  perform set_config('request.headers', json_build_object('x-org-id', org_a)::text, true);
  execute 'set local role authenticated';
  insert into public.inspections (organization_id, title, asset_id, template_id, due_on, assigned_to)
  values (org_a, '', a1, tpl, private.org_today(org_a), u_insp) returning id into ins;
  execute 'reset role';
  p_s := org_a || '/inspections/' || ins || '/s.jpg'; p_e := org_a || '/inspections/' || ins || '/e.jpg';
  p_c := org_a || '/inspections/' || ins || '/c.jpg'; p_x := org_a || '/inspections/' || ins || '/x.jpg';
  insert into storage.objects (bucket_id, name, owner_id) values ('evidence', p_s, u_insp::text), ('evidence', p_e, u_insp::text), ('evidence', p_c, u_insp::text), ('evidence', p_x, u_x::text);

  perform set_config('request.jwt.claims', json_build_object('sub', u_x, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  label := 'only the inspector assigned saves it';
  begin perform public.field_save_inspection(org_a, ins, '{}'::jsonb); ok := false;
  exception when insufficient_privilege then ok := true; end;
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  perform set_config('request.jwt.claims', json_build_object('sub', u_insp, 'role', 'authenticated')::text, true);
  label := 'answers are Pass / Fail / N/A; photos must be the inspector''s own; nothing else changes';
  ok := true;
  begin perform public.field_save_inspection(org_a, ins, '{"responses":{"p":{"value":"ok"}}}'::jsonb); ok := false; exception when invalid_parameter_value then null; end;
  begin perform public.field_save_inspection(org_a, ins, jsonb_build_object('start_photo', p_x)); ok := false; exception when invalid_parameter_value then null; end;
  begin perform public.field_save_inspection(org_a, ins, '{"due_on":"2030-01-01"}'::jsonb); ok := false; exception when invalid_parameter_value then null; end;
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  v_code := public.field_save_inspection(org_a, ins, jsonb_build_object('start_photo', p_s, 'responses', jsonb_build_object('p', jsonb_build_object('value', 'pass', 'photo', p_c))));
  select * into rec from public.inspections where id = ins;
  ok := v_code like 'INSP-%' and rec.status = 'in_progress' and rec.start_photo = p_s and rec.responses -> 'p' ->> 'photo' = p_c;
  label := 'saving moves it to In progress with answers and photos';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  label := 'submitting needs every required answer, "what is wrong" on a Fail, and the end photo';
  ok := true;
  begin perform public.field_save_inspection(org_a, ins, jsonb_build_object('end_photo', p_e), true); ok := false;
  exception when invalid_parameter_value then ok := ok and sqlerrm = 'Answer “Safety pin in place” first.'; end;
  begin perform public.field_save_inspection(org_a, ins, jsonb_build_object('end_photo', p_e, 'responses', jsonb_build_object('p', jsonb_build_object('value', 'pass', 'photo', p_c), 's', jsonb_build_object('value', 'fail'))), true); ok := false;
  exception when invalid_parameter_value then ok := ok and sqlerrm = 'Say what is wrong for “Safety pin in place”.'; end;
  begin perform public.field_save_inspection(org_a, ins, jsonb_build_object('responses', jsonb_build_object('p', jsonb_build_object('value', 'pass', 'photo', p_c), 's', jsonb_build_object('value', 'pass'))), true); ok := false;
  exception when invalid_parameter_value then ok := ok and sqlerrm = 'Take the photo at the end of the inspection.'; end;
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  perform public.field_save_inspection(org_a, ins, jsonb_build_object('end_photo', p_e, 'remarks', 'Pin missing',
    'responses', jsonb_build_object('p', jsonb_build_object('value', 'pass', 'photo', p_c), 's', jsonb_build_object('value', 'fail', 'remarks', 'Pin missing'))), true);
  select * into rec from public.inspections where id = ins;
  ok := rec.status = 'completed' and rec.result = 'fail' and rec.corrective_job_id is not null and rec.end_photo = p_e;
  begin perform public.field_save_inspection(org_a, ins, '{}'::jsonb); ok := false; exception when invalid_parameter_value then null; end;
  label := 'submitted: result Fail makes the corrective job; then it can''t change';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  execute 'reset role';
  raise exception E'\n%RESULT: % passed, % failed', report, passed, failed;
end;
$test$;
