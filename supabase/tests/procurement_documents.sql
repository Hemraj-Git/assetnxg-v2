-- AssetNXG v2 · procurement (owner, 01-12-2026): everything on the PO is
-- received, or waived by the Manager, before the requisition completes.
--
-- Leaves NOTHING behind. "RESULT: n passed, 0 failed" = good.

do $test$
declare
  org_a uuid := gen_random_uuid(); org_b uuid := gen_random_uuid();
  u_req uuid := gen_random_uuid(); u_hod uuid := gen_random_uuid(); u_ex uuid := gen_random_uuid(); u_pm uuid := gen_random_uuid();
  u_far uuid := gen_random_uuid(); u_other uuid := gen_random_uuid();
  d_ws uuid; d_lib uuid; v1 uuid; cat uuid; sub uuid; r1 uuid; i1 uuid; q1 uuid; po uuid; po_i uuid; g1 uuid; gi uuid;
  r2 uuid; i2 uuid; q2 uuid; po2 uuid; c1 uuid; d_card uuid; d_manual uuid; d_note uuid; d_report uuid; v text;
  report text := ''; passed int := 0; failed int := 0; ok boolean; label text;
begin
  insert into auth.users (id, email) values (u_req, 'req@test.invalid'), (u_hod, 'hod@test.invalid'), (u_ex, 'ex@test.invalid'), (u_pm, 'pm@test.invalid'),
    (u_far, 'far@test.invalid'), (u_other, 'other@test.invalid');
  insert into public.organizations (id, name, short_name, slug) values (org_a, 'Test Org A', 'TOA', 'zz-test-a'), (org_b, 'Test Org B', 'TOB', 'zz-test-b');
  insert into public.memberships (organization_id, user_id, roles) values
    (org_a, u_req, '{faculty}'), (org_a, u_hod, '{faculty}'), (org_a, u_ex, '{procurement_executive}'), (org_a, u_pm, '{procurement_manager}'),
    (org_a, u_far, '{faculty}'), (org_b, u_other, '{procurement_manager}');
  insert into public.departments (organization_id, name, head_user_id) values (org_a, 'Workshop', u_hod) returning id into d_ws;
  insert into public.departments (organization_id, name) values (org_a, 'Library') returning id into d_lib;
  update public.memberships set department_id = d_ws where organization_id = org_a and user_id in (u_req, u_hod);
  update public.memberships set department_id = d_lib where organization_id = org_a and user_id = u_far;
  insert into public.organization_modules (organization_id, module, enabled) values (org_a, 'procurement', true), (org_a, 'spares', true), (org_b, 'procurement', true);
  insert into public.vendors (organization_id, name) values (org_a, 'Alpha Tools') returning id into v1;
  insert into public.categories (organization_id, name) values (org_a, 'Tools') returning id into cat;
  insert into public.sub_categories (organization_id, category_id, name) values (org_a, cat, 'Power tools') returning id into sub;
  update public.procurement_settings set min_quotes = 1 where organization_id = org_a;
  update public.approval_steps set active = false where organization_id = org_a and stage in ('spend', 'po');

  perform set_config('request.headers', json_build_object('x-org-id', org_a)::text, true);
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', u_req, 'role', 'authenticated')::text, true);
  r1 := public.save_requisition(org_a, null, 'goods', 'Drill', null, null, '[{"description":"Drill","quantity":"1","item_type":"consumable","est_unit_cost":"1000"}]'::jsonb);
  r2 := public.save_requisition(org_a, null, 'service', 'Deep cleaning', null, null, '[{"description":"Deep clean","quantity":"1","est_unit_cost":"9000"}]'::jsonb);
  select id into i1 from public.requisition_items where requisition_id = r1;
  select id into i2 from public.requisition_items where requisition_id = r2;
  perform public.submit_requisition(org_a, r1);
  perform public.submit_requisition(org_a, r2);
  perform set_config('request.jwt.claims', json_build_object('sub', u_hod, 'role', 'authenticated')::text, true);
  perform public.decide_approval(org_a, (select x.id from public.approvals x where x.entity_id = r1 and x.status = 'pending'), 'approve', null);
  perform public.decide_approval(org_a, (select x.id from public.approvals x where x.entity_id = r2 and x.status = 'pending'), 'approve', null);
  perform set_config('request.jwt.claims', json_build_object('sub', u_ex, 'role', 'authenticated')::text, true);
  q1 := public.save_quotation(org_a, null, r1, v1, null, null, null, 5, null, true, null, jsonb_build_array(jsonb_build_object('requisition_item_id', i1, 'unit_price', '1000', 'tax_percent', '0')));
  q2 := public.save_quotation(org_a, null, r2, v1, null, null, null, 5, null, true, null, jsonb_build_array(jsonb_build_object('requisition_item_id', i2, 'unit_price', '9000', 'tax_percent', '0')));
  perform public.send_quotations_to_hod(org_a, r1);
  perform public.send_quotations_to_hod(org_a, r2);
  perform set_config('request.jwt.claims', json_build_object('sub', u_hod, 'role', 'authenticated')::text, true);
  perform public.choose_quotation(org_a, q1, 'Only one');
  perform public.choose_quotation(org_a, q2, 'Only one');
  perform set_config('request.jwt.claims', json_build_object('sub', u_pm, 'role', 'authenticated')::text, true);
  po := public.create_purchase_order(org_a, r1);
  po2 := public.create_purchase_order(org_a, r2);
  select id into po_i from public.po_items where po_id = po;
  perform public.update_po_terms(org_a, po, null, null, null, 'courier',
    '[{"heading":"delivery","label":"Warranty card"},{"heading":"delivery","label":"User manual"},{"heading":"invoice","label":"Delivery note"}]'::jsonb);
  perform public.submit_purchase_order(org_a, po);
  perform public.submit_purchase_order(org_a, po2);
  ok := not exists (select 1 from public.po_document_checks);
  perform set_config('request.jwt.claims', json_build_object('sub', u_ex, 'role', 'authenticated')::text, true);
  perform public.issue_purchase_order(org_a, po, 'a@alpha.invalid');
  perform public.issue_purchase_order(org_a, po2, 'a@alpha.invalid');
  select id into d_card from public.po_document_checks where po_id = po and position = 1;
  select id into d_manual from public.po_document_checks where po_id = po and position = 2;
  select id into d_note from public.po_document_checks where po_id = po and position = 3;
  select id into d_report from public.po_document_checks where po_id = po2;
  ok := ok and (select string_agg(x.label || ':' || x.status, ', ' order by x.position) from public.po_document_checks x where x.po_id = po)
      = 'Warranty card:pending, User manual:pending, Delivery note:pending'
    and (select x.label from public.po_document_checks x where x.po_id = po2) = 'Work completion report';
  label := 'sent to the vendor: each ticked item becomes one to check, not before';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  -- ── Who ───────────────────────────────────────────────────────────────────
  ok := true;
  begin perform public.waive_po_document(org_a, d_card, 'Vendor lost it'); ok := false; exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claims', json_build_object('sub', u_req, 'role', 'authenticated')::text, true);
  begin perform public.confirm_po_document(org_a, d_card, true, null); ok := false; exception when insufficient_privilege then null; end;
  ok := ok and (select count(*) from public.po_document_checks where po_id = po) = 3;
  begin update public.po_document_checks set status = 'received' where id = d_card; ok := false; exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claims', json_build_object('sub', u_far, 'role', 'authenticated')::text, true);
  ok := ok and not exists (select 1 from public.po_document_checks);
  perform set_config('request.headers', json_build_object('x-org-id', org_b)::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', u_other, 'role', 'authenticated')::text, true);
  ok := ok and not exists (select 1 from public.po_document_checks);
  begin perform public.waive_po_document(org_a, d_card, 'x'); ok := false; exception when insufficient_privilege or invalid_parameter_value then null; end;
  begin perform public.waive_po_document(org_b, d_card, 'x'); ok := false; exception when insufficient_privilege or invalid_parameter_value then null; end;
  perform set_config('request.headers', json_build_object('x-org-id', org_a)::text, true);
  label := 'the Executive can''t waive; the requester only reads; other departments and clients see nothing';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  -- ── Goods: everything issued, but a document is missing ───────────────────
  perform set_config('request.jwt.claims', json_build_object('sub', u_ex, 'role', 'authenticated')::text, true);
  g1 := public.save_goods_receipt(org_a, null, po, private.org_today(org_a), 'DC-1', null,
    jsonb_build_array(jsonb_build_object('po_item_id', po_i, 'received', '1', 'accepted', '1', 'rejected', '0')));
  perform public.sign_off_goods_receipt(org_a, g1);
  select id into gi from public.goods_receipt_items where receipt_id = g1;
  perform public.add_receipt_to_inventory(org_a, g1, jsonb_build_array(jsonb_build_object('receipt_item_id', gi, 'new_item', jsonb_build_object('name', 'Drill', 'sub_category_id', sub))));
  v := public.confirm_po_document(org_a, d_note, true, 'With the goods');
  v := public.issue_to_requester(org_a, r1, jsonb_build_array(jsonb_build_object('requisition_item_id', i1, 'quantity', '1')), null);
  ok := v = 'ordered' and (select status from public.requisitions where id = r1) = 'ordered';
  label := 'everything given to the requester, but the warranty card and manual are missing: not completed';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  v := public.confirm_po_document(org_a, d_manual, true, null);
  ok := v = 'ordered';
  begin perform public.confirm_po_document(org_a, d_manual, true, null); ok := false; exception when invalid_parameter_value then null; end;
  v := public.confirm_po_document(org_a, d_manual, false, null);
  ok := ok and (select status from public.po_document_checks where id = d_manual) = 'pending' and (select decided_by from public.po_document_checks where id = d_manual) is null;
  v := public.confirm_po_document(org_a, d_manual, true, null);
  label := 'a wrong confirmation is put back, and confirmed again';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  perform set_config('request.jwt.claims', json_build_object('sub', u_pm, 'role', 'authenticated')::text, true);
  ok := true;
  begin perform public.waive_po_document(org_a, d_card, '  '); ok := false; exception when invalid_parameter_value then null; end;
  begin perform public.waive_po_document(org_a, d_manual, 'Already here'); ok := false; exception when invalid_parameter_value then null; end;
  v := public.waive_po_document(org_a, d_card, 'The vendor registers the warranty online');
  ok := ok and v = 'completed'
    and (select status from public.po_document_checks where id = d_card) = 'waived'
    and (select decided_by from public.po_document_checks where id = d_card) = u_pm
    and (select status from public.purchase_orders where id = po) = 'received'
    and (select count(*) from public.requisition_events where requisition_id = r1 and kind in ('document_received', 'document_waived', 'document_undone')) = 5
    and exists (select 1 from public.requisition_events where requisition_id = r1 and kind = 'completed');
  label := 'the Manager waives the last one with a reason: the requisition completes; the PO waits for payment';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  label := 'nothing changes once it is completed';
  ok := true;
  begin perform public.confirm_po_document(org_a, d_note, false, null); ok := false; exception when invalid_parameter_value then null; end;
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  -- ── A service ─────────────────────────────────────────────────────────────
  perform set_config('request.jwt.claims', json_build_object('sub', u_ex, 'role', 'authenticated')::text, true);
  c1 := public.ask_service_check(org_a, po2);
  perform set_config('request.jwt.claims', json_build_object('sub', u_req, 'role', 'authenticated')::text, true);
  perform public.answer_service_check(org_a, c1, 'done', null, 5);
  perform set_config('request.jwt.claims', json_build_object('sub', u_ex, 'role', 'authenticated')::text, true);
  ok := true;
  begin perform public.mark_service_received(org_a, po2); ok := false; exception when invalid_parameter_value then ok := ok and sqlerrm like '%Work completion report%'; end;
  v := public.confirm_po_document(org_a, d_report, true, null);
  ok := ok and v = 'ordered';
  v := public.mark_service_received(org_a, po2);
  ok := ok and v = 'completed' and (select status from public.purchase_orders where id = po2) = 'received';
  label := 'a service isn''t marked received while its completion report is missing';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  -- A waived one can only be put back by the Manager.
  execute 'reset role';
  ok := not has_function_privilege('anon', 'public.confirm_po_document(uuid, uuid, boolean, text)', 'execute')
    and not has_function_privilege('anon', 'public.waive_po_document(uuid, uuid, text)', 'execute')
    and not has_function_privilege('authenticated', 'private.make_document_checks(uuid)', 'execute');
  update public.requisitions set status = 'ordered', closed_at = null where id = r1;
  execute 'set local role authenticated';
  begin perform public.confirm_po_document(org_a, d_card, false, null); ok := false; exception when insufficient_privilege then null; end;
  label := 'a waiver is undone only by the Manager; signed-out people can''t call any of it';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  raise exception E'\n%RESULT: % passed, % failed', report, passed, failed;
end;
$test$;
