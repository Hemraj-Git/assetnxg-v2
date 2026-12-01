-- AssetNXG v2 · the procurement workflow (owner, 24-11-2026), end to end:
-- HOD approves the need → the Executive collects quotations and sends them
-- to the HOD → the HOD selects one → PM → Dean → Director above ₹1,00,000 →
-- the PM generates the PO → Accounts approves it → it goes to the vendor →
-- the Executive records the delivery and marks it received → adds the goods
-- to the inventory (a category and sub-category it may add) → issues them to
-- the requester (owner, 27-11-2026). Every step is in the history.
-- Urgent: the PM selects the vendor directly (no quotation round).
--
-- Leaves NOTHING behind. "RESULT: n passed, 0 failed" = good.

do $test$
declare
  org_a uuid := gen_random_uuid();
  u_req uuid := gen_random_uuid();  -- faculty in the Workshop
  u_hod uuid := gen_random_uuid();  -- head of the Workshop
  u_ex uuid := gen_random_uuid();   -- Procurement Executive
  u_pm uuid := gen_random_uuid();   -- Procurement Manager
  u_dean uuid := gen_random_uuid(); -- Dean
  u_dir uuid := gen_random_uuid();  -- Director
  u_acc uuid := gen_random_uuid();  -- Accounts
  u_tech uuid := gen_random_uuid(); -- a technician (no procurement role)
  u_far uuid := gen_random_uuid();  -- faculty in another department
  d_lib uuid; v3 uuid; cat2 uuid; sub2 uuid; gi uuid;
  d_ws uuid; v1 uuid; v2 uuid; cat uuid; sub uuid;
  r1 uuid; r2 uuid; i1 uuid; i2 uuid; q1 uuid; q2 uuid; q3 uuid; po uuid; g1 uuid; g2 uuid; gi2 uuid; sp uuid;
  a uuid; v_status text; n int; rec record;
  report text := ''; passed int := 0; failed int := 0; ok boolean; label text;
begin
  insert into auth.users (id, email) values
    (u_req, 'req@test.invalid'), (u_hod, 'hod@test.invalid'), (u_ex, 'ex@test.invalid'), (u_pm, 'pm@test.invalid'),
    (u_dean, 'dean@test.invalid'), (u_dir, 'dir@test.invalid'), (u_acc, 'acc@test.invalid'),
    (u_tech, 'tech@test.invalid'), (u_far, 'far@test.invalid');
  insert into public.organizations (id, name, short_name, slug) values (org_a, 'Test Org A', 'TOA', 'zz-test-a');
  insert into public.memberships (organization_id, user_id, roles) values
    (org_a, u_req, '{faculty}'), (org_a, u_hod, '{faculty}'), (org_a, u_ex, '{procurement_executive}'), (org_a, u_pm, '{procurement_manager}'),
    (org_a, u_dean, '{dean}'), (org_a, u_dir, '{director}'), (org_a, u_acc, '{accounts}'),
    (org_a, u_tech, '{technician}'), (org_a, u_far, '{faculty}');
  insert into public.departments (organization_id, name, head_user_id) values (org_a, 'Workshop', u_hod) returning id into d_ws;
  update public.memberships set department_id = d_ws where organization_id = org_a and user_id in (u_req, u_hod);
  insert into public.departments (organization_id, name) values (org_a, 'Library') returning id into d_lib;
  update public.memberships set department_id = d_lib where organization_id = org_a and user_id = u_far;
  insert into public.organization_modules (organization_id, module, enabled) values (org_a, 'procurement', true), (org_a, 'spares', true);
  insert into public.vendors (organization_id, name) values (org_a, 'Alpha Tools') returning id into v1;
  insert into public.vendors (organization_id, name) values (org_a, 'Beta Supplies') returning id into v2;
  insert into public.categories (organization_id, name) values (org_a, 'Tools') returning id into cat;
  insert into public.sub_categories (organization_id, category_id, name) values (org_a, cat, 'Power tools') returning id into sub;

  -- ── The template ──────────────────────────────────────────────────────────
  ok := (select count(*) from public.approval_steps where organization_id = org_a) = 10
    and exists (select 1 from public.approval_steps where organization_id = org_a and route = 'standard' and stage = 'need' and position = 1 and approver_kind = 'department_head')
    and exists (select 1 from public.approval_steps where organization_id = org_a and route = 'standard' and stage = 'spend' and position = 1 and roles = '{procurement_manager}')
    and exists (select 1 from public.approval_steps where organization_id = org_a and route = 'standard' and stage = 'spend' and position = 2 and roles = '{dean}')
    and exists (select 1 from public.approval_steps where organization_id = org_a and route = 'standard' and stage = 'spend' and position = 3 and roles = '{director}' and amount_from = 100000)
    and exists (select 1 from public.approval_steps where organization_id = org_a and route = 'urgent' and stage = 'need' and approver_kind = 'department_head')
    and exists (select 1 from public.approval_steps where organization_id = org_a and stage = 'po' and roles = '{accounts}');
  label := 'the template: HOD; PM → Dean → Director above ₹1,00,000; urgent HOD; Dean → Director; Accounts on the PO; payments';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  insert into public.requisitions (organization_id, department_id, requester_id, title, estimated_total)
  values (org_a, d_ws, u_req, 'Two drills', 100000) returning id into r1;
  label := 'an asset is counted in whole units (a consumable may be 1.5)';
  begin
    insert into public.requisition_items (organization_id, requisition_id, line_no, description, quantity, item_type) values (org_a, r1, 1, 'Drill', 1.5, 'asset');
    ok := false;
  exception when invalid_parameter_value then ok := true; end;
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;
  insert into public.requisition_items (organization_id, requisition_id, line_no, description, quantity, est_unit_cost)
  values (org_a, r1, 1, 'Drill', 2, 50000) returning id into i1;

  perform set_config('request.headers', json_build_object('x-org-id', org_a)::text, true);
  execute 'set local role authenticated';

  -- ── The need: the HOD ─────────────────────────────────────────────────────
  perform set_config('request.jwt.claims', json_build_object('sub', u_req, 'role', 'authenticated')::text, true);
  perform public.submit_requisition(org_a, r1);
  select id into a from public.approvals where entity_id = r1 and stage = 'need' and status = 'pending';
  perform set_config('request.jwt.claims', json_build_object('sub', u_hod, 'role', 'authenticated')::text, true);
  v_status := public.decide_approval(org_a, a, 'approve', null);
  ok := v_status = 'need_approved';
  label := 'the HOD approves the need; it goes to procurement';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  -- ── Quotations, sent to the HOD, who selects ──────────────────────────────
  perform set_config('request.jwt.claims', json_build_object('sub', u_ex, 'role', 'authenticated')::text, true);
  label := 'quotations go to the HOD only once the minimum (2) is in';
  begin perform public.send_quotations_to_hod(org_a, r1); ok := false; exception when invalid_parameter_value then ok := true; end;
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  q1 := public.save_quotation(org_a, null, r1, v1, null, null, null, 10, null, true, null,
    jsonb_build_array(jsonb_build_object('requisition_item_id', i1, 'unit_price', '50000', 'tax_percent', '0')));
  label := 'the Executive adds a vendor while entering a quotation; the same name twice is refused';
  v3 := public.procurement_add_vendor(org_a, 'Gamma Traders', 'Meena', '+91 98765 43210', 'sales@gamma.invalid');
  ok := v3 is not null;
  begin perform public.procurement_add_vendor(org_a, 'gamma traders', null, null, null); ok := false; exception when unique_violation then null; end;
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  q2 := public.save_quotation(org_a, null, r1, v2, null, null, null, 5, null, true, null,
    jsonb_build_array(jsonb_build_object('requisition_item_id', i1, 'unit_price', '60000', 'tax_percent', '0')));
  label := 'the Executive does not select (the HOD does)';
  begin perform public.choose_quotation(org_a, q1, 'cheapest'); ok := false; exception when insufficient_privilege or invalid_parameter_value then ok := true; end;
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  v_status := public.send_quotations_to_hod(org_a, r1);
  execute 'reset role';
  ok := v_status = 'selection_pending'
    and exists (select 1 from public.approvals where entity_id = r1 and stage = 'selection' and status = 'pending' and assignee_id = u_hod)
    and exists (select 1 from public.notifications where user_id = u_hod and title like 'Select a quotation:%');
  label := 'sent to the HOD: a selection step for the HOD, who is told';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;
  execute 'set local role authenticated';

  label := 'the requester can''t select; the HOD can''t "approve" a selection';
  perform set_config('request.jwt.claims', json_build_object('sub', u_req, 'role', 'authenticated')::text, true);
  begin perform public.choose_quotation(org_a, q1, 'mine'); ok := false; exception when insufficient_privilege then ok := true; end;
  perform set_config('request.jwt.claims', json_build_object('sub', u_hod, 'role', 'authenticated')::text, true);
  select id into a from public.approvals where entity_id = r1 and stage = 'selection' and status = 'pending';
  begin perform public.decide_approval(org_a, a, 'approve', null); ok := false; exception when invalid_parameter_value then null; end;
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  v_status := public.choose_quotation(org_a, q1, 'Lowest price that meets the specification');
  execute 'reset role';
  ok := v_status = 'spend_pending'
    and (select count(*) from public.approvals where entity_id = r1 and stage = 'spend' and status in ('pending', 'waiting')) = 2
    and exists (select 1 from public.approvals where entity_id = r1 and stage = 'spend' and position = 1 and status = 'pending' and roles = '{procurement_manager}')
    and not exists (select 1 from public.approvals where entity_id = r1 and stage = 'spend' and roles = '{director}');
  label := 'the HOD selects ₹1,00,000: PM → Dean, and exactly ₹1,00,000 needs no Director';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;
  execute 'set local role authenticated';

  -- ── A send-back after selection goes to the HOD to select again ──────────
  perform set_config('request.jwt.claims', json_build_object('sub', u_pm, 'role', 'authenticated')::text, true);
  select id into a from public.approvals where entity_id = r1 and stage = 'spend' and status = 'pending';
  perform public.decide_approval(org_a, a, 'approve', null);
  perform set_config('request.jwt.claims', json_build_object('sub', u_dean, 'role', 'authenticated')::text, true);
  select id into a from public.approvals where entity_id = r1 and stage = 'spend' and status = 'pending';
  v_status := public.decide_approval(org_a, a, 'send_back', 'Beta delivers sooner');
  execute 'reset role';
  ok := v_status = 'selection_pending'
    and (select chosen_quotation_id from public.requisitions where id = r1) is null
    and exists (select 1 from public.approvals where entity_id = r1 and stage = 'selection' and status = 'pending' and assignee_id = u_hod);
  label := 'the Dean sends it back: the choice is cleared and the HOD selects again';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;
  execute 'set local role authenticated';

  perform set_config('request.jwt.claims', json_build_object('sub', u_hod, 'role', 'authenticated')::text, true);
  perform public.choose_quotation(org_a, q2, 'Delivers in 5 days');
  execute 'reset role';
  ok := exists (select 1 from public.approvals where entity_id = r1 and stage = 'spend' and status = 'waiting' and roles = '{director}' and amount = 120000);
  label := 'above ₹1,00,000 (₹1,20,000): the Director is added after the Dean';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;
  execute 'set local role authenticated';

  foreach a in array array[u_pm, u_dean, u_dir] loop
    perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
    perform public.decide_approval(org_a, (select x.id from public.approvals x where x.entity_id = r1 and x.stage = 'spend' and x.status = 'pending'), 'approve', null);
  end loop;
  execute 'reset role';
  ok := (select status from public.requisitions where id = r1) = 'approved'
    and exists (select 1 from public.notifications where user_id = u_pm and title like 'Generate the purchase order:%');
  label := 'PM, Dean and Director approve: the PM is told to generate the PO';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;
  execute 'set local role authenticated';

  -- ── The PO: the PM generates it, Accounts approves it ─────────────────────
  perform set_config('request.jwt.claims', json_build_object('sub', u_ex, 'role', 'authenticated')::text, true);
  label := 'only the Procurement Manager generates the purchase order';
  begin perform public.create_purchase_order(org_a, r1); ok := false; exception when insufficient_privilege then ok := true; end;
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  perform set_config('request.jwt.claims', json_build_object('sub', u_pm, 'role', 'authenticated')::text, true);
  po := public.create_purchase_order(org_a, r1);
  label := 'it can''t go to the vendor before Accounts approves it';
  begin perform public.issue_purchase_order(org_a, po, 'sales@beta.invalid'); ok := false; exception when invalid_parameter_value then ok := true; end;
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  perform public.submit_purchase_order(org_a, po);
  select id into a from public.approvals where entity_table = 'purchase_orders' and entity_id = po and status = 'pending';
  execute 'reset role';
  -- An Accounts person who raised the requisition can't approve its PO.
  update public.memberships set roles = '{faculty,accounts}' where organization_id = org_a and user_id = u_req;
  ok := (select status from public.purchase_orders where id = po) = 'pending_approval'
    and not private.approval_can_decide((select x from public.approvals x where x.id = a), u_req)
    and private.approval_can_decide((select x from public.approvals x where x.id = a), u_acc);
  update public.memberships set roles = '{faculty}' where organization_id = org_a and user_id = u_req;
  label := 'sent to Accounts; the requester (even with the Accounts role) can''t approve it';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;
  execute 'set local role authenticated';

  perform set_config('request.jwt.claims', json_build_object('sub', u_acc, 'role', 'authenticated')::text, true);
  label := 'Accounts approves or sends back; it doesn''t reject';
  begin perform public.decide_approval(org_a, a, 'reject', 'no'); ok := false; exception when invalid_parameter_value then ok := true; end;
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  perform public.decide_approval(org_a, a, 'send_back', 'Add the delivery address');
  execute 'reset role';
  ok := (select status from public.purchase_orders where id = po) = 'draft';
  label := 'sent back by Accounts: the PO is a draft again for the PM';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;
  execute 'set local role authenticated';

  perform set_config('request.jwt.claims', json_build_object('sub', u_pm, 'role', 'authenticated')::text, true);
  perform public.update_purchase_order(org_a, po, null, 'Stores, Block A', null, null);
  perform public.submit_purchase_order(org_a, po);
  perform set_config('request.jwt.claims', json_build_object('sub', u_acc, 'role', 'authenticated')::text, true);
  perform public.decide_approval(org_a, (select x.id from public.approvals x where x.entity_id = po and x.status = 'pending'), 'approve', null);
  perform set_config('request.jwt.claims', json_build_object('sub', u_ex, 'role', 'authenticated')::text, true);
  perform public.issue_purchase_order(org_a, po, 'sales@beta.invalid');
  execute 'reset role';
  ok := (select status from public.purchase_orders where id = po) = 'issued' and (select status from public.requisitions where id = r1) = 'ordered'
    and (select round from public.purchase_orders where id = po) = 2;
  label := 'resent, approved by Accounts, sent to the vendor: ordered';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;
  execute 'set local role authenticated';

  -- ── Receiving: record, mark received ─────────────────────────────────────
  select id into i2 from public.po_items where po_id = po;
  label := 'a rejection needs a reason';
  begin
    perform public.save_goods_receipt(org_a, null, po, private.org_today(org_a), 'DC-1', null,
      jsonb_build_array(jsonb_build_object('po_item_id', i2, 'received', '2', 'accepted', '1', 'rejected', '1')));
    ok := false;
  exception when invalid_parameter_value then ok := true; end;
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  g1 := public.save_goods_receipt(org_a, null, po, private.org_today(org_a), 'DC-1', null,
    jsonb_build_array(jsonb_build_object('po_item_id', i2, 'received', '2', 'accepted', '1', 'rejected', '1', 'condition', 'One arrived broken')));
  v_status := public.sign_off_goods_receipt(org_a, g1);
  execute 'reset role';
  select gr.id into gi from public.goods_receipt_items gr where gr.receipt_id = g1;
  ok := v_status = 'part_received' and (select received_quantity from public.po_items where id = i2) = 1
    and (select status from public.requisitions where id = r1) = 'ordered'
    and (select spare_id from public.requisition_items where id = i1) is null
    and not exists (select 1 from public.stock_movements m where m.organization_id = org_a)
    and exists (select 1 from public.notifications where user_id = u_req and title like 'Received:%');
  label := 'marked received: the rejected drill stays due; the requester told; nothing is in the inventory yet';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;
  execute 'set local role authenticated';

  label := 'nothing can be issued before it is in the inventory';
  begin
    perform public.issue_to_requester(org_a, r1, jsonb_build_array(jsonb_build_object('requisition_item_id', i1, 'quantity', '1')), null);
    ok := false;
  exception when invalid_parameter_value then ok := true; end;
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  -- ── Adding to the inventory ─────────────────────────────────────────────
  label := 'a technician can''t add categories or vendors here';
  perform set_config('request.jwt.claims', json_build_object('sub', u_tech, 'role', 'authenticated')::text, true);
  ok := true;
  begin perform public.procurement_add_category(org_a, 'Spy', null); ok := false; exception when insufficient_privilege then null; end;
  begin perform public.procurement_add_vendor(org_a, 'Spy Traders', null, null, null); ok := false; exception when insufficient_privilege then null; end;
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  perform set_config('request.jwt.claims', json_build_object('sub', u_ex, 'role', 'authenticated')::text, true);
  cat2 := public.procurement_add_category(org_a, '  Workshop   tools ', null);
  sub2 := public.procurement_add_sub_category(org_a, cat2, 'Drills', null, null);
  label := 'the Executive adds a category and a sub-category on the spot';
  ok := (select name::text from public.categories where id = cat2) = 'Workshop tools'
    and (select category_id from public.sub_categories where id = sub2) = cat2;
  begin perform public.procurement_add_sub_category(org_a, cat2, 'drills', null, null); ok := false; exception when unique_violation then null; end;
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  label := 'each line needs an inventory item, or a new one in a sub-category';
  begin perform public.add_receipt_to_inventory(org_a, g1, jsonb_build_array(jsonb_build_object('receipt_item_id', gi))); ok := false;
  exception when invalid_parameter_value then ok := true; end;
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  n := public.add_receipt_to_inventory(org_a, g1, jsonb_build_array(jsonb_build_object('receipt_item_id', gi,
         'new_item', jsonb_build_object('name', 'Cordless drill 13 mm', 'sub_category_id', sub2))));
  execute 'reset role';
  select ri.spare_id into sp from public.requisition_items ri where ri.id = i1;
  ok := n = 1
    and (select quantity from public.spares where id = sp) = 1
    and (select sub_category_id from public.spares where id = sp) = sub2
    and (select stocked_by from public.goods_receipt_items where id = gi) = u_ex
    and exists (select 1 from public.stock_movements where spare_id = sp and reason = 'received' and change = 1);
  label := 'added to the inventory: a new item in the new sub-category, only the accepted 1 in stock';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;
  execute 'set local role authenticated';

  label := 'a line goes into the inventory once';
  begin perform public.add_receipt_to_inventory(org_a, g1, jsonb_build_array(jsonb_build_object('receipt_item_id', gi, 'spare_id', sp))); ok := false;
  exception when invalid_parameter_value then ok := true; end;
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  -- The vendor replaces the broken drill; it goes into the same item.
  g2 := public.save_goods_receipt(org_a, null, po, private.org_today(org_a), 'DC-2', null,
    jsonb_build_array(jsonb_build_object('po_item_id', i2, 'received', '1', 'accepted', '1', 'rejected', '0')));
  v_status := public.sign_off_goods_receipt(org_a, g2);
  select gr.id into gi2 from public.goods_receipt_items gr where gr.receipt_id = g2 and gr.po_item_id = i2;
  n := public.add_receipt_to_inventory(org_a, g2, jsonb_build_array(jsonb_build_object('receipt_item_id', gi2, 'spare_id', sp)));
  ok := v_status = 'received' and n = 1;
  label := 'the replacement arrives: the PO is received, and it joins the same inventory item';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  -- ── Issuing to the requester ──────────────────────────────────────────────
  label := 'only what is in the inventory can be issued';
  begin
    perform public.issue_to_requester(org_a, r1, jsonb_build_array(jsonb_build_object('requisition_item_id', i1, 'quantity', '3')), null);
    ok := false;
  exception when invalid_parameter_value then ok := true; end;
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  perform public.confirm_po_document(org_a, d.id, true, null) from (select x.id from public.po_document_checks x where x.po_id = po) d;
  v_status := public.issue_to_requester(org_a, r1, jsonb_build_array(jsonb_build_object('requisition_item_id', i1, 'quantity', '2')), 'Collected by Ravi');
  execute 'reset role';
  ok := v_status = 'completed'
    and (select status from public.purchase_orders where id = po) = 'received'
    and (select quantity from public.spares where id = sp) = 0
    and (select code from public.requisition_issues where requisition_id = r1) = 'ISS-' || extract(year from private.org_today(org_a)) || '-0001'
    and exists (select 1 from public.notifications where user_id = u_req and title like 'Ready to collect:%');
  label := 'issued against the requisition (ISS-…): out of the inventory, the requester told, request completed; the PO waits to be paid';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  -- ── The history ───────────────────────────────────────────────────────────
  select count(distinct kind) into n from public.requisition_events where requisition_id = r1
    and kind in ('created', 'submitted', 'approval_approved', 'quotation_added', 'sent_to_hod', 'selected', 'approval_sent_back',
                 'po_created', 'po_submitted', 'po_sent', 'receipt_recorded', 'received', 'stocked', 'issued', 'completed');
  ok := n = 15
    and not exists (select 1 from public.requisition_events where requisition_id = r1 and kind = 'received' and actor_id is distinct from u_ex)
    and (select actor_id from public.requisition_events where requisition_id = r1 and kind = 'selected' order by at desc limit 1) = u_hod
    and exists (select 1 from public.requisition_events where requisition_id = r1 and kind = 'approval_sent_back' and summary like '%Beta delivers sooner%')
    and exists (select 1 from public.requisition_events where requisition_id = r1 and kind = 'stocked' and summary like '%Cordless drill 13 mm%');
  label := 'every step is in the history, with who did it and the remarks';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  perform set_config('request.jwt.claims', json_build_object('sub', u_req, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  select count(*) into n from public.requisition_issues where requisition_id = r1;
  ok := n = 1 and (select count(*) from public.requisition_events where requisition_id = r1) >= 15;
  perform set_config('request.jwt.claims', json_build_object('sub', u_far, 'role', 'authenticated')::text, true);
  ok := ok and (select count(*) from public.requisition_events where requisition_id = r1) = 0;
  label := 'the requester sees what was issued and the history; another department doesn''t';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  -- ── Urgent: the PM selects the vendor directly ────────────────────────────
  execute 'reset role';
  insert into public.requisitions (organization_id, department_id, requester_id, title, estimated_total)
  values (org_a, d_ws, u_req, 'Pump seal, today', 8000) returning id into r2;
  insert into public.requisition_items (organization_id, requisition_id, line_no, description, quantity, est_unit_cost)
  values (org_a, r2, 1, 'Pump seal', 1, 8000) returning id into i2;
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', u_req, 'role', 'authenticated')::text, true);
  perform public.set_requisition_urgency(org_a, r2, true, 'critical_item', 'The pump is down');
  perform public.submit_requisition(org_a, r2);
  perform set_config('request.jwt.claims', json_build_object('sub', u_hod, 'role', 'authenticated')::text, true);
  perform public.decide_approval(org_a, (select x.id from public.approvals x where x.entity_id = r2 and x.status = 'pending'), 'approve', null);

  perform set_config('request.jwt.claims', json_build_object('sub', u_ex, 'role', 'authenticated')::text, true);
  label := 'urgent: no quotation round for the Executive';
  ok := true;
  begin
    perform public.save_quotation(org_a, null, r2, v1, null, null, null, 1, null, true, null,
      jsonb_build_array(jsonb_build_object('requisition_item_id', i2, 'unit_price', '7500', 'tax_percent', '0')));
    ok := false;
  exception when insufficient_privilege then null; end;
  begin perform public.send_quotations_to_hod(org_a, r2); ok := false; exception when insufficient_privilege or invalid_parameter_value then null; end;
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  perform set_config('request.jwt.claims', json_build_object('sub', u_pm, 'role', 'authenticated')::text, true);
  q3 := public.save_quotation(org_a, null, r2, v1, null, null, null, 1, null, true, null,
    jsonb_build_array(jsonb_build_object('requisition_item_id', i2, 'unit_price', '7500', 'tax_percent', '0')));
  v_status := public.choose_quotation(org_a, q3, 'Only local stockist');
  execute 'reset role';
  ok := v_status = 'spend_pending'
    and exists (select 1 from public.approvals where entity_id = r2 and stage = 'spend' and status = 'pending' and roles = '{dean}')
    and not exists (select 1 from public.approvals where entity_id = r2 and stage in ('spend', 'selection') and roles && '{procurement_manager,director}')
    and not exists (select 1 from public.approvals where entity_id = r2 and stage = 'selection');
  label := 'urgent: the PM enters and selects the vendor; then the Dean (no Director at ₹7,500)';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;
  execute 'set local role authenticated';

  perform set_config('request.jwt.claims', json_build_object('sub', u_dean, 'role', 'authenticated')::text, true);
  v_status := public.decide_approval(org_a, (select x.id from public.approvals x where x.entity_id = r2 and x.status = 'pending'), 'send_back', 'Check another stockist');
  execute 'reset role';
  ok := v_status = 'need_approved' and (select chosen_quotation_id from public.requisitions where id = r2) is null
    and exists (select 1 from public.notifications where user_id = u_pm and title like 'Select the vendor again:%');
  label := 'urgent: a send-back goes to the PM to select the vendor again';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  execute 'reset role';
  ok := to_regclass('public.material_requests') is null and to_regclass('public.stock_counts') is null
    and not exists (select 1 from pg_proc where proname in ('raise_material_request', 'start_stock_count', 'store_people'))
    and not exists (select 1 from cron.job where jobname = 'stock-count-reminders');
  label := 'Store requests and Stock counts are gone';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  raise exception E'\n%RESULT: % passed, % failed', report, passed, failed;
end;
$test$;
