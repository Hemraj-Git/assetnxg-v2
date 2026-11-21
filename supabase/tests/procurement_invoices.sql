-- AssetNXG v2 · invoices and payments (06 §B 5.10): the three-way match
-- (PO price and tax, accepted quantity less what was billed before, the
-- printed total), the shortcoming note, the Manager accepting a mismatch,
-- forwarding to Accounts, payments (part, in full, not more than due), the
-- PO closing, cancelling, who sees and who may write.
--
-- Leaves NOTHING behind. "RESULT: n passed, 0 failed" = good. (21-11-2026: 11 passed.)

do $test$
declare
  org_a uuid := gen_random_uuid();
  u_req uuid := gen_random_uuid(); u_ex uuid := gen_random_uuid(); u_pm uuid := gen_random_uuid();
  u_acc uuid := gen_random_uuid(); u_oth uuid := gen_random_uuid();
  d1 uuid; v1 uuid; q1 uuid; i1 uuid; i2 uuid; quo uuid; po uuid; pl1 uuid; pl2 uuid; g1 uuid;
  inv1 uuid; inv2 uuid; inv3 uuid; v_status text; arr text[];
  report text := ''; passed int := 0; failed int := 0; ok boolean; label text;
begin
  insert into auth.users (id, email) values (u_req, 'req@test.invalid'), (u_ex, 'ex@test.invalid'), (u_pm, 'pm@test.invalid'), (u_acc, 'acc@test.invalid'), (u_oth, 'oth@test.invalid');
  insert into public.organizations (id, name, short_name, slug) values (org_a, 'Test Org A', 'TOA', 'zz-test-a');
  insert into public.memberships (organization_id, user_id, roles) values
    (org_a, u_req, '{faculty}'), (org_a, u_ex, '{procurement_executive}'), (org_a, u_pm, '{procurement_manager}'),
    (org_a, u_acc, '{accounts}'), (org_a, u_oth, '{faculty}');
  insert into public.departments (organization_id, name) values (org_a, 'Workshop') returning id into d1;
  update public.memberships set department_id = d1 where organization_id = org_a and user_id in (u_req, u_oth);
  insert into public.organization_modules (organization_id, module, enabled) values (org_a, 'procurement', true);
  insert into public.vendors (organization_id, name) values (org_a, 'Alpha Tools') returning id into v1;

  -- A purchase order: 2 drills at 2,000 + 18% tax, 10 bit sets at 100; a
  -- signed receipt accepted the 2 drills and 4 bit sets.
  insert into public.requisitions (organization_id, department_id, requester_id, title, status, round) values (org_a, d1, u_req, 'Drills and bits', 'approved', 1) returning id into q1;
  insert into public.requisition_items (organization_id, requisition_id, line_no, description, quantity) values (org_a, q1, 1, 'Drill', 2) returning id into i1;
  insert into public.requisition_items (organization_id, requisition_id, line_no, description, quantity) values (org_a, q1, 2, 'Bit set', 10) returning id into i2;
  insert into public.quotations (organization_id, requisition_id, vendor_id) values (org_a, q1, v1) returning id into quo;
  update public.requisitions set chosen_quotation_id = quo where id = q1;
  insert into public.purchase_orders (organization_id, requisition_id, quotation_id, vendor_id) values (org_a, q1, quo, v1) returning id into po;
  insert into public.po_items (organization_id, po_id, requisition_item_id, line_no, description, quantity, unit, unit_price, tax_percent, line_total, received_quantity) values
    (org_a, po, i1, 1, 'Drill', 2, 'nos', 2000, 18, 4000, 2) returning id into pl1;
  insert into public.po_items (organization_id, po_id, requisition_item_id, line_no, description, quantity, unit, unit_price, tax_percent, line_total, received_quantity) values
    (org_a, po, i2, 2, 'Bit set', 10, 'sets', 100, 0, 1000, 4) returning id into pl2;
  update public.purchase_orders set status = 'part_received', issued_at = now() where id = po;
  insert into public.goods_receipts (organization_id, po_id, status, received_on) values (org_a, po, 'signed', current_date - 1) returning id into g1;
  insert into public.goods_receipt_items (organization_id, receipt_id, po_item_id, received_qty, accepted_qty) values (org_a, g1, pl1, 2, 2), (org_a, g1, pl2, 4, 4);

  perform set_config('request.headers', json_build_object('x-org-id', org_a)::text, true);
  execute 'set local role authenticated';

  perform set_config('request.jwt.claims', json_build_object('sub', u_req, 'role', 'authenticated')::text, true);
  label := 'only the Procurement Executive or Manager records invoices';
  begin perform public.save_invoice(org_a, null, po, 'A-1', current_date, 0, '[]'); ok := false; exception when insufficient_privilege then ok := true; end;
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  perform set_config('request.jwt.claims', json_build_object('sub', u_ex, 'role', 'authenticated')::text, true);
  v_status := public.save_invoice(org_a, null, po, 'AT/INV/101', current_date - 1, 5120, jsonb_build_array(
    jsonb_build_object('po_item_id', pl1, 'quantity', '2', 'unit_price', '2000', 'tax_percent', '18'),
    jsonb_build_object('po_item_id', pl2, 'quantity', '4', 'unit_price', '100', 'tax_percent', '0')));
  execute 'reset role';
  select id into inv1 from public.invoices where vendor_invoice_no = 'AT/INV/101';
  ok := v_status = 'verified'
    and exists (select 1 from public.invoices where id = inv1 and code = 'PI-' || extract(year from private.org_today(org_a)) || '-0001'
                and subtotal = 4400 and tax = 720 and total = 5120 and mismatches = '{}');
  label := 'an invoice matching the PO and what was accepted is verified (PI-<year>-0001, 4,400 + 720 = 5,120)';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  execute 'set local role authenticated';
  label := 'the same vendor invoice number can''t be recorded twice';
  begin perform public.save_invoice(org_a, null, po, ' at/inv/101 ', current_date, 1, jsonb_build_array(jsonb_build_object('po_item_id', pl2, 'quantity', '1'))); ok := false;
  exception when invalid_parameter_value then ok := true; end;
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  v_status := public.save_invoice(org_a, null, po, 'AT/INV/102', current_date, 999, jsonb_build_array(
    jsonb_build_object('po_item_id', pl2, 'quantity', '2', 'unit_price', '110', 'tax_percent', '5')));
  execute 'reset role';
  select id, mismatches into inv2, arr from public.invoices where vendor_invoice_no = 'AT/INV/102';
  ok := v_status = 'mismatch' and cardinality(arr) = 4
    and arr[1] = 'Line 2 (Bit set): billed 2, but 4 accepted and 4 already billed'
    and arr[2] = 'Line 2 (Bit set): price 110.00 each, the purchase order says 100.00'
    and arr[3] = 'Line 2 (Bit set): tax 5.00%, the purchase order says 0.00%'
    and arr[4] like 'The invoice total 999.00 doesn''t match its lines (231.00 with tax)';
  label := 'a mismatch lists each problem: more than accepted (less what was billed), price, tax, the total';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  execute 'set local role authenticated';
  label := 'a mismatched invoice can''t go to Accounts; only the Manager accepts it (with a reason)';
  ok := true;
  begin perform public.forward_invoice(org_a, inv2); ok := false; exception when invalid_parameter_value then null; end;
  perform public.record_invoice_shortcoming(org_a, inv2, 'Asked Alpha for a corrected invoice at the PO price');
  begin perform public.accept_invoice_mismatch(org_a, inv2, 'ok'); ok := false; exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claims', json_build_object('sub', u_pm, 'role', 'authenticated')::text, true);
  begin perform public.accept_invoice_mismatch(org_a, inv2, ' '); ok := false; exception when invalid_parameter_value then null; end;
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  -- The vendor sends a corrected one: price and tax right; still more than accepted.
  perform set_config('request.jwt.claims', json_build_object('sub', u_ex, 'role', 'authenticated')::text, true);
  v_status := public.save_invoice(org_a, inv2, po, 'AT/INV/102', current_date, 200, jsonb_build_array(
    jsonb_build_object('po_item_id', pl2, 'quantity', '2', 'unit_price', '100', 'tax_percent', '0')));
  perform set_config('request.jwt.claims', json_build_object('sub', u_pm, 'role', 'authenticated')::text, true);
  perform public.accept_invoice_mismatch(org_a, inv2, 'The other 2 sets arrived today; the receipt follows');
  execute 'reset role';
  ok := v_status = 'mismatch'
    and exists (select 1 from public.invoices where id = inv2 and cardinality(mismatches) = 1 and status = 'verified'
                and accepted_by = u_pm and shortcoming_note like 'Asked Alpha%' and shortcoming_sent_on is not null);
  label := 'correcting it matches again (one problem left); the Manager accepts it with a reason';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  -- ── To Accounts, payments ───────────────────────────────────────────────
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', u_ex, 'role', 'authenticated')::text, true);
  perform public.forward_invoice(org_a, inv1);
  label := 'forwarded: Accounts are told; only Accounts record payments, not more than is due';
  ok := exists (select 1 from public.invoices where id = inv1 and status = 'forwarded' and forwarded_by = u_ex);
  begin perform public.record_payment(org_a, inv1, current_date, 'neft', 'UTR1', 100); ok := false; exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claims', json_build_object('sub', u_acc, 'role', 'authenticated')::text, true);
  begin perform public.record_payment(org_a, inv1, current_date, 'neft', 'UTR1', 6000); ok := false; exception when invalid_parameter_value then null; end;
  begin perform public.record_payment(org_a, inv1, current_date, 'barter', null, 10); ok := false; exception when invalid_parameter_value then null; end;
  begin perform public.record_payment(org_a, inv2, current_date, 'neft', null, 10); ok := false; exception when invalid_parameter_value then null; end;
  execute 'reset role';
  ok := ok and exists (select 1 from public.notifications where user_id = u_acc and type = 'invoice_forwarded' and ref_id = inv1);
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', u_acc, 'role', 'authenticated')::text, true);
  v_status := public.record_payment(org_a, inv1, current_date, 'neft', 'UTR0001', 3000);
  ok := v_status = 'forwarded';
  v_status := public.record_payment(org_a, inv1, current_date, 'cheque', '004512', 2120);
  execute 'reset role';
  ok := ok and v_status = 'paid'
    and (select sum(amount) from public.payments where invoice_id = inv1) = 5120
    and exists (select 1 from public.notifications where user_id = u_ex and type = 'invoice_paid' and ref_id = inv1)
    and exists (select 1 from public.purchase_orders where id = po and status = 'part_received');
  label := 'part payment, then the rest: paid, the Executive told; the PO isn''t closed while goods are still due';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  -- Everything arrives; the last invoice is paid: the PO closes.
  update public.po_items set received_quantity = quantity where po_id = po;
  update public.purchase_orders set status = 'received' where id = po;
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', u_ex, 'role', 'authenticated')::text, true);
  perform public.forward_invoice(org_a, inv2);
  perform set_config('request.jwt.claims', json_build_object('sub', u_acc, 'role', 'authenticated')::text, true);
  perform public.record_payment(org_a, inv2, current_date, 'upi', null, 200);
  execute 'reset role';
  ok := exists (select 1 from public.purchase_orders where id = po and status = 'closed');
  label := 'all received and every invoice paid: the purchase order is closed';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  -- ── Cancelling; who sees ────────────────────────────────────────────────
  update public.purchase_orders set status = 'received' where id = po;
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', u_ex, 'role', 'authenticated')::text, true);
  label := 'a paid invoice can''t be cancelled; another one can, with a reason';
  begin perform public.cancel_invoice(org_a, inv1, 'Duplicate'); ok := false; exception when invalid_parameter_value then ok := true; end;
  v_status := public.save_invoice(org_a, null, po, 'AT/INV/103', current_date, 0, jsonb_build_array(jsonb_build_object('po_item_id', pl1, 'quantity', '0'), jsonb_build_object('po_item_id', pl2, 'quantity', '1')));
  select id into inv3 from public.invoices where vendor_invoice_no = 'AT/INV/103';
  perform public.cancel_invoice(org_a, inv3, 'Sent by mistake');
  ok := ok and exists (select 1 from public.invoices where id = inv3 and status = 'cancelled');
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  perform set_config('request.jwt.claims', json_build_object('sub', u_acc, 'role', 'authenticated')::text, true);
  ok := (select count(*) from public.invoices where po_id = po) = 3 and (select count(*) from public.payments) = 3;
  perform set_config('request.jwt.claims', json_build_object('sub', u_req, 'role', 'authenticated')::text, true);
  ok := ok and (select count(*) from public.invoices) = 0 and (select count(*) from public.payments) = 0;
  begin update public.invoices set status = 'paid' where id = inv3; ok := false; exception when insufficient_privilege then null; end;
  label := 'Accounts see invoices and payments; staff outside procurement don''t; nobody writes them directly';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;
  execute 'reset role';

  raise exception E'\n%RESULT: % passed, % failed', report, passed, failed;
end;
$test$;
