-- AssetNXG v2 · purchase orders (06 §B 5.7): only after the spend is
-- approved, copied from the chosen quotation, one per requisition, the
-- quotation locked, issuing (requester and copy recipients told), the
-- vendor's acknowledgement, cancelling, who sees and who may write.
--
-- Leaves NOTHING behind. "RESULT: n passed, 0 failed" = good. (21-11-2026: 15 passed.)

do $test$
declare
  org_a uuid := gen_random_uuid();
  u_req uuid := gen_random_uuid(); u_ex uuid := gen_random_uuid(); u_dir uuid := gen_random_uuid(); u_oth uuid := gen_random_uuid();
  d1 uuid; d2 uuid; v1 uuid; v2 uuid; q1 uuid; i1 uuid; i2 uuid; quo1 uuid; quo2 uuid; po uuid; po2 uuid;
  rec record; n int;
  report text := ''; passed int := 0; failed int := 0; ok boolean; label text;
begin
  insert into auth.users (id, email) values (u_req, 'req@test.invalid'), (u_ex, 'ex@test.invalid'), (u_dir, 'dir@test.invalid'), (u_oth, 'oth@test.invalid');
  insert into public.organizations (id, name, short_name, slug) values (org_a, 'Test Org A', 'TOA', 'zz-test-a');
  insert into public.memberships (organization_id, user_id, roles) values
    (org_a, u_req, '{faculty}'), (org_a, u_ex, '{procurement_executive}'), (org_a, u_dir, '{director}'), (org_a, u_oth, '{faculty}');
  insert into public.departments (organization_id, name) values (org_a, 'Workshop') returning id into d1;
  insert into public.departments (organization_id, name) values (org_a, 'Library') returning id into d2;
  update public.memberships set department_id = d1 where organization_id = org_a and user_id = u_req;
  update public.memberships set department_id = d2 where organization_id = org_a and user_id = u_oth;
  insert into public.organization_modules (organization_id, module, enabled) values (org_a, 'procurement', true);
  update public.procurement_settings
  set po_terms = 'Delivery within the date. Payment 30 days after receipt.', po_delivery_address = 'Stores, Block A', po_copy_user_ids = array[u_dir]
  where organization_id = org_a;
  insert into public.vendors (organization_id, name, email) values (org_a, 'Alpha Tools', 'sales@alpha.invalid') returning id into v1;
  insert into public.vendors (organization_id, name) values (org_a, 'Beta Supplies') returning id into v2;

  -- An approved requisition with two quotations, Alpha's chosen.
  insert into public.requisitions (organization_id, department_id, requester_id, title, status, round, needed_by)
  values (org_a, d1, u_req, 'Drills and bits', 'spend_pending', 1, private.org_today(org_a) + 20) returning id into q1;
  insert into public.requisition_items (organization_id, requisition_id, line_no, description, specs, quantity, unit) values (org_a, q1, 1, 'Drill', '13 mm', 2, 'nos') returning id into i1;
  insert into public.requisition_items (organization_id, requisition_id, line_no, description, quantity, unit) values (org_a, q1, 2, 'Bits', 1, 'set') returning id into i2;
  insert into public.quotations (organization_id, requisition_id, vendor_id, subtotal, tax, total) values (org_a, q1, v1, 2500, 360, 2860) returning id into quo1;
  insert into public.quotation_items (organization_id, quotation_id, requisition_item_id, unit_price, tax_percent, quantity, line_total) values
    (org_a, quo1, i1, 1000, 18, 2, 2000), (org_a, quo1, i2, 500, 0, 1, 500);
  insert into public.quotations (organization_id, requisition_id, vendor_id, subtotal, tax, total) values (org_a, q1, v2, 3000, 0, 3000) returning id into quo2;
  insert into public.quotation_items (organization_id, quotation_id, requisition_item_id, unit_price, tax_percent, quantity, line_total) values
    (org_a, quo2, i1, 1200, 0, 2, 2400), (org_a, quo2, i2, 600, 0, 1, 600);
  update public.requisitions set chosen_quotation_id = quo1 where id = q1;

  perform set_config('request.headers', json_build_object('x-org-id', org_a)::text, true);
  execute 'set local role authenticated';

  perform set_config('request.jwt.claims', json_build_object('sub', u_ex, 'role', 'authenticated')::text, true);
  label := 'no purchase order before the spend is approved (the function, and the table itself)';
  begin perform public.create_purchase_order(org_a, q1); ok := false; exception when invalid_parameter_value then ok := true; end;
  execute 'reset role';
  begin
    insert into public.purchase_orders (organization_id, requisition_id, quotation_id, vendor_id) values (org_a, q1, quo1, v1);
    ok := false;
  exception when invalid_parameter_value then null; end;
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  update public.requisitions set status = 'approved' where id = q1;
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', u_req, 'role', 'authenticated')::text, true);
  label := 'only the Procurement Executive or Manager raises it';
  begin perform public.create_purchase_order(org_a, q1); ok := false; exception when insufficient_privilege then ok := true; end;
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  perform set_config('request.jwt.claims', json_build_object('sub', u_ex, 'role', 'authenticated')::text, true);
  po := public.create_purchase_order(org_a, q1);
  execute 'reset role';
  select * into rec from public.purchase_orders where id = po;
  ok := rec.code = 'PO-' || extract(year from private.org_today(org_a)) || '-0001' and rec.status = 'draft' and rec.vendor_id = v1
    and rec.total = 2860 and rec.tax = 360 and rec.deliver_by = private.org_today(org_a) + 20
    and rec.terms like 'Delivery within the date.%' and rec.delivery_address = 'Stores, Block A'
    and (select count(*) from public.po_items where po_id = po) = 2
    and exists (select 1 from public.po_items where po_id = po and line_no = 1 and description = 'Drill' and specs = '13 mm' and quantity = 2 and unit_price = 1000 and tax_percent = 18 and line_total = 2000);
  label := 'a draft is copied from the chosen quotation, with the standard terms, address and the needed-by date';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  execute 'set local role authenticated';
  label := 'one purchase order per requisition; the quotation is then locked';
  ok := true;
  begin perform public.create_purchase_order(org_a, q1); ok := false; exception when invalid_parameter_value then null; end;
  begin perform public.choose_quotation(org_a, quo2, 'Cheaper now'); ok := false;
  exception when invalid_parameter_value then ok := ok and sqlerrm like 'A purchase order has been raised%'; end;
  begin perform public.save_quotation(org_a, quo1, q1, v1, null, null, null, null, null, true, null,
          jsonb_build_array(jsonb_build_object('requisition_item_id', i1, 'unit_price', '1'), jsonb_build_object('requisition_item_id', i2, 'unit_price', '1'))); ok := false;
  exception when invalid_parameter_value then ok := ok and sqlerrm like 'A purchase order has been raised%'; end;
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  perform public.update_purchase_order(org_a, po, private.org_today(org_a) + 10, 'Main store', 'Net 30', 'Call before delivery');
  label := 'issuing needs who it was sent to';
  begin perform public.issue_purchase_order(org_a, po, ' '); ok := false; exception when invalid_parameter_value then ok := true; end;
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  perform public.issue_purchase_order(org_a, po, 'sales@alpha.invalid');
  execute 'reset role';
  ok := exists (select 1 from public.purchase_orders where id = po and status = 'issued' and sent_to = 'sales@alpha.invalid' and issued_by = u_ex
                and deliver_by = private.org_today(org_a) + 10 and terms = 'Net 30')
    and exists (select 1 from public.requisitions where id = q1 and status = 'ordered')
    and exists (select 1 from public.notifications where user_id = u_req and type = 'po_issued' and ref_table = 'requisitions' and ref_id = q1)
    and exists (select 1 from public.notifications where user_id = u_dir and type = 'po_issued' and ref_table = 'purchase_orders' and ref_id = po);
  label := 'issued: the requisition is ordered; the requester and the copy recipient (Director) are told';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  execute 'set local role authenticated';
  label := 'an issued purchase order can''t be changed';
  begin perform public.update_purchase_order(org_a, po, null, null, null, null); ok := false; exception when invalid_parameter_value then ok := true; end;
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  label := 'the acknowledgement date can''t be in the future';
  begin perform public.record_po_acknowledgement(org_a, po, private.org_today(org_a) + 1, null); ok := false; exception when invalid_parameter_value then ok := true; end;
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  perform public.record_po_acknowledgement(org_a, po, private.org_today(org_a), 'ACK/5512');
  execute 'reset role';
  ok := exists (select 1 from public.purchase_orders where id = po and status = 'acknowledged' and acknowledgement_ref = 'ACK/5512' and acknowledgement_recorded_by = u_ex);
  label := 'the vendor''s acknowledgement is recorded';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  -- Who sees it.
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', u_req, 'role', 'authenticated')::text, true);
  ok := (select count(*) from public.purchase_orders where id = po) = 1 and (select count(*) from public.po_items where po_id = po) = 2;
  perform set_config('request.jwt.claims', json_build_object('sub', u_oth, 'role', 'authenticated')::text, true);
  ok := ok and (select count(*) from public.purchase_orders) = 0 and (select count(*) from public.po_items) = 0;
  label := 'the requester sees it; staff of another department don''t';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  perform set_config('request.jwt.claims', json_build_object('sub', u_ex, 'role', 'authenticated')::text, true);
  label := 'purchase orders can''t be written directly';
  begin update public.purchase_orders set total = 1 where id = po; ok := false; exception when insufficient_privilege then ok := true; end;
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  -- Cancelling.
  label := 'cancelling needs a reason; not once goods are received';
  ok := true;
  begin perform public.cancel_purchase_order(org_a, po, ''); ok := false; exception when invalid_parameter_value then null; end;
  execute 'reset role';
  update public.po_items set received_quantity = 1 where po_id = po and line_no = 1;
  execute 'set local role authenticated';
  begin perform public.cancel_purchase_order(org_a, po, 'Vendor can''t supply'); ok := false;
  exception when invalid_parameter_value then ok := ok and sqlerrm like 'Goods have been received%'; end;
  execute 'reset role';
  update public.po_items set received_quantity = 0 where po_id = po;
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  execute 'set local role authenticated';
  perform public.cancel_purchase_order(org_a, po, 'Vendor can''t supply');
  perform public.choose_quotation(org_a, quo2, 'Alpha can''t supply');
  execute 'reset role';
  update public.requisitions set status = 'approved' where id = q1;  -- as if Accounts approved again
  -- The SoMS number (owner, 21-11-2026): prefix, year, running number, then the version.
  update public.procurement_settings
  set number_prefixes = number_prefixes || '{"purchase_order": "SOMSQP-PRO-01-FL5-PO"}', po_number_ending = 'v1'
  where organization_id = org_a;
  execute 'set local role authenticated';
  po2 := public.create_purchase_order(org_a, q1);
  execute 'reset role';
  ok := exists (select 1 from public.purchase_orders where id = po and status = 'cancelled' and cancelled_reason = 'Vendor can''t supply')
    and exists (select 1 from public.purchase_orders where id = po2 and status = 'draft' and vendor_id = v2 and total = 3000);
  label := 'cancelled: the quotation can be changed and a new purchase order raised';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  ok := (select code from public.purchase_orders where id = po2) = 'SOMSQP-PRO-01-FL5-PO-' || extract(year from private.org_today(org_a)) || '-0002-v1';
  label := 'the SoMS format: SOMSQP-PRO-01-FL5-PO-<year>-0002-v1 (the running number carries on)';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  label := 'an ending with spaces or symbols is refused';
  begin update public.procurement_settings set po_number_ending = 'v 1/' where organization_id = org_a; ok := false; exception when check_violation then ok := true; end;
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  raise exception E'\n%RESULT: % passed, % failed', report, passed, failed;
end;
$test$;
