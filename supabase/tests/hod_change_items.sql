-- AssetNXG v2 · the HOD changes items before approving the need (owner,
-- 10-12-2026): amend_need_and_approve. Quantity, description and
-- specification change; a reason is needed; the history keeps old → new;
-- the estimate is worked out again; the requester is told; the need is
-- approved in the same call. Nobody else, and no other step, can.
--
-- Leaves NOTHING behind. "RESULT: n passed, 0 failed" = good.

do $test$
declare
  org_a uuid := gen_random_uuid();
  u_req uuid := gen_random_uuid();  -- faculty in the Workshop
  u_hod uuid := gen_random_uuid();  -- head of the Workshop
  u_ex uuid := gen_random_uuid();   -- Procurement Executive
  d_ws uuid; r1 uuid; i1 uuid; i2 uuid; a uuid; v_status text;
  report text := ''; passed int := 0; failed int := 0; ok boolean; label text;
begin
  insert into auth.users (id, email) values (u_req, 'req@test.invalid'), (u_hod, 'hod@test.invalid'), (u_ex, 'ex@test.invalid');
  insert into public.organizations (id, name, short_name, slug) values (org_a, 'Test Org A', 'TOA', 'zz-test-a');
  insert into public.memberships (organization_id, user_id, roles) values
    (org_a, u_req, '{faculty}'), (org_a, u_hod, '{faculty}'), (org_a, u_ex, '{procurement_executive}');
  insert into public.departments (organization_id, name, head_user_id) values (org_a, 'Workshop', u_hod) returning id into d_ws;
  update public.memberships set department_id = d_ws where organization_id = org_a and user_id in (u_req, u_hod);
  insert into public.organization_modules (organization_id, module, enabled) values (org_a, 'procurement', true);

  insert into public.requisitions (organization_id, department_id, requester_id, title, estimated_total)
  values (org_a, d_ws, u_req, 'Meters and goggles', 36000) returning id into r1;
  insert into public.requisition_items (organization_id, requisition_id, line_no, description, specs, quantity, est_unit_cost, item_type)
  values (org_a, r1, 1, 'Digital multimeter', 'True RMS', 6, 4500, 'asset') returning id into i1;
  insert into public.requisition_items (organization_id, requisition_id, line_no, description, quantity, est_unit_cost, item_type)
  values (org_a, r1, 2, 'Safety goggles', 40, 225, 'consumable') returning id into i2;

  perform set_config('request.headers', json_build_object('x-org-id', org_a)::text, true);
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', u_req, 'role', 'authenticated')::text, true);
  perform public.submit_requisition(org_a, r1);
  select id into a from public.approvals where entity_id = r1 and stage = 'need' and status = 'pending';

  -- ── Not the requester, not someone else, not without a reason ──
  label := 'the requester can''t change and approve their own request';
  begin
    perform public.amend_need_and_approve(org_a, a, jsonb_build_array(jsonb_build_object('id', i1, 'quantity', '4')), 'Fewer');
    ok := false;
  exception when insufficient_privilege then ok := true; end;
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  perform set_config('request.jwt.claims', json_build_object('sub', u_ex, 'role', 'authenticated')::text, true);
  label := 'someone who isn''t the HOD can''t';
  begin
    perform public.amend_need_and_approve(org_a, a, jsonb_build_array(jsonb_build_object('id', i1, 'quantity', '4')), 'Fewer');
    ok := false;
  exception when insufficient_privilege then ok := true; end;
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  perform set_config('request.jwt.claims', json_build_object('sub', u_hod, 'role', 'authenticated')::text, true);
  label := 'a reason is needed';
  begin
    perform public.amend_need_and_approve(org_a, a, jsonb_build_array(jsonb_build_object('id', i1, 'quantity', '4')), '  ');
    ok := false;
  exception when invalid_parameter_value then ok := true; end;
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  label := 'an asset stays a whole number';
  begin
    perform public.amend_need_and_approve(org_a, a, jsonb_build_array(jsonb_build_object('id', i1, 'quantity', '4.5')), 'Fewer');
    ok := false;
  exception when invalid_parameter_value then ok := true; end;
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  label := 'nothing changed: approve it as it is instead';
  begin
    perform public.amend_need_and_approve(org_a, a, jsonb_build_array(jsonb_build_object('id', i1, 'quantity', '6', 'description', 'Digital multimeter')), 'Same');
    ok := false;
  exception when invalid_parameter_value then ok := true; end;
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  execute 'reset role';
  ok := (select status from public.approvals where id = a) = 'pending'
    and (select quantity from public.requisition_items where id = i1) = 6
    and not exists (select 1 from public.requisition_events where requisition_id = r1 and kind = 'amended');
  label := 'a refused change leaves the request as it was';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', u_hod, 'role', 'authenticated')::text, true);

  -- ── The HOD changes and approves ──
  v_status := public.amend_need_and_approve(org_a, a, jsonb_build_array(
    jsonb_build_object('id', i1, 'quantity', '4', 'specs', 'True RMS, CAT III 600 V'),
    jsonb_build_object('id', i2, 'quantity', '30', 'description', 'Safety goggles, anti-fog')), 'Enough with the 2 we have');
  execute 'reset role';
  ok := v_status = 'need_approved'
    and (select status from public.approvals where id = a) = 'approved'
    and (select remarks from public.approvals where id = a) = 'Enough with the 2 we have';
  label := 'it approves the need in the same call, with the reason as the remarks';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  ok := (select quantity from public.requisition_items where id = i1) = 4
    and (select specs from public.requisition_items where id = i1) = 'True RMS, CAT III 600 V'
    and (select quantity from public.requisition_items where id = i2) = 30
    and (select description from public.requisition_items where id = i2) = 'Safety goggles, anti-fog'
    and (select estimated_total from public.requisitions where id = r1) = 4 * 4500 + 30 * 225;
  label := 'the items and the estimate change';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  ok := (select count(*) from public.requisition_events where requisition_id = r1 and kind = 'amended') = 3
    and exists (select 1 from public.requisition_events where requisition_id = r1 and kind = 'amended' and summary like '%quantity 6 → 4%' and summary like '%specification “True RMS” → “True RMS, CAT III 600 V”%')
    and exists (select 1 from public.requisition_events where requisition_id = r1 and kind = 'amended' and summary like '%“Safety goggles” → “Safety goggles, anti-fog”%')
    and exists (select 1 from public.requisition_events where requisition_id = r1 and kind = 'amended' and summary like 'Why the items were changed: “Enough with the 2 we have”%');
  label := 'the history keeps each old → new value and the reason';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  ok := exists (select 1 from public.notifications where user_id = u_req and type = 'procurement_update' and title like 'Changed by your HOD:%');
  label := 'the requester is told';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', u_hod, 'role', 'authenticated')::text, true);
  label := 'once decided, the step can''t be changed again';
  begin
    perform public.amend_need_and_approve(org_a, a, jsonb_build_array(jsonb_build_object('id', i1, 'quantity', '2')), 'Even fewer');
    ok := false;
  exception when invalid_parameter_value then ok := true; end;
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;
  execute 'reset role';

  raise exception E'\n%RESULT: % passed, % failed', report, passed, failed;
end;
$test$;
