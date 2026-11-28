-- AssetNXG v2 · procurement by type (owner, 28-11-2026), part 4: vendor
-- updates between the PO going out and receiving.
--
-- Leaves NOTHING behind. "RESULT: n passed, 0 failed" = good.

do $test$
declare
  org_a uuid := gen_random_uuid();
  u_req uuid := gen_random_uuid(); u_hod uuid := gen_random_uuid(); u_ex uuid := gen_random_uuid(); u_pm uuid := gen_random_uuid(); u_far uuid := gen_random_uuid();
  d_ws uuid; d_lib uuid; v1 uuid; r1 uuid; i1 uuid; q1 uuid; po uuid; n int;
  report text := ''; passed int := 0; failed int := 0; ok boolean; label text;
begin
  insert into auth.users (id, email) values (u_req, 'req@test.invalid'), (u_hod, 'hod@test.invalid'), (u_ex, 'ex@test.invalid'), (u_pm, 'pm@test.invalid'), (u_far, 'far@test.invalid');
  insert into public.organizations (id, name, short_name, slug) values (org_a, 'Test Org A', 'TOA', 'zz-test-a');
  insert into public.memberships (organization_id, user_id, roles) values
    (org_a, u_req, '{faculty}'), (org_a, u_hod, '{faculty}'), (org_a, u_ex, '{procurement_executive}'), (org_a, u_pm, '{procurement_manager}'), (org_a, u_far, '{faculty}');
  insert into public.departments (organization_id, name, head_user_id) values (org_a, 'Workshop', u_hod) returning id into d_ws;
  insert into public.departments (organization_id, name) values (org_a, 'Library') returning id into d_lib;
  update public.memberships set department_id = d_ws where organization_id = org_a and user_id in (u_req, u_hod);
  update public.memberships set department_id = d_lib where organization_id = org_a and user_id = u_far;
  insert into public.organization_modules (organization_id, module, enabled) values (org_a, 'procurement', true), (org_a, 'spares', true);
  insert into public.vendors (organization_id, name) values (org_a, 'Alpha') returning id into v1;
  update public.procurement_settings set min_quotes = 1 where organization_id = org_a;
  update public.approval_steps set active = false where organization_id = org_a and stage in ('spend', 'po');
  perform set_config('request.headers', json_build_object('x-org-id', org_a)::text, true);
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', u_req, 'role', 'authenticated')::text, true);
  r1 := public.save_requisition(org_a, null, 'goods', 'Toner', null, null, '[{"description":"Toner","quantity":"5","item_type":"consumable","est_unit_cost":"2000"}]'::jsonb);
  select id into i1 from public.requisition_items where requisition_id = r1;
  perform public.submit_requisition(org_a, r1);
  perform set_config('request.jwt.claims', json_build_object('sub', u_hod, 'role', 'authenticated')::text, true);
  perform public.decide_approval(org_a, (select x.id from public.approvals x where x.entity_id = r1 and x.status = 'pending'), 'approve', null);
  perform set_config('request.jwt.claims', json_build_object('sub', u_ex, 'role', 'authenticated')::text, true);
  q1 := public.save_quotation(org_a, null, r1, v1, null, null, null, 5, null, true, null, jsonb_build_array(jsonb_build_object('requisition_item_id', i1, 'unit_price', '1900', 'tax_percent', '0')));
  perform public.send_quotations_to_hod(org_a, r1);
  perform set_config('request.jwt.claims', json_build_object('sub', u_hod, 'role', 'authenticated')::text, true);
  perform public.choose_quotation(org_a, q1, 'Only one');
  perform set_config('request.jwt.claims', json_build_object('sub', u_pm, 'role', 'authenticated')::text, true);
  po := public.create_purchase_order(org_a, r1);
  label := 'no updates before the order goes to the vendor';
  begin perform public.add_vendor_update(org_a, po, 'dispatched', null, null, null); ok := false; exception when invalid_parameter_value then ok := true; end;
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;
  perform public.submit_purchase_order(org_a, po);
  perform set_config('request.jwt.claims', json_build_object('sub', u_ex, 'role', 'authenticated')::text, true);
  perform public.issue_purchase_order(org_a, po, 'a@alpha.invalid');

  perform set_config('request.jwt.claims', json_build_object('sub', u_req, 'role', 'authenticated')::text, true);
  label := 'only the Executive or Manager records them';
  begin perform public.add_vendor_update(org_a, po, 'note', 'hi', null, null); ok := false; exception when insufficient_privilege then ok := true; end;
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  perform set_config('request.jwt.claims', json_build_object('sub', u_ex, 'role', 'authenticated')::text, true);
  perform public.add_vendor_update(org_a, po, 'confirmed', null, null, 'SO-7781');
  label := 'a goods order has no "work done"; a new date needs the date';
  ok := true;
  begin perform public.add_vendor_update(org_a, po, 'work_done', null, null, null); ok := false; exception when invalid_parameter_value then null; end;
  begin perform public.add_vendor_update(org_a, po, 'new_date', null, null, null); ok := false; exception when invalid_parameter_value then null; end;
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;
  perform public.add_vendor_update(org_a, po, 'delayed', 'Stock arriving from the factory', private.org_today(org_a) + 5, null);
  execute 'reset role';
  ok := (select status from public.purchase_orders where id = po) = 'acknowledged'
    and (select acknowledgement_ref from public.purchase_orders where id = po) = 'SO-7781'
    and (select expected_on from public.purchase_orders where id = po) = private.org_today(org_a) + 5
    and exists (select 1 from public.notifications where user_id = u_req and title like 'The vendor says it is delayed:%')
    and not exists (select 1 from public.notifications where user_id = u_req and title like 'The vendor confirmed%')
    and (select count(*) from public.requisition_events where requisition_id = r1 and kind in ('vendor_confirmed', 'vendor_delayed')) = 2;
  label := 'confirmed = acknowledged with the ref; delayed moves the expected date; the requester hears about the delay';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  update public.purchase_orders set deliver_by = private.org_today(org_a) - 3 where id = po;
  perform private.remind_overdue_deliveries();
  ok := not exists (select 1 from public.notifications where title like 'Delivery overdue:%' and ref_id = po);
  update public.purchase_orders set expected_on = private.org_today(org_a) - 1 where id = po;
  perform private.remind_overdue_deliveries();
  ok := ok and exists (select 1 from public.notifications where title like 'Delivery overdue:%' and ref_id = po);
  label := 'the overdue reminder follows the vendor''s latest date';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', u_req, 'role', 'authenticated')::text, true);
  select count(*) into n from public.po_vendor_updates where po_id = po;
  ok := n = 2;
  perform set_config('request.jwt.claims', json_build_object('sub', u_far, 'role', 'authenticated')::text, true);
  ok := ok and not exists (select 1 from public.po_vendor_updates where po_id = po);
  label := 'the requester reads the updates; another department doesn''t';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;
  raise exception E'\n%RESULT: % passed, % failed', report, passed, failed;
end;
$test$;
