-- AssetNXG v2 · procurement by type (owner, 28-11-2026), part 3: services.
-- PO to the vendor → the Executive asks the requester to check the work →
-- "not satisfactory" (needs a reason) → asked again → "done" with a rating →
-- marked received: completed, the PO waits to be paid, nothing stocked.
--
-- Leaves NOTHING behind. "RESULT: n passed, 0 failed" = good.

do $test$
declare
  org_a uuid := gen_random_uuid();
  u_req uuid := gen_random_uuid(); u_hod uuid := gen_random_uuid(); u_ex uuid := gen_random_uuid(); u_pm uuid := gen_random_uuid(); u_other uuid := gen_random_uuid();
  d_ws uuid; v1 uuid; camp uuid; bld uuid; room uuid; r1 uuid; i1 uuid; q1 uuid; po uuid; c1 uuid; c2 uuid; v_status text; v text;
  report text := ''; passed int := 0; failed int := 0; ok boolean; label text;
begin
  insert into auth.users (id, email) values (u_req, 'req@test.invalid'), (u_hod, 'hod@test.invalid'), (u_ex, 'ex@test.invalid'), (u_pm, 'pm@test.invalid'), (u_other, 'o@test.invalid');
  insert into public.organizations (id, name, short_name, slug) values (org_a, 'Test Org A', 'TOA', 'zz-test-a');
  insert into public.memberships (organization_id, user_id, roles) values
    (org_a, u_req, '{faculty}'), (org_a, u_hod, '{faculty}'), (org_a, u_ex, '{procurement_executive}'), (org_a, u_pm, '{procurement_manager}'), (org_a, u_other, '{faculty}');
  insert into public.departments (organization_id, name, head_user_id) values (org_a, 'Workshop', u_hod) returning id into d_ws;
  update public.memberships set department_id = d_ws where organization_id = org_a and user_id in (u_req, u_hod, u_other);
  insert into public.organization_modules (organization_id, module, enabled) values (org_a, 'procurement', true), (org_a, 'spares', true);
  insert into public.vendors (organization_id, name) values (org_a, 'Bright Painters') returning id into v1;
  insert into public.campuses (organization_id, name) values (org_a, 'Main') returning id into camp;
  insert into public.buildings (organization_id, campus_id, name) values (org_a, camp, 'Block A') returning id into bld;
  insert into public.rooms (organization_id, building_id, name) values (org_a, bld, 'Seminar hall') returning id into room;
  update public.procurement_settings set min_quotes = 1 where organization_id = org_a;
  update public.approval_steps set active = false where organization_id = org_a and stage in ('spend', 'po');
  perform set_config('request.headers', json_build_object('x-org-id', org_a)::text, true);
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', u_req, 'role', 'authenticated')::text, true);
  r1 := public.save_requisition(org_a, null, 'service', 'Paint the seminar hall', null, null, jsonb_build_array(
    jsonb_build_object('description', 'Repaint walls', 'quantity', '400', 'unit', 'sq ft', 'room_id', room, 'est_unit_cost', '20')));
  select id into i1 from public.requisition_items where requisition_id = r1;
  perform public.submit_requisition(org_a, r1);
  perform set_config('request.jwt.claims', json_build_object('sub', u_hod, 'role', 'authenticated')::text, true);
  perform public.decide_approval(org_a, (select x.id from public.approvals x where x.entity_id = r1 and x.status = 'pending'), 'approve', null);
  perform set_config('request.jwt.claims', json_build_object('sub', u_ex, 'role', 'authenticated')::text, true);
  q1 := public.save_quotation(org_a, null, r1, v1, null, null, null, 5, null, true, null,
    jsonb_build_array(jsonb_build_object('requisition_item_id', i1, 'unit_price', '18', 'tax_percent', '18')));
  perform public.send_quotations_to_hod(org_a, r1);
  perform set_config('request.jwt.claims', json_build_object('sub', u_hod, 'role', 'authenticated')::text, true);
  perform public.choose_quotation(org_a, q1, 'Only one');
  perform set_config('request.jwt.claims', json_build_object('sub', u_pm, 'role', 'authenticated')::text, true);
  po := public.create_purchase_order(org_a, r1);
  perform public.submit_purchase_order(org_a, po);
  perform set_config('request.jwt.claims', json_build_object('sub', u_ex, 'role', 'authenticated')::text, true);
  perform public.issue_purchase_order(org_a, po, 'work@bright.invalid');

  label := 'not marked received before the requester confirms';
  begin perform public.mark_service_received(org_a, po); ok := false; exception when invalid_parameter_value then ok := true; end;
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  c1 := public.ask_service_check(org_a, po);
  label := 'one check waits at a time (and the requester is asked)';
  begin perform public.ask_service_check(org_a, po); ok := false; exception when invalid_parameter_value then ok := true; end;
  execute 'reset role';
  ok := ok and exists (select 1 from public.notifications where user_id = u_req and type = 'procurement_task' and title like 'Please check the work:%' and body like '%Seminar hall%');
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;
  execute 'set local role authenticated';

  perform set_config('request.jwt.claims', json_build_object('sub', u_other, 'role', 'authenticated')::text, true);
  label := 'only the requester answers; others don''t see it';
  ok := not exists (select 1 from public.service_checks where id = c1);
  begin perform public.answer_service_check(org_a, c1, 'done', null, 5); ok := false; exception when insufficient_privilege or invalid_parameter_value then null; end;
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  perform set_config('request.jwt.claims', json_build_object('sub', u_req, 'role', 'authenticated')::text, true);
  label := 'not satisfactory needs a reason';
  begin perform public.answer_service_check(org_a, c1, 'not_satisfactory', '  ', null); ok := false; exception when invalid_parameter_value then ok := true; end;
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  ok := private.can_add_service_photo(org_a || '/purchase_orders/' || po || '/x.jpg');
  v := public.answer_service_check(org_a, c1, 'not_satisfactory', 'Patchy on the east wall', null);
  execute 'reset role';
  ok := ok and v = 'not_satisfactory'
    and exists (select 1 from public.notifications where user_id = u_ex and title like 'Not satisfactory:%')
    and exists (select 1 from public.requisition_events where requisition_id = r1 and kind = 'service_not_satisfactory' and summary like '%east wall%');
  label := 'the requester may add photos while checking; not satisfactory goes back to the Executive';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;
  execute 'set local role authenticated';
  ok := not private.can_add_service_photo(org_a || '/purchase_orders/' || po || '/y.jpg');
  label := 'no photos once answered';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  perform set_config('request.jwt.claims', json_build_object('sub', u_ex, 'role', 'authenticated')::text, true);
  label := 'still not received after "not satisfactory"';
  begin perform public.mark_service_received(org_a, po); ok := false; exception when invalid_parameter_value then ok := true; end;
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;
  c2 := public.ask_service_check(org_a, po);
  perform set_config('request.jwt.claims', json_build_object('sub', u_req, 'role', 'authenticated')::text, true);
  v := public.answer_service_check(org_a, c2, 'done', 'Looks good now', 4);
  perform set_config('request.jwt.claims', json_build_object('sub', u_ex, 'role', 'authenticated')::text, true);
  perform public.confirm_po_document(org_a, d.id, true, null) from (select x.id from public.po_document_checks x where x.po_id = po) d;
  v_status := public.mark_service_received(org_a, po);
  execute 'reset role';
  ok := v_status = 'completed'
    and (select status from public.purchase_orders where id = po) = 'received'
    and (select rating from public.service_checks where id = c2) = 4
    and not exists (select 1 from public.stock_movements where organization_id = org_a)
    and not exists (select 1 from public.goods_receipts where po_id = po)
    and exists (select 1 from public.notifications where user_id = u_req and title like 'Completed:%')
    and (select count(*) from public.requisition_events where requisition_id = r1 and kind in ('service_check_asked','service_not_satisfactory','service_done','service_received')) = 5;
  label := 'asked again, done (4 of 5), marked received: completed, the PO waits to be paid, no stock';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  raise exception E'\n%RESULT: % passed, % failed', report, passed, failed;
end;
$test$;
