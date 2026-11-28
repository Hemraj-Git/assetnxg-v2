-- AssetNXG v2 · procurement by type (owner, 28-11-2026), part 5: PO terms
-- (templates, defaults per goods / service, the PM's changes on a draft).
--
-- Leaves NOTHING behind. "RESULT: n passed, 0 failed" = good.

do $test$
declare
  org_a uuid := gen_random_uuid();
  u_req uuid := gen_random_uuid(); u_hod uuid := gen_random_uuid(); u_ex uuid := gen_random_uuid(); u_pm uuid := gen_random_uuid();
  d_ws uuid; v1 uuid; r1 uuid; r2 uuid; i1 uuid; i2 uuid; q1 uuid; q2 uuid; po1 uuid; po2 uuid;
  report text := ''; passed int := 0; failed int := 0; ok boolean; label text;
begin
  insert into auth.users (id, email) values (u_req, 'req@test.invalid'), (u_hod, 'hod@test.invalid'), (u_ex, 'ex@test.invalid'), (u_pm, 'pm@test.invalid');
  insert into public.organizations (id, name, short_name, slug) values (org_a, 'Test Org A', 'TOA', 'zz-test-a');
  insert into public.memberships (organization_id, user_id, roles) values
    (org_a, u_req, '{faculty}'), (org_a, u_hod, '{faculty}'), (org_a, u_ex, '{procurement_executive}'), (org_a, u_pm, '{procurement_manager}');
  insert into public.departments (organization_id, name, head_user_id) values (org_a, 'Workshop', u_hod) returning id into d_ws;
  update public.memberships set department_id = d_ws where organization_id = org_a and user_id in (u_req, u_hod);
  insert into public.organization_modules (organization_id, module, enabled) values (org_a, 'procurement', true);
  insert into public.vendors (organization_id, name, gstin, bank_details) values (org_a, 'Alpha', '21ABCDE1234F1Z5', 'SBI, A/c 123, IFSC SBIN0001') returning id into v1;
  update public.procurement_settings set min_quotes = 1, gst_no = '21AAAAA0000A1Z5' where organization_id = org_a;
  update public.approval_steps set active = false where organization_id = org_a and stage in ('spend', 'po');
  perform set_config('request.headers', json_build_object('x-org-id', org_a)::text, true);
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', u_req, 'role', 'authenticated')::text, true);
  r1 := public.save_requisition(org_a, null, 'goods', 'Toner', null, null, '[{"description":"Toner","quantity":"5","item_type":"consumable","est_unit_cost":"2000"}]'::jsonb);
  r2 := public.save_requisition(org_a, null, 'service', 'Deep cleaning', null, null, '[{"description":"Deep clean","quantity":"1","est_unit_cost":"9000"}]'::jsonb);
  select id into i1 from public.requisition_items where requisition_id = r1;
  select id into i2 from public.requisition_items where requisition_id = r2;
  perform public.submit_requisition(org_a, r1);
  perform public.submit_requisition(org_a, r2);
  perform set_config('request.jwt.claims', json_build_object('sub', u_hod, 'role', 'authenticated')::text, true);
  perform public.decide_approval(org_a, (select x.id from public.approvals x where x.entity_id = r1 and x.status = 'pending'), 'approve', null);
  perform public.decide_approval(org_a, (select x.id from public.approvals x where x.entity_id = r2 and x.status = 'pending'), 'approve', null);
  perform set_config('request.jwt.claims', json_build_object('sub', u_ex, 'role', 'authenticated')::text, true);
  q1 := public.save_quotation(org_a, null, r1, v1, null, null, null, 5, null, true, null, jsonb_build_array(jsonb_build_object('requisition_item_id', i1, 'unit_price', '1900', 'tax_percent', '18')));
  q2 := public.save_quotation(org_a, null, r2, v1, null, null, null, 5, null, true, null, jsonb_build_array(jsonb_build_object('requisition_item_id', i2, 'unit_price', '8500', 'tax_percent', '18')));
  perform public.send_quotations_to_hod(org_a, r1);
  perform public.send_quotations_to_hod(org_a, r2);
  perform set_config('request.jwt.claims', json_build_object('sub', u_hod, 'role', 'authenticated')::text, true);
  perform public.choose_quotation(org_a, q1, 'Only one');
  perform public.choose_quotation(org_a, q2, 'Only one');
  perform set_config('request.jwt.claims', json_build_object('sub', u_pm, 'role', 'authenticated')::text, true);
  po1 := public.create_purchase_order(org_a, r1);
  po2 := public.create_purchase_order(org_a, r2);
  execute 'reset role';
  ok := (select count(*) from public.po_term_templates where organization_id = org_a) = 5
    and (select payment_terms from public.purchase_orders where id = po1) like '100% within 30 days%'
    and (select delivery_terms from public.purchase_orders where id = po1) like 'Door delivery%'
    and (select delivery_method from public.purchase_orders where id = po1) = 'vendor_delivers'
    and (select checklist from public.purchase_orders where id = po1) = '[{"label": "Delivery note", "heading": "invoice"}]'::jsonb
    and (select delivery_terms from public.purchase_orders where id = po2) like 'The work is done on our premises%'
    and (select delivery_method from public.purchase_orders where id = po2) = 'on_site'
    and (select checklist from public.purchase_orders where id = po2) = '[{"label": "Work completion report", "heading": "invoice"}]'::jsonb;
  label := 'a new client gets the templates; goods and service POs start from the right defaults';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', u_ex, 'role', 'authenticated')::text, true);
  label := 'only the Procurement Manager changes the terms';
  begin perform public.update_po_terms(org_a, po1, 'x', 'y', 'upi', 'courier', '[]'::jsonb); ok := false; exception when insufficient_privilege then ok := true; end;
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  perform set_config('request.jwt.claims', json_build_object('sub', u_pm, 'role', 'authenticated')::text, true);
  perform public.update_po_terms(org_a, po1, 'Courier to Stores', '50% advance', 'neft_rtgs', 'courier',
    '[{"heading":"delivery","label":"Warranty card"},{"heading":"invoice","label":"Delivery note"}]'::jsonb);
  label := 'a bad payment mode is refused';
  begin perform public.update_po_terms(org_a, po1, null, null, 'barter', null, '[]'::jsonb); ok := false; exception when invalid_parameter_value then ok := true; end;
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;
  execute 'reset role';
  ok := (select payment_mode from public.purchase_orders where id = po1) = 'neft_rtgs'
    and jsonb_array_length((select checklist from public.purchase_orders where id = po1)) = 2;
  label := 'the PM sets this PO''s delivery and payment terms, mode, method and checklist';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', u_pm, 'role', 'authenticated')::text, true);
  insert into public.po_term_templates (organization_id, section, name, body) values (org_a, 'payment', 'Cheque on delivery', 'Cheque on delivery.');
  perform set_config('request.jwt.claims', json_build_object('sub', u_ex, 'role', 'authenticated')::text, true);
  label := 'the Executive can''t change the templates';
  begin insert into public.po_term_templates (organization_id, section, name, body) values (org_a, 'payment', 'Spy', 'x'); ok := false; exception when insufficient_privilege then ok := true; end;
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;
  execute 'reset role';
  label := 'a GSTIN must be 15 letters and digits';
  begin update public.vendors set gstin = '123' where id = v1; ok := false; exception when check_violation then ok := true; end;
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;
  raise exception E'\n%RESULT: % passed, % failed', report, passed, failed;
end;
$test$;
