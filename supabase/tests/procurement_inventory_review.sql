-- AssetNXG v2 · procurement, second round (owner, 27-11-2026):
-- a requisition with several items into the inventory, one at a time, with
-- the sub-category's extra fields; replacements for rejected goods;
-- an asset waits for the requester to register it once issued (owner,
-- 28-11-2026); the HOD reads the vendors' quotation files; the new notifications, reminders and history steps.
--
-- Leaves NOTHING behind. "RESULT: n passed, 0 failed" = good.

do $test$
declare
  org_a uuid := gen_random_uuid();
  u_req uuid := gen_random_uuid();  -- faculty in the Workshop
  u_hod uuid := gen_random_uuid();  -- head of the Workshop
  u_ex uuid := gen_random_uuid();   -- Procurement Executive
  u_pm uuid := gen_random_uuid();   -- Procurement Manager
  u_far uuid := gen_random_uuid();  -- faculty in another department
  d_ws uuid; d_lib uuid; v1 uuid; cat uuid; sub uuid; sub_old uuid; sp_old uuid; camp uuid; bld uuid; room uuid;
  r1 uuid; r2 uuid; i_proj uuid; i_toner uuid; i_cable uuid; q1 uuid; po uuid; g1 uuid; g2 uuid;
  pi_proj uuid; pi_toner uuid; pi_cable uuid; gi_proj uuid; gi_toner uuid; gi_cable uuid; gi_cable2 uuid;
  sp_proj uuid; a uuid; v_status text; n int; f_id uuid;
  report text := ''; passed int := 0; failed int := 0; ok boolean; label text;
  fields jsonb := '[{"key":"lumens","label":"Brightness","type":"number","unit":"lm","required":true},
                    {"key":"made_on","label":"Made on","type":"date","unit":null,"required":false}]';
begin
  insert into auth.users (id, email) values
    (u_req, 'req@test.invalid'), (u_hod, 'hod@test.invalid'), (u_ex, 'ex@test.invalid'), (u_pm, 'pm@test.invalid'),
    (u_far, 'far@test.invalid');
  insert into public.organizations (id, name, short_name, slug) values (org_a, 'Test Org A', 'TOA', 'zz-test-a');
  insert into public.memberships (organization_id, user_id, roles) values
    (org_a, u_req, '{faculty}'), (org_a, u_hod, '{faculty}'), (org_a, u_ex, '{procurement_executive}'),
    (org_a, u_pm, '{procurement_manager}'), (org_a, u_far, '{faculty}');
  insert into public.departments (organization_id, name, head_user_id) values (org_a, 'Workshop', u_hod) returning id into d_ws;
  update public.memberships set department_id = d_ws where organization_id = org_a and user_id in (u_req, u_hod);
  insert into public.departments (organization_id, name) values (org_a, 'Library') returning id into d_lib;
  update public.memberships set department_id = d_lib where organization_id = org_a and user_id = u_far;
  insert into public.organization_modules (organization_id, module, enabled)
  values (org_a, 'procurement', true), (org_a, 'spares', true), (org_a, 'warranty_amc', true);
  insert into public.vendors (organization_id, name) values (org_a, 'Alpha Electronics') returning id into v1;
  insert into public.campuses (organization_id, name) values (org_a, 'Main') returning id into camp;
  insert into public.buildings (organization_id, campus_id, name) values (org_a, camp, 'Block A') returning id into bld;
  insert into public.rooms (organization_id, building_id, name) values (org_a, bld, 'Seminar hall') returning id into room;
  -- An existing inventory item the toner can go into.
  insert into public.categories (organization_id, name) values (org_a, 'Consumables') returning id into cat;
  insert into public.sub_categories (organization_id, category_id, name) values (org_a, cat, 'Printer supplies') returning id into sub_old;
  insert into public.spares (organization_id, name, sub_category_id, quantity) values (org_a, 'Toner 88A', sub_old, 12) returning id into sp_old;
  -- Keep the flow short: one quotation, no spend or PO approvals.
  update public.procurement_settings set min_quotes = 1 where organization_id = org_a;
  update public.approval_steps set active = false where organization_id = org_a and stage in ('spend', 'po');

  insert into public.requisitions (organization_id, department_id, requester_id, title, estimated_total)
  values (org_a, d_ws, u_req, 'Seminar hall kit', 150000) returning id into r1;
  insert into public.requisition_items (organization_id, requisition_id, line_no, description, quantity, est_unit_cost, item_type) values
    (org_a, r1, 1, 'Projector', 2, 60000, 'asset'), (org_a, r1, 2, 'Toner', 5, 2000, 'consumable'), (org_a, r1, 3, 'HDMI cable', 2, 500, 'consumable');
  select id into i_proj from public.requisition_items where requisition_id = r1 and line_no = 1;
  select id into i_toner from public.requisition_items where requisition_id = r1 and line_no = 2;
  select id into i_cable from public.requisition_items where requisition_id = r1 and line_no = 3;

  perform set_config('request.headers', json_build_object('x-org-id', org_a)::text, true);
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', u_req, 'role', 'authenticated')::text, true);
  perform public.submit_requisition(org_a, r1);
  perform set_config('request.jwt.claims', json_build_object('sub', u_hod, 'role', 'authenticated')::text, true);
  perform public.decide_approval(org_a, (select x.id from public.approvals x where x.entity_id = r1 and x.status = 'pending'), 'approve', null);
  execute 'reset role';
  ok := exists (select 1 from public.notifications where user_id = u_ex and type = 'procurement_task' and title like 'To buy:%');
  label := 'the Executive''s "To buy" is a task (counts as assigned to them)';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;
  execute 'set local role authenticated';

  perform set_config('request.jwt.claims', json_build_object('sub', u_ex, 'role', 'authenticated')::text, true);
  q1 := public.save_quotation(org_a, null, r1, v1, null, null, null, 7, null, true, null, jsonb_build_array(
    jsonb_build_object('requisition_item_id', i_proj, 'unit_price', '55000', 'tax_percent', '0'),
    jsonb_build_object('requisition_item_id', i_toner, 'unit_price', '1800', 'tax_percent', '0'),
    jsonb_build_object('requisition_item_id', i_cable, 'unit_price', '450', 'tax_percent', '0')));
  execute 'reset role';
  insert into public.procurement_files (organization_id, entity_table, entity_id, kind, path, file_name, size_bytes, content_type)
  values (org_a, 'quotations', q1, 'quotation', org_a || '/quotations/' || q1 || '/alpha.pdf', 'alpha.pdf', 1000, 'application/pdf')
  returning id into f_id;
  -- Saved earlier: a later price change is a change (not the first save).
  update public.quotations set created_at = created_at - interval '1 day' where id = q1;
  execute 'set local role authenticated';
  perform public.save_quotation(org_a, q1, r1, v1, null, null, null, 7, null, true, null, jsonb_build_array(
    jsonb_build_object('requisition_item_id', i_proj, 'unit_price', '54000', 'tax_percent', '0'),
    jsonb_build_object('requisition_item_id', i_toner, 'unit_price', '1800', 'tax_percent', '0'),
    jsonb_build_object('requisition_item_id', i_cable, 'unit_price', '450', 'tax_percent', '0')));
  perform public.send_quotations_to_hod(org_a, r1);

  -- The HOD and the requester read the vendor's file; another department doesn't.
  perform set_config('request.jwt.claims', json_build_object('sub', u_hod, 'role', 'authenticated')::text, true);
  ok := exists (select 1 from public.procurement_files where id = f_id);
  perform set_config('request.jwt.claims', json_build_object('sub', u_req, 'role', 'authenticated')::text, true);
  ok := ok and exists (select 1 from public.procurement_files where id = f_id);
  perform set_config('request.jwt.claims', json_build_object('sub', u_far, 'role', 'authenticated')::text, true);
  ok := ok and not exists (select 1 from public.procurement_files where id = f_id);
  label := 'the HOD (and the requester) read the vendors'' quotation files; another department doesn''t';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  perform set_config('request.jwt.claims', json_build_object('sub', u_hod, 'role', 'authenticated')::text, true);
  perform public.choose_quotation(org_a, q1, 'Only quote that meets the specification');
  execute 'reset role';
  ok := exists (select 1 from public.notifications where user_id = u_req and type = 'procurement_update' and title like 'Vendor selected:%')
    and exists (select 1 from public.requisition_events where requisition_id = r1 and kind = 'quotation_changed' and summary like '%₹119900.00 → ₹117900.00%')
    and exists (select 1 from public.requisition_events where requisition_id = r1 and kind = 'file_added' and summary like 'Quotation file added%alpha.pdf');
  label := 'the requester is told the vendor was selected; a price change and a file are in the history';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;
  execute 'set local role authenticated';

  perform set_config('request.jwt.claims', json_build_object('sub', u_pm, 'role', 'authenticated')::text, true);
  po := public.create_purchase_order(org_a, r1);
  perform public.update_purchase_order(org_a, po, null, 'Stores, Block A', null, null);
  perform public.submit_purchase_order(org_a, po);
  perform set_config('request.jwt.claims', json_build_object('sub', u_ex, 'role', 'authenticated')::text, true);
  perform public.issue_purchase_order(org_a, po, 'sales@alpha.invalid');
  execute 'reset role';
  -- Made yesterday, due three days ago: overdue (and a change in the history).
  update public.purchase_orders set created_at = created_at - interval '1 day' where id = po;
  update public.purchase_orders set deliver_by = private.org_today(org_a) - 3 where id = po;
  ok := (select status from public.purchase_orders where id = po) = 'issued'
    and exists (select 1 from public.requisition_events where requisition_id = r1 and kind = 'po_changed');
  n := private.remind_overdue_deliveries();
  n := (select count(*) from public.notifications where type = 'procurement_task' and title like 'Delivery overdue:%' and ref_id = po);
  perform private.remind_overdue_deliveries();
  ok := ok and n = 2
    and (select count(*) from public.notifications where type = 'procurement_task' and title like 'Delivery overdue:%' and ref_id = po) = 2;
  label := 'overdue delivery: the Executive and the Manager are reminded, once a day';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;
  execute 'set local role authenticated';

  -- ── Receiving: a rejected cable stays due ─────────────────────────────────
  select id into pi_proj from public.po_items where po_id = po and line_no = 1;
  select id into pi_toner from public.po_items where po_id = po and line_no = 2;
  select id into pi_cable from public.po_items where po_id = po and line_no = 3;
  perform set_config('request.jwt.claims', json_build_object('sub', u_ex, 'role', 'authenticated')::text, true);
  g1 := public.save_goods_receipt(org_a, null, po, private.org_today(org_a), 'DC-11', null, jsonb_build_array(
    jsonb_build_object('po_item_id', pi_proj, 'received', '2', 'accepted', '2', 'rejected', '0', 'is_equipment', true,
                       'warranty_until', (private.org_today(org_a) + 365)::text),
    jsonb_build_object('po_item_id', pi_toner, 'received', '5', 'accepted', '5', 'rejected', '0'),
    jsonb_build_object('po_item_id', pi_cable, 'received', '2', 'accepted', '1', 'rejected', '1', 'condition', 'Bent connector')));
  v_status := public.sign_off_goods_receipt(org_a, g1);
  execute 'reset role';
  ok := v_status = 'part_received'
    and (select received_quantity from public.po_items where id = pi_cable) = 1
    and not exists (select 1 from public.notifications where type = 'asset_to_register' and organization_id = org_a);
  label := 'a rejected unit stays due (part received); no separate "register as an asset" notice';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;
  execute 'set local role authenticated';

  label := 'more accepted than is still due is refused';
  begin
    perform public.save_goods_receipt(org_a, null, po, private.org_today(org_a), 'DC-12', null, jsonb_build_array(
      jsonb_build_object('po_item_id', pi_cable, 'received', '2', 'accepted', '2', 'rejected', '0')));
    ok := false;
  exception when invalid_parameter_value then ok := true; end;
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  g2 := public.save_goods_receipt(org_a, null, po, private.org_today(org_a), 'DC-12', null, jsonb_build_array(
    jsonb_build_object('po_item_id', pi_cable, 'received', '1', 'accepted', '1', 'rejected', '0')));
  v_status := public.sign_off_goods_receipt(org_a, g2);
  ok := v_status = 'received';
  label := 'the replacement is recorded: everything ordered has now been accepted';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  -- ── Into the inventory, one item at a time ────────────────────────────────
  label := 'the sub-category''s extra fields are checked when it is added';
  begin
    perform public.procurement_add_sub_category(org_a, cat, 'Bad', null, '[{"label":"No key"}]'::jsonb);
    ok := false;
  exception when invalid_parameter_value then ok := true; end;
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  cat := public.procurement_add_category(org_a, 'Audio-visual', 'Projectors, screens, speakers');
  sub := public.procurement_add_sub_category(org_a, cat, 'Projectors', 'Ceiling and portable', fields);
  ok := (select description from public.categories where id = cat) = 'Projectors, screens, speakers'
    and (select jsonb_array_length(asset_fields) from public.sub_categories where id = sub) = 2
    and (select description from public.sub_categories where id = sub) = 'Ceiling and portable';
  label := 'the Executive adds a category, then a sub-category with a description and extra fields';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  select id into gi_proj from public.goods_receipt_items where receipt_id = g1 and po_item_id = pi_proj;
  select id into gi_toner from public.goods_receipt_items where receipt_id = g1 and po_item_id = pi_toner;
  select id into gi_cable from public.goods_receipt_items where receipt_id = g1 and po_item_id = pi_cable;
  label := 'a required extra field must be filled in (it used to fail the whole step)';
  begin
    perform public.add_receipt_to_inventory(org_a, g1, jsonb_build_array(jsonb_build_object('receipt_item_id', gi_proj,
      'new_item', jsonb_build_object('name', 'Projector 4000 lm', 'sub_category_id', sub))));
    ok := false;
  exception when invalid_parameter_value then ok := sqlerrm like 'Item 1 (Projector): Fill in “Brightness”.%'; end;
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  n := public.add_receipt_to_inventory(org_a, g1, jsonb_build_array(jsonb_build_object('receipt_item_id', gi_proj,
    'new_item', jsonb_build_object('name', 'Projector 4000 lm', 'sub_category_id', sub,
                                   'spec_values', jsonb_build_object('lumens', 4000, 'made_on', '2026-10-01')))));
  execute 'reset role';
  select spare_id into sp_proj from public.goods_receipt_items where id = gi_proj;
  ok := n = 1
    and (select spec_values ->> 'lumens' from public.spares where id = sp_proj) = '4000'
    and (select warranty_till from public.spares where id = sp_proj) = private.org_today(org_a) + 365
    and (select quantity from public.spares where id = sp_proj) = 2
    and (select stocked_at from public.goods_receipt_items where id = gi_toner) is null;
  label := 'one item at a time: the projector goes in with its extra fields and warranty; the toner waits';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;
  execute 'set local role authenticated';

  n := public.add_receipt_to_inventory(org_a, g1, jsonb_build_array(
    jsonb_build_object('receipt_item_id', gi_toner, 'spare_id', sp_old),
    jsonb_build_object('receipt_item_id', gi_cable, 'new_item', jsonb_build_object('name', 'HDMI cable 2 m', 'sub_category_id', sub_old))));
  select id into gi_cable2 from public.goods_receipt_items where receipt_id = g2 and po_item_id = pi_cable;
  perform public.add_receipt_to_inventory(org_a, g2, jsonb_build_array(jsonb_build_object('receipt_item_id', gi_cable2,
    'spare_id', (select spare_id from public.goods_receipt_items where id = gi_cable))));
  execute 'reset role';
  ok := n = 2 and (select quantity from public.spares where id = sp_old) = 17
    and (select quantity from public.spares where id = (select spare_id from public.goods_receipt_items where id = gi_cable)) = 2;
  label := 'the toner goes into the existing item (12 → 17); the cable and its replacement into one item';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;
  execute 'set local role authenticated';

  -- ── Issuing: each asset waits for the requester to register it ───────────
  perform public.confirm_po_document(org_a, d.id, true, null) from (select x.id from public.po_document_checks x where x.po_id = po) d;
  v_status := public.issue_to_requester(org_a, r1, jsonb_build_array(
    jsonb_build_object('requisition_item_id', i_proj, 'quantity', '2'),
    jsonb_build_object('requisition_item_id', i_toner, 'quantity', '5'),
    jsonb_build_object('requisition_item_id', i_cable, 'quantity', '2')), 'Collected by Ravi');
  execute 'reset role';
  ok := v_status = 'completed'
    and (select count(*) from public.issued_units where requisition_id = r1 and registered_at is null) = 2
    and not exists (select 1 from public.assets where organization_id = org_a)
    and (select quantity from public.spares where id = sp_proj) = 0
    and (select quantity from public.spares where id = sp_old) = 12
    and exists (select 1 from public.requisition_events where requisition_id = r1 and kind = 'issued' and summary like '%2 × Projector (to register as 2 assets)%');
  label := 'issued: both projectors wait to be registered; the rest from stock; completed';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', u_req, 'role', 'authenticated')::text, true);
  perform public.register_issued_asset(org_a, u.id, room, null, 'SN-' || u.n, null, '{}'::jsonb)
  from (select iu.id, row_number() over (order by iu.id) n from public.issued_units iu where iu.requisition_id = r1) u;
  execute 'reset role';
  ok := (select count(*) from public.assets where organization_id = org_a and room_id = room and sub_category_id = sub
         and spec_values ->> 'lumens' = '4000' and serial_no in ('SN-1', 'SN-2')) = 2
    and (select count(*) from public.contracts where organization_id = org_a and kind = 'warranty') = 2;
  label := 'registered by the requester: two assets in the room, with the extra fields, serials and warranty';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  -- ── Withdrawn: the approver is told ───────────────────────────────────────
  insert into public.requisitions (organization_id, department_id, requester_id, title, estimated_total)
  values (org_a, d_ws, u_req, 'Spare lamp', 3000) returning id into r2;
  insert into public.requisition_items (organization_id, requisition_id, line_no, description, quantity) values (org_a, r2, 1, 'Lamp', 1);
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', u_req, 'role', 'authenticated')::text, true);
  perform public.submit_requisition(org_a, r2);
  perform public.cancel_requisition(org_a, r2, 'Found one in the store');
  execute 'reset role';
  ok := exists (select 1 from public.notifications where user_id = u_hod and type = 'procurement_update' and title like 'Withdrawn:%');
  label := 'withdrawn: the HOD whose step was waiting is told';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  ok := not has_function_privilege('authenticated', 'public.procurement_add_category(uuid, text)', 'execute')
    and not has_function_privilege('anon', 'public.procurement_add_sub_category(uuid, uuid, text, text, jsonb)', 'execute')
    and not has_function_privilege('authenticated', 'private.spare_to_asset(uuid, uuid, uuid, text, date, text)', 'execute')
    and exists (select 1 from cron.job where jobname = 'delivery-reminders');
  label := 'the old list functions are retired; the asset helper isn''t callable; the reminder is scheduled';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  raise exception E'\n%RESULT: % passed, % failed', report, passed, failed;
end;
$test$;
