-- AssetNXG v2 · procurement by type (owner, 28-11-2026), parts 1 and 2:
-- goods (asset / consumable) or service requests, decimals for consumables,
-- and assets registered by the requester after they are issued.
--
-- Leaves NOTHING behind. "RESULT: n passed, 0 failed" = good.

do $test$
declare
  org_a uuid := gen_random_uuid();
  u_req uuid := gen_random_uuid(); u_hod uuid := gen_random_uuid(); u_ex uuid := gen_random_uuid(); u_pm uuid := gen_random_uuid();
  u_other uuid := gen_random_uuid();
  d_ws uuid; v1 uuid; cat uuid; sub uuid; sub_c uuid; camp uuid; bld uuid; room uuid;
  r1 uuid; r2 uuid; i_proj uuid; i_diesel uuid; q1 uuid; po uuid; g1 uuid; pi_proj uuid; pi_diesel uuid; gi_proj uuid; gi_diesel uuid;
  sp_proj uuid; unit1 uuid; v_status text; v_code text; n int;
  report text := ''; passed int := 0; failed int := 0; ok boolean; label text;
begin
  insert into auth.users (id, email) values (u_req, 'req@test.invalid'), (u_hod, 'hod@test.invalid'), (u_ex, 'ex@test.invalid'),
    (u_pm, 'pm@test.invalid'), (u_other, 'other@test.invalid');
  insert into public.organizations (id, name, short_name, slug) values (org_a, 'Test Org A', 'TOA', 'zz-test-a');
  insert into public.memberships (organization_id, user_id, roles) values
    (org_a, u_req, '{faculty}'), (org_a, u_hod, '{faculty}'), (org_a, u_ex, '{procurement_executive}'), (org_a, u_pm, '{procurement_manager}'),
    (org_a, u_other, '{faculty}');
  insert into public.departments (organization_id, name, head_user_id) values (org_a, 'Workshop', u_hod) returning id into d_ws;
  update public.memberships set department_id = d_ws where organization_id = org_a and user_id in (u_req, u_hod, u_other);
  insert into public.organization_modules (organization_id, module, enabled) values (org_a, 'procurement', true), (org_a, 'spares', true), (org_a, 'warranty_amc', true);
  insert into public.vendors (organization_id, name) values (org_a, 'Alpha Electronics') returning id into v1;
  insert into public.campuses (organization_id, name) values (org_a, 'Main') returning id into camp;
  insert into public.buildings (organization_id, campus_id, name) values (org_a, camp, 'Block A') returning id into bld;
  insert into public.rooms (organization_id, building_id, name) values (org_a, bld, 'Seminar hall') returning id into room;
  insert into public.categories (organization_id, name) values (org_a, 'Equipment') returning id into cat;
  insert into public.sub_categories (organization_id, category_id, name, asset_fields) values (org_a, cat, 'Projectors',
    '[{"key":"lumens","label":"Brightness","type":"number","unit":"lm","required":true},{"key":"mount","label":"Mount","type":"text","unit":null,"required":false}]')
    returning id into sub;
  insert into public.sub_categories (organization_id, category_id, name) values (org_a, cat, 'Fuel') returning id into sub_c;
  update public.procurement_settings set min_quotes = 1 where organization_id = org_a;
  update public.approval_steps set active = false where organization_id = org_a and stage in ('spend', 'po');

  perform set_config('request.headers', json_build_object('x-org-id', org_a)::text, true);
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', u_req, 'role', 'authenticated')::text, true);

  -- ── 1. Types and decimals ─────────────────────────────────────────────────
  label := 'an asset is counted in whole units';
  begin
    perform public.save_requisition(org_a, null, 'goods', 'Bad', null, null,
      '[{"description":"Projector","quantity":"1.5","item_type":"asset"}]'::jsonb);
    ok := false;
  exception when invalid_parameter_value then ok := true; end;
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  r1 := public.save_requisition(org_a, null, 'goods', 'Seminar hall kit', null, null, jsonb_build_array(
    jsonb_build_object('description', 'Projector', 'quantity', '2', 'item_type', 'asset', 'est_unit_cost', '50000'),
    jsonb_build_object('description', 'Diesel for the DG', 'quantity', '150.5', 'unit', 'L', 'item_type', 'consumable', 'est_unit_cost', '90')));
  select id into i_proj from public.requisition_items where requisition_id = r1 and line_no = 1;
  select id into i_diesel from public.requisition_items where requisition_id = r1 and line_no = 2;
  execute 'reset role';
  ok := (select kind from public.requisitions where id = r1) = 'goods'
    and (select item_type from public.requisition_items where id = i_proj) = 'asset'
    and (select quantity from public.requisition_items where id = i_diesel) = 150.5
    and (select estimated_total from public.requisitions where id = r1) = 113545;
  label := 'a goods request: an asset and 150.5 L of a consumable';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;
  execute 'set local role authenticated';

  r2 := public.save_requisition(org_a, null, 'service', 'Paint the seminar hall', null, null, jsonb_build_array(
    jsonb_build_object('description', 'Repaint walls', 'quantity', '400', 'unit', 'sq ft', 'item_type', 'consumable', 'room_id', room)));
  execute 'reset role';
  ok := (select kind from public.requisitions where id = r2) = 'service'
    and (select item_type from public.requisition_items where requisition_id = r2) = 'service'
    and (select room_id from public.requisition_items where requisition_id = r2) = room;
  label := 'a service request: its items are services, with where the work is done';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  label := 'a goods item can''t be a service';
  begin
    insert into public.requisition_items (organization_id, requisition_id, line_no, description, quantity, item_type)
    values (org_a, r1, 9, 'Paint', 1, 'service');
    ok := false;
  exception when invalid_parameter_value then ok := true; end;
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;
  execute 'set local role authenticated';

  -- ── Through to the delivery ──────────────────────────────────────────────
  perform public.submit_requisition(org_a, r1);
  perform set_config('request.jwt.claims', json_build_object('sub', u_hod, 'role', 'authenticated')::text, true);
  perform public.decide_approval(org_a, (select x.id from public.approvals x where x.entity_id = r1 and x.status = 'pending'), 'approve', null);
  perform set_config('request.jwt.claims', json_build_object('sub', u_ex, 'role', 'authenticated')::text, true);
  q1 := public.save_quotation(org_a, null, r1, v1, null, null, null, 7, null, true, null, jsonb_build_array(
    jsonb_build_object('requisition_item_id', i_proj, 'unit_price', '48000', 'tax_percent', '18'),
    jsonb_build_object('requisition_item_id', i_diesel, 'unit_price', '92.5', 'tax_percent', '0')));
  perform public.send_quotations_to_hod(org_a, r1);
  perform set_config('request.jwt.claims', json_build_object('sub', u_hod, 'role', 'authenticated')::text, true);
  perform public.choose_quotation(org_a, q1, 'Only one');
  perform set_config('request.jwt.claims', json_build_object('sub', u_pm, 'role', 'authenticated')::text, true);
  po := public.create_purchase_order(org_a, r1);
  perform public.submit_purchase_order(org_a, po);
  perform set_config('request.jwt.claims', json_build_object('sub', u_ex, 'role', 'authenticated')::text, true);
  perform public.issue_purchase_order(org_a, po, 'sales@alpha.invalid');
  select id into pi_proj from public.po_items where po_id = po and line_no = 1;
  select id into pi_diesel from public.po_items where po_id = po and line_no = 2;

  label := 'a delivery counts an asset in whole units';
  begin
    perform public.save_goods_receipt(org_a, null, po, private.org_today(org_a), 'DC-1', null, jsonb_build_array(
      jsonb_build_object('po_item_id', pi_proj, 'received', '1.5', 'accepted', '1.5', 'rejected', '0')));
    ok := false;
  exception when invalid_parameter_value then ok := true; end;
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  g1 := public.save_goods_receipt(org_a, null, po, private.org_today(org_a), 'DC-1', null, jsonb_build_array(
    jsonb_build_object('po_item_id', pi_proj, 'received', '2', 'accepted', '2', 'rejected', '0', 'warranty_until', (private.org_today(org_a) + 365)::text),
    jsonb_build_object('po_item_id', pi_diesel, 'received', '150.5', 'accepted', '150.5', 'rejected', '0')));
  v_status := public.sign_off_goods_receipt(org_a, g1);
  select id into gi_proj from public.goods_receipt_items where receipt_id = g1 and po_item_id = pi_proj;
  select id into gi_diesel from public.goods_receipt_items where receipt_id = g1 and po_item_id = pi_diesel;
  n := public.add_receipt_to_inventory(org_a, g1, jsonb_build_array(
    jsonb_build_object('receipt_item_id', gi_proj, 'new_item', jsonb_build_object('name', 'Projector 4000 lm', 'sub_category_id', sub, 'spec_values', jsonb_build_object('lumens', 4000))),
    jsonb_build_object('receipt_item_id', gi_diesel, 'new_item', jsonb_build_object('name', 'High-speed diesel', 'sub_category_id', sub_c))));
  execute 'reset role';
  select spare_id into sp_proj from public.goods_receipt_items where id = gi_proj;
  ok := v_status = 'received' and n = 2
    and (select is_equipment from public.goods_receipt_items where id = gi_proj)
    and not (select is_equipment from public.goods_receipt_items where id = gi_diesel)
    and (select quantity from public.spares where id = (select spare_id from public.goods_receipt_items where id = gi_diesel)) = 150.5
    and exists (select 1 from public.requisition_events where requisition_id = r1 and kind = 'stocked' and summary like '%150.5 L Diesel%');
  label := 'received: the asset is marked from its type; 150.5 L into the inventory';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;
  execute 'set local role authenticated';

  -- ── 2. Issued, then registered by the requester ──────────────────────────
  label := 'an asset is given in whole units';
  begin
    perform public.issue_to_requester(org_a, r1, jsonb_build_array(jsonb_build_object('requisition_item_id', i_proj, 'quantity', '1.5')), null);
    ok := false;
  exception when invalid_parameter_value then ok := true; end;
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  perform public.confirm_po_document(org_a, d.id, true, null) from (select x.id from public.po_document_checks x where x.po_id = po) d;
  v_status := public.issue_to_requester(org_a, r1, jsonb_build_array(
    jsonb_build_object('requisition_item_id', i_proj, 'quantity', '2'),
    jsonb_build_object('requisition_item_id', i_diesel, 'quantity', '150.5')), 'Collected by Ravi');
  execute 'reset role';
  ok := v_status = 'completed'
    and (select count(*) from public.issued_units where requisition_id = r1 and registered_at is null) = 2
    and (select quantity from public.spares where id = sp_proj) = 0
    and not exists (select 1 from public.assets where organization_id = org_a)
    and exists (select 1 from public.notifications where user_id = u_req and type = 'procurement_task' and title like 'Register the assets:%')
    and exists (select 1 from public.requisition_events where requisition_id = r1 and kind = 'issued' and summary like '%2 × Projector (to register as 2 assets)%150.5 × Diesel%');
  label := 'issued: the request completes; 2 projectors wait for the requester to register them';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  select id into unit1 from public.issued_units where requisition_id = r1 order by id limit 1;
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', u_other, 'role', 'authenticated')::text, true);
  label := 'someone else can''t register it (or see it)';
  ok := not exists (select 1 from public.issued_units where id = unit1);
  begin
    perform public.register_issued_asset(org_a, unit1, room, null, 'SN-1', null, '{}'::jsonb);
    ok := false;
  exception when insufficient_privilege then null; end;
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  perform set_config('request.jwt.claims', json_build_object('sub', u_req, 'role', 'authenticated')::text, true);
  label := 'a room is needed';
  begin
    perform public.register_issued_asset(org_a, unit1, null, null, 'SN-1', null, '{}'::jsonb);
    ok := false;
  exception when invalid_parameter_value then ok := true; end;
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  v_code := public.register_issued_asset(org_a, unit1, room, null, 'SN-1', null, '{"mount":"Ceiling"}'::jsonb);
  execute 'reset role';
  ok := v_code like 'AST-%'
    and exists (select 1 from public.assets a where a.code = v_code and a.organization_id = org_a and a.room_id = room and a.serial_no = 'SN-1'
                and a.spec_values ->> 'lumens' = '4000' and a.spec_values ->> 'mount' = 'Ceiling' and a.sub_category_id = sub)
    and (select registered_by from public.issued_units where id = unit1) = u_req
    and (select count(*) from public.contracts where organization_id = org_a and kind = 'warranty') = 1
    and exists (select 1 from public.notifications where user_id = u_hod and type = 'procurement_update' and title like 'Asset registered:%')
    and exists (select 1 from public.requisition_events where requisition_id = r1 and kind = 'asset_registered' and summary like '%Seminar hall%SN-1%');
  label := 'the requester registers one: an asset in the room, with the extra fields and the warranty; the HOD is told';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;
  execute 'set local role authenticated';

  label := 'a unit is registered once';
  begin
    perform public.register_issued_asset(org_a, unit1, room, null, 'SN-9', null, '{}'::jsonb);
    ok := false;
  exception when invalid_parameter_value then ok := true; end;
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  execute 'reset role';
  update public.issued_units set created_at = now() - interval '3 days' where requisition_id = r1;
  perform private.remind_unregistered_assets();
  perform private.remind_unregistered_assets();
  ok := (select count(*) from public.notifications where user_id = u_req and title like 'Still to register:%') = 1;
  label := 'the one still to register is reminded once a day';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  ok := not has_function_privilege('authenticated', 'public.save_requisition(uuid, uuid, text, text, date, jsonb)', 'execute')
    and not has_function_privilege('anon', 'public.register_issued_asset(uuid, uuid, uuid, text, text, date, jsonb)', 'execute')
    and not has_function_privilege('authenticated', 'private.remind_unregistered_assets()', 'execute')
    and private.qty_text(150.50) = '150.5' and private.qty_text(5) = '5';
  label := 'the old save form is retired; quantities read 150.5 and 5';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  raise exception E'\n%RESULT: % passed, % failed', report, passed, failed;
end;
$test$;
