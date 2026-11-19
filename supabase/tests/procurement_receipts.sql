-- AssetNXG v2 · goods receipt (06 §B 5.8, 5.9): who records it, the
-- quantities, the requester's and the Security Supervisor's checks, the
-- Executive's sign-off (PO quantities, part / fully received, stock for
-- spares, alerts), registering equipment as assets (with the warranty as a
-- contract), files, who sees and who may write.
--
-- Leaves NOTHING behind. "RESULT: n passed, 0 failed" = good. (20-11-2026: 13 passed.)

do $test$
declare
  org_a uuid := gen_random_uuid();
  u_req uuid := gen_random_uuid(); u_ex uuid := gen_random_uuid(); u_sec uuid := gen_random_uuid();
  u_adm uuid := gen_random_uuid(); u_oth uuid := gen_random_uuid();
  d1 uuid; d2 uuid; v1 uuid; cat uuid; sub uuid; room uuid; sp uuid;
  q1 uuid; i1 uuid; i2 uuid; quo uuid; po uuid; pl1 uuid; pl2 uuid;
  g1 uuid; g2 uuid; gl1 uuid; asset1 uuid; f1 uuid; path1 text; path2 text;
  v_status public.po_status; j jsonb; rec record; n int;
  report text := ''; passed int := 0; failed int := 0; ok boolean; label text;
begin
  insert into auth.users (id, email) values (u_req, 'req@test.invalid'), (u_ex, 'ex@test.invalid'), (u_sec, 'sec@test.invalid'), (u_adm, 'adm@test.invalid'), (u_oth, 'oth@test.invalid');
  insert into public.organizations (id, name, short_name, slug) values (org_a, 'Test Org A', 'TOA', 'zz-test-a');
  insert into public.memberships (organization_id, user_id, roles) values
    (org_a, u_req, '{faculty}'), (org_a, u_ex, '{procurement_executive}'), (org_a, u_sec, '{security_supervisor}'),
    (org_a, u_adm, '{admin}'), (org_a, u_oth, '{faculty}');
  insert into public.departments (organization_id, name) values (org_a, 'Workshop') returning id into d1;
  insert into public.departments (organization_id, name) values (org_a, 'Library') returning id into d2;
  update public.memberships set department_id = d1 where organization_id = org_a and user_id = u_req;
  update public.memberships set department_id = d2 where organization_id = org_a and user_id = u_oth;
  insert into public.organization_modules (organization_id, module, enabled) values (org_a, 'procurement', true), (org_a, 'spares', true);
  insert into public.vendors (organization_id, name) values (org_a, 'Alpha Tools') returning id into v1;
  insert into public.categories (organization_id, name) values (org_a, 'Tools') returning id into cat;
  insert into public.sub_categories (organization_id, category_id, name) values (org_a, cat, 'Power tools') returning id into sub;
  with c as (insert into public.campuses (organization_id, name) values (org_a, 'Main') returning id),
       b as (insert into public.buildings (organization_id, campus_id, name) select org_a, id, 'Block A' from c returning id)
  insert into public.rooms (organization_id, building_id, name) select org_a, id, 'Workshop 1' from b returning id into room;
  insert into public.spares (organization_id, name, sub_category_id) values (org_a, 'Drill bits set', sub) returning id into sp;

  -- An issued purchase order: 2 drills (equipment) and 10 bit sets (a spare).
  insert into public.requisitions (organization_id, department_id, requester_id, title, status, round) values (org_a, d1, u_req, 'Drills and bits', 'approved', 1) returning id into q1;
  insert into public.requisition_items (organization_id, requisition_id, line_no, description, quantity, unit) values (org_a, q1, 1, 'Drill', 2, 'nos') returning id into i1;
  insert into public.requisition_items (organization_id, requisition_id, line_no, description, quantity, unit, spare_id) values (org_a, q1, 2, 'Bit set', 10, 'sets', sp) returning id into i2;
  insert into public.quotations (organization_id, requisition_id, vendor_id, subtotal, total) values (org_a, q1, v1, 5000, 5000) returning id into quo;
  update public.requisitions set chosen_quotation_id = quo where id = q1;
  insert into public.purchase_orders (organization_id, requisition_id, quotation_id, vendor_id, total) values (org_a, q1, quo, v1, 5000) returning id into po;
  insert into public.po_items (organization_id, po_id, requisition_item_id, line_no, description, quantity, unit, unit_price, line_total) values
    (org_a, po, i1, 1, 'Drill', 2, 'nos', 2000, 4000) returning id into pl1;
  insert into public.po_items (organization_id, po_id, requisition_item_id, line_no, description, quantity, unit, unit_price, line_total) values
    (org_a, po, i2, 2, 'Bit set', 10, 'sets', 100, 1000) returning id into pl2;
  update public.purchase_orders set status = 'issued', issued_at = now() where id = po;
  update public.requisitions set status = 'ordered' where id = q1;

  perform set_config('request.headers', json_build_object('x-org-id', org_a)::text, true);
  execute 'set local role authenticated';

  perform set_config('request.jwt.claims', json_build_object('sub', u_req, 'role', 'authenticated')::text, true);
  label := 'only the Executive / Manager, Store In-charge or Security Supervisor records receipts';
  begin perform public.save_goods_receipt(org_a, null, po, current_date, 'DC-1', null, '[]'); ok := false; exception when insufficient_privilege then ok := true; end;
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  perform set_config('request.jwt.claims', json_build_object('sub', u_ex, 'role', 'authenticated')::text, true);
  label := 'the checks: delivery note, date, quantities adding up, not more than due, whole spares';
  ok := true;
  begin perform public.save_goods_receipt(org_a, null, po, current_date, ' ', null, jsonb_build_array(jsonb_build_object('po_item_id', pl1, 'received', '1', 'accepted', '1'))); ok := false; exception when invalid_parameter_value then null; end;
  begin perform public.save_goods_receipt(org_a, null, po, private.org_today(org_a) + 1, 'DC-1', null, jsonb_build_array(jsonb_build_object('po_item_id', pl1, 'received', '1', 'accepted', '1'))); ok := false; exception when invalid_parameter_value then null; end;
  begin perform public.save_goods_receipt(org_a, null, po, current_date, 'DC-1', null, jsonb_build_array(jsonb_build_object('po_item_id', pl1, 'received', '2', 'accepted', '1'))); ok := false;
  exception when invalid_parameter_value then ok := ok and sqlerrm like 'Line 1: accepted and rejected must add up%'; end;
  begin perform public.save_goods_receipt(org_a, null, po, current_date, 'DC-1', null, jsonb_build_array(jsonb_build_object('po_item_id', pl2, 'received', '11', 'accepted', '11'))); ok := false;
  exception when invalid_parameter_value then ok := ok and sqlerrm like 'Line 2: more than is still due%'; end;
  begin perform public.save_goods_receipt(org_a, null, po, current_date, 'DC-1', null, jsonb_build_array(jsonb_build_object('po_item_id', pl2, 'received', '1.5', 'accepted', '1.5'))); ok := false;
  exception when invalid_parameter_value then ok := ok and sqlerrm like 'Line 2: a spare is counted in whole units.'; end;
  begin perform public.save_goods_receipt(org_a, null, po, current_date, 'DC-1', null, '[]'); ok := false; exception when invalid_parameter_value then null; end;
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  g1 := public.save_goods_receipt(org_a, null, po, current_date, 'DC-0091', 'Box dented', jsonb_build_array(
    jsonb_build_object('po_item_id', pl1, 'received', '2', 'accepted', '1', 'rejected', '1', 'condition', 'One drill does not start', 'is_equipment', true, 'warranty_until', (current_date + 365)::text),
    jsonb_build_object('po_item_id', pl2, 'received', '4', 'accepted', '4')));
  execute 'reset role';
  select id into gl1 from public.goods_receipt_items where receipt_id = g1 and po_item_id = pl1;
  ok := (select code from public.goods_receipts where id = g1) = 'GRN-' || extract(year from private.org_today(org_a)) || '-0001'
    and (select count(*) from public.goods_receipt_items where receipt_id = g1) = 2
    and exists (select 1 from public.goods_receipt_items where id = gl1 and accepted_qty = 1 and rejected_qty = 1 and is_equipment and warranty_until = current_date + 365);
  label := 'a draft receipt (GRN-<year>-0001) with what arrived, accepted and rejected per line';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  -- ── The checks before the sign-off ──────────────────────────────────────
  execute 'set local role authenticated';
  label := 'sign-off waits for the requester''s and the Security Supervisor''s checks';
  ok := true;
  begin perform public.sign_off_goods_receipt(org_a, g1); ok := false; exception when invalid_parameter_value then ok := sqlerrm like 'The requester hasn''t checked%'; end;
  perform set_config('request.jwt.claims', json_build_object('sub', u_req, 'role', 'authenticated')::text, true);
  perform public.check_goods_receipt(org_a, g1, 'requester', true, null);
  perform set_config('request.jwt.claims', json_build_object('sub', u_ex, 'role', 'authenticated')::text, true);
  begin perform public.sign_off_goods_receipt(org_a, g1); ok := false; exception when invalid_parameter_value then ok := ok and sqlerrm like 'The Building Security Supervisor hasn''t checked%'; end;
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  label := 'only the Security Supervisor checks for security; a problem needs remarks; only the Executive signs off';
  ok := true;
  begin perform public.check_goods_receipt(org_a, g1, 'security', true, null); ok := false; exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claims', json_build_object('sub', u_sec, 'role', 'authenticated')::text, true);
  begin perform public.check_goods_receipt(org_a, g1, 'security', false, ' '); ok := false; exception when invalid_parameter_value then null; end;
  perform public.check_goods_receipt(org_a, g1, 'security', true, 'Seals intact');
  begin perform public.sign_off_goods_receipt(org_a, g1); ok := false; exception when insufficient_privilege then null; end;
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  -- ── Sign-off ────────────────────────────────────────────────────────────
  perform set_config('request.jwt.claims', json_build_object('sub', u_ex, 'role', 'authenticated')::text, true);
  v_status := public.sign_off_goods_receipt(org_a, g1);
  execute 'reset role';
  ok := v_status = 'part_received'
    and exists (select 1 from public.purchase_orders where id = po and status = 'part_received')
    and (select received_quantity from public.po_items where id = pl1) = 2 and (select received_quantity from public.po_items where id = pl2) = 4
    and (select quantity from public.spares where id = sp) = 4
    and exists (select 1 from public.stock_movements where spare_id = sp and reason = 'received' and change = 4 and note like 'GRN-%')
    and exists (select 1 from public.notifications where user_id = u_req and type = 'goods_received' and ref_id = q1 and body like '%the rest is still due')
    and exists (select 1 from public.notifications where user_id = u_adm and type = 'asset_to_register' and ref_table = 'goods_receipt_items' and ref_id = gl1)
    and exists (select 1 from public.goods_receipts where id = g1 and status = 'signed' and signed_off_by = u_ex and requester_ok and security_ok);
  label := 'signed off: PO part received, stock added for the spare, the requester told, Admins told to register the drill';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  execute 'set local role authenticated';
  label := 'a signed receipt can''t be changed';
  begin perform public.save_goods_receipt(org_a, g1, po, current_date, 'DC-0091', null, jsonb_build_array(jsonb_build_object('po_item_id', pl2, 'received', '1', 'accepted', '1'))); ok := false;
  exception when invalid_parameter_value then ok := true; end;
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  g2 := public.save_goods_receipt(org_a, null, po, current_date, 'DC-0102', null, jsonb_build_array(jsonb_build_object('po_item_id', pl2, 'received', '6', 'accepted', '6')));
  perform set_config('request.jwt.claims', json_build_object('sub', u_req, 'role', 'authenticated')::text, true);
  perform public.check_goods_receipt(org_a, g2, 'requester', true, null);
  perform set_config('request.jwt.claims', json_build_object('sub', u_sec, 'role', 'authenticated')::text, true);
  perform public.check_goods_receipt(org_a, g2, 'security', true, null);
  perform set_config('request.jwt.claims', json_build_object('sub', u_ex, 'role', 'authenticated')::text, true);
  v_status := public.sign_off_goods_receipt(org_a, g2);
  execute 'reset role';
  ok := v_status = 'received' and (select quantity from public.spares where id = sp) = 10;
  label := 'the rest arrives on a second receipt: the PO is received in full';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  -- ── Register the drill as an asset ──────────────────────────────────────
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', u_ex, 'role', 'authenticated')::text, true);
  ok := public.receipt_line_for_asset(org_a, gl1) is null;
  perform set_config('request.jwt.claims', json_build_object('sub', u_adm, 'role', 'authenticated')::text, true);
  j := public.receipt_line_for_asset(org_a, gl1);
  ok := ok and j ->> 'description' = 'Drill' and (j ->> 'remaining')::int = 1 and (j ->> 'vendor_id')::uuid = v1 and (j ->> 'unit_price')::numeric = 2000;
  label := 'Admins get the asset form filled from the receipt line (others get nothing)';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  execute 'reset role';
  insert into public.assets (organization_id, name, sub_category_id, room_id) values (org_a, 'Drill', sub, room) returning id into asset1;
  execute 'set local role authenticated';
  perform public.link_receipt_asset(org_a, gl1, asset1);
  label := 'linking it records the asset and the warranty as a contract; the line is then done';
  begin perform public.link_receipt_asset(org_a, gl1, asset1); ok := false; exception when invalid_parameter_value then ok := true; end;
  execute 'reset role';
  ok := ok and exists (select 1 from public.goods_receipt_items where id = gl1 and asset_ids = array[asset1])
    and exists (select 1 from public.contracts where organization_id = org_a and kind = 'warranty' and asset_ids = array[asset1]
                and vendor_id = v1 and ends_on = current_date + 365 and starts_on = current_date);
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  -- ── Files ───────────────────────────────────────────────────────────────
  path1 := org_a || '/goods_receipts/' || g1 || '/' || gen_random_uuid() || '.pdf';
  path2 := org_a || '/goods_receipts/' || g1 || '/' || gen_random_uuid() || '.pdf';
  insert into storage.objects (bucket_id, name, owner_id) values ('procurement', path1, u_ex::text), ('procurement', path2, u_sec::text);
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', u_ex, 'role', 'authenticated')::text, true);
  f1 := public.attach_procurement_file(org_a, 'goods_receipts', g1, 'delivery_note', path1, 'challan.pdf', 12345, 'application/pdf');
  label := 'files: one''s own upload attaches; someone else''s doesn''t; staff outside procurement can''t';
  ok := f1 is not null;
  begin perform public.attach_procurement_file(org_a, 'goods_receipts', g1, 'manual', path2, 'manual.pdf', 1, 'application/pdf'); ok := false; exception when invalid_parameter_value then null; end;
  perform set_config('request.jwt.claims', json_build_object('sub', u_req, 'role', 'authenticated')::text, true);
  begin perform public.attach_procurement_file(org_a, 'goods_receipts', g1, 'manual', path2, 'manual.pdf', 1, 'application/pdf'); ok := false; exception when insufficient_privilege then null; end;
  ok := ok and (select count(*) from public.procurement_files) = 0;
  perform set_config('request.jwt.claims', json_build_object('sub', u_ex, 'role', 'authenticated')::text, true);
  ok := ok and (select count(*) from public.procurement_files where entity_id = g1) = 1;
  perform public.remove_procurement_file(org_a, f1);
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;
  execute 'reset role';
  ok := exists (select 1 from public.procurement_files where id = f1 and removed_at is not null and removed_by = u_ex);
  label := 'a removed file stays on record, marked removed';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  -- ── Who sees ────────────────────────────────────────────────────────────
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', u_req, 'role', 'authenticated')::text, true);
  ok := (select count(*) from public.goods_receipts where po_id = po) = 2 and (select count(*) from public.goods_receipt_items where receipt_id = g1) = 2;
  perform set_config('request.jwt.claims', json_build_object('sub', u_oth, 'role', 'authenticated')::text, true);
  ok := ok and (select count(*) from public.goods_receipts) = 0;
  perform set_config('request.jwt.claims', json_build_object('sub', u_ex, 'role', 'authenticated')::text, true);
  begin update public.goods_receipts set status = 'draft' where id = g1; ok := false; exception when insufficient_privilege then null; end;
  label := 'the requester sees the receipts; another department doesn''t; nobody writes them directly';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;
  execute 'reset role';

  raise exception E'\n%RESULT: % passed, % failed', report, passed, failed;
end;
$test$;
