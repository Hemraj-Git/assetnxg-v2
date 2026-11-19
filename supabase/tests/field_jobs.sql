-- AssetNXG v2 · field app jobs: field_save_job, photos, vendor from the
-- phone, outside-repair photos. Rolls back. "RESULT: n passed, 0 failed".

do $test$
declare
  org_a     uuid := gen_random_uuid();
  org_b     uuid := gen_random_uuid();
  u_admin   uuid := gen_random_uuid();
  u_tech    uuid := gen_random_uuid();
  u_tech2   uuid := gen_random_uuid();
  u_other   uuid := gen_random_uuid();
  room_a    uuid;
  sub_a     uuid;
  a1        uuid;
  vend      uuid;
  tpl       uuid;
  pm        uuid;
  cr        uuid;
  hk        uuid;
  v_new     uuid;
  p_start   text;
  p_done    text;
  p_step    text;
  p_theirs  text;
  p_hk      text;
  v_code    text;
  rec       record;
  n         int;
  today     date;
  report    text := '';
  passed    int := 0;
  failed    int := 0;
  ok        boolean;
  label     text;
begin
  insert into auth.users (id, email) values
    (u_admin, 'admin@test.invalid'), (u_tech, 'tech@test.invalid'), (u_tech2, 'tech2@test.invalid'), (u_other, 'other@test.invalid');
  insert into public.organizations (id, name, short_name, slug) values (org_a, 'Test Org A', 'TOA', 'zz-test-a'), (org_b, 'Test Org B', 'TOB', 'zz-test-b');
  insert into public.organization_modules (organization_id, module, enabled) values
    (org_a, 'maintenance', true), (org_a, 'housekeeping', true), (org_a, 'outside_repairs', true);
  insert into public.memberships (organization_id, user_id, roles) values
    (org_a, u_admin, '{admin}'), (org_a, u_tech, '{technician}'), (org_a, u_tech2, '{technician}'), (org_b, u_other, '{technician}');
  today := private.org_today(org_a);
  with c as (insert into public.campuses (organization_id, name) values (org_a, 'Main') returning id),
       b as (insert into public.buildings (organization_id, campus_id, name) select org_a, id, 'Block A' from c returning id)
  insert into public.rooms (organization_id, building_id, name) select org_a, id, 'Lab 204' from b returning id into room_a;
  with c as (insert into public.categories (organization_id, name) values (org_a, 'HVAC') returning id)
  insert into public.sub_categories (organization_id, category_id, name) select org_a, id, 'Split AC' from c returning id into sub_a;
  insert into public.assets (organization_id, name, sub_category_id, room_id) values (org_a, 'AC 1', sub_a, room_a) returning id into a1;
  insert into public.vendors (organization_id, name) values (org_a, 'Cool Air Workshop') returning id into vend;
  insert into public.checklist_templates (organization_id, kind, title, repeats, items) values
    (org_a, 'pm', 'AC monthly', 'monthly',
     '[{"key":"filter","text":"Clean the filter","response":"checkbox","mandatory":true,"photo_required":false},
       {"key":"temp","text":"Outlet temperature","response":"numeric","unit":"°C","mandatory":false,"photo_required":false}]')
  returning id into tpl;

  perform set_config('request.jwt.claims', json_build_object('sub', u_admin, 'role', 'authenticated')::text, true);
  perform set_config('request.headers', json_build_object('x-org-id', org_a)::text, true);
  execute 'set local role authenticated';
  insert into public.work_orders (organization_id, kind, title, asset_id, template_id, due_on, assigned_to)
  values (org_a, 'preventive', 'AC monthly', a1, tpl, today, u_tech) returning id into pm;
  insert into public.work_orders (organization_id, kind, title, asset_id, due_on, assigned_to)
  values (org_a, 'corrective', 'Compressor noise', a1, today, u_tech) returning id into cr;
  insert into public.work_orders (organization_id, kind, title, room_id, due_on, assigned_to)
  values (org_a, 'housekeeping', 'Clean Lab 204', room_a, today, u_tech) returning id into hk;
  execute 'reset role';

  -- Uploaded photos: four by the technician, one by someone else.
  p_start := org_a || '/work_orders/' || pm || '/start.jpg';
  p_done := org_a || '/work_orders/' || pm || '/done.jpg';
  p_step := org_a || '/work_orders/' || pm || '/step.jpg';
  p_hk := org_a || '/work_orders/' || hk || '/after.jpg';
  p_theirs := org_a || '/work_orders/' || pm || '/theirs.jpg';
  insert into storage.objects (bucket_id, name, owner_id) values
    ('evidence', p_start, u_tech::text), ('evidence', p_done, u_tech::text), ('evidence', p_step, u_tech::text),
    ('evidence', p_hk, u_tech::text), ('evidence', p_theirs, u_tech2::text);

  -- ── Who may save ──────────────────────────────────────────────────────
  perform set_config('request.jwt.claims', json_build_object('sub', u_tech2, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  label := 'only the person assigned saves the job';
  begin perform public.field_save_job(org_a, pm, '{}'::jsonb); ok := false;
  exception when insufficient_privilege then ok := sqlerrm = 'This job isn''t assigned to you any more.'; end;
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  perform set_config('request.jwt.claims', json_build_object('sub', u_tech, 'role', 'authenticated')::text, true);
  label := 'the phone changes only what it records';
  begin perform public.field_save_job(org_a, pm, '{"title":"Renamed"}'::jsonb); ok := false;
  exception when invalid_parameter_value then ok := sqlerrm = 'The phone can''t change title.'; end;
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  label := 'answers must fit each step; a photo must be the person''s own upload';
  ok := true;
  begin perform public.field_save_job(org_a, pm, '{"checklist_responses":{"temp":{"value":"warm"}}}'::jsonb); ok := false;
  exception when invalid_parameter_value then ok := ok and sqlerrm = 'Enter a number for “Outlet temperature”.'; end;
  begin perform public.field_save_job(org_a, pm, '{"checklist_responses":{"filter":{"value":"yes"}}}'::jsonb); ok := false;
  exception when invalid_parameter_value then null; end;
  begin perform public.field_save_job(org_a, pm, jsonb_build_object('start_photo', p_theirs)); ok := false;
  exception when invalid_parameter_value then ok := ok and sqlerrm = 'A photo didn''t finish uploading. Take it again.'; end;
  begin perform public.field_save_job(org_a, pm, jsonb_build_object('start_photo', org_a || '/work_orders/' || pm || '/missing.jpg')); ok := false;
  exception when invalid_parameter_value then null; end;
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  v_code := public.field_save_job(org_a, pm, jsonb_build_object(
    'start_photo', p_start,
    'checklist_responses', jsonb_build_object('temp', jsonb_build_object('value', '12.5', 'remarks', ' Cold air ', 'photo', p_step)),
    'parts_used', jsonb_build_array(jsonb_build_object('name', ' Filter ', 'qty', 1))));
  select * into rec from public.work_orders where id = pm;
  ok := v_code like 'WO-PM-%' and rec.status = 'in_progress' and rec.started_at is not null and rec.start_photo = p_start
        and rec.checklist_responses -> 'temp' ->> 'remarks' = 'Cold air' and rec.checklist_responses -> 'temp' ->> 'photo' = p_step
        and rec.parts_used = '[{"name":"Filter","qty":1}]'::jsonb;
  label := 'saving moves it to In progress with the answers, photo and parts';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  label := 'closing a preventive job needs the required step and the completion photo';
  ok := true;
  begin perform public.field_save_job(org_a, pm, jsonb_build_object('completion_photo', p_done), true); ok := false;
  exception when invalid_parameter_value then ok := ok and sqlerrm = 'Finish the required step “Clean the filter” first.'; end;
  begin perform public.field_save_job(org_a, pm, '{"checklist_responses":{"filter":{"value":true}}}'::jsonb, true); ok := false;
  exception when invalid_parameter_value then ok := ok and sqlerrm = 'Add the completion photo first.'; end;
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  perform public.field_save_job(org_a, pm, jsonb_build_object('completion_photo', p_done,
    'checklist_responses', jsonb_build_object('filter', jsonb_build_object('value', true), 'temp', jsonb_build_object('value', '12.5', 'photo', p_step))), true);
  ok := (select status from public.work_orders where id = pm) = 'completed';
  begin perform public.field_save_job(org_a, pm, '{}'::jsonb); ok := false;
  exception when invalid_parameter_value then ok := ok and sqlerrm = 'This job is already completed; it can''t be changed.'; end;
  label := 'complete & close; a closed job can''t be changed';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  -- ── Breakdown handed to a vendor ──────────────────────────────────────
  label := 'a vendor job needs the vendor; closing it needs their job no. and the fix';
  ok := true;
  begin perform public.field_save_job(org_a, cr, '{"done_by":"vendor"}'::jsonb); ok := false;
  exception when invalid_parameter_value then ok := ok and sqlerrm = 'Choose the vendor.'; end;
  perform public.field_save_job(org_a, cr, jsonb_build_object('done_by', 'vendor', 'vendor_id', vend, 'vendor_tech_name', 'Suresh'));
  begin perform public.field_save_job(org_a, cr, '{"solution":"Compressor replaced"}'::jsonb, true); ok := false;
  exception when invalid_parameter_value then ok := ok and sqlerrm = 'Enter the vendor''s ticket or job number.'; end;
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  execute 'reset role';
  ok := exists (select 1 from public.notifications where user_id = u_admin and type = 'vendor_handover' and ref_id = cr and body like 'Cool Air Workshop%');
  execute 'set local role authenticated';
  label := 'handing to a vendor tells the Admins';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  perform public.field_save_job(org_a, cr, '{"vendor_ticket_no":"CA-771","solution":"Compressor replaced","vendor_cost":"3200"}'::jsonb, true);
  select * into rec from public.work_orders where id = cr;
  ok := rec.status = 'completed' and rec.vendor_ticket_no = 'CA-771' and rec.vendor_cost = 3200 and rec.vendor_tech_name = 'Suresh';
  label := 'a vendor job closes without the on-site photos';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  -- ── Cleaning ──────────────────────────────────────────────────────────
  label := 'cleaning: no vendor, and closing needs the after-cleaning photo';
  ok := true;
  begin perform public.field_save_job(org_a, hk, '{"done_by":"vendor"}'::jsonb); ok := false;
  exception when invalid_parameter_value then null; end;
  begin perform public.field_save_job(org_a, hk, '{"checklist_responses":{"mopping":{"value":true}}}'::jsonb, true); ok := false;
  exception when invalid_parameter_value then ok := ok and sqlerrm = 'Take the after-cleaning photo.'; end;
  perform public.field_save_job(org_a, hk, jsonb_build_object('completion_photo', p_hk), true);
  select * into rec from public.work_orders where id = hk;
  ok := ok and rec.status = 'completed' and rec.solution is not null;
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  -- ── Vendor from the phone ─────────────────────────────────────────────
  v_new := public.field_add_vendor(org_a, ' CoolFix ', '98765 43210', 'Anil');
  ok := exists (select 1 from public.vendors where id = v_new and name = 'CoolFix' and code like 'VND-%');
  begin perform public.field_add_vendor(org_a, 'coolfix', '9876543210'); ok := false;
  exception when unique_violation then null; end;
  begin perform public.field_add_vendor(org_a, 'No Phone', '12'); ok := false;
  exception when invalid_parameter_value then null; end;
  perform set_config('request.jwt.claims', json_build_object('sub', u_admin, 'role', 'authenticated')::text, true);
  begin perform public.field_add_vendor(org_a, 'Desk Vendor', '9876543210'); ok := false;
  exception when insufficient_privilege then null; end;
  label := 'a technician adds a repair vendor (name and phone; no duplicates)';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  -- ── Outside repair photos from the phone ──────────────────────────────
  perform set_config('request.jwt.claims', json_build_object('sub', u_admin, 'role', 'authenticated')::text, true);
  insert into public.work_orders (organization_id, kind, title, asset_id, due_on, assigned_to)
  values (org_a, 'corrective', 'Motor', a1, today, u_tech) returning id into cr;
  execute 'reset role';
  insert into storage.objects (bucket_id, name, owner_id) values ('evidence', org_a || '/work_orders/' || cr || '/gp.jpg', u_tech::text);
  perform set_config('request.jwt.claims', json_build_object('sub', u_tech, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  label := 'the job''s technician sends it out with their own dispatch photo only';
  ok := true;
  begin
    insert into public.outside_repairs (organization_id, work_order_id, scope, vendor_id, sent_on, expected_back_on, dispatch_photo)
    values (org_a, cr, 'complete_asset', vend, today, today + 3, p_theirs);
    ok := false;
  exception when invalid_parameter_value then null; end;
  insert into public.outside_repairs (organization_id, work_order_id, scope, vendor_id, sent_on, expected_back_on, dispatch_photo)
  values (org_a, cr, 'complete_asset', vend, today, today + 3, org_a || '/work_orders/' || cr || '/gp.jpg');
  ok := ok and exists (select 1 from public.outside_repairs where work_order_id = cr and dispatch_photo like '%/gp.jpg');
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  -- ── Reading photos ────────────────────────────────────────────────────
  perform set_config('request.jwt.claims', json_build_object('sub', u_tech2, 'role', 'authenticated')::text, true);
  select count(*) into n from storage.objects where bucket_id = 'evidence' and name like org_a || '/%';
  ok := n = 6;
  perform set_config('request.jwt.claims', json_build_object('sub', u_other, 'role', 'authenticated')::text, true);
  perform set_config('request.headers', json_build_object('x-org-id', org_b)::text, true);
  select count(*) into n from storage.objects where bucket_id = 'evidence' and name like org_a || '/%';
  ok := ok and n = 0;
  label := 'staff of the client see its photos; another client sees none';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  execute 'reset role';
  raise exception E'\n%RESULT: % passed, % failed', report, passed, failed;
end;
$test$;
