-- AssetNXG v2 · a new purchase order's "Deliver to" (audit L15, 08-12-2026):
-- the default from Who approves what, else the client's address from PO
-- terms, else blank; the Procurement Manager can still change it.
--
-- Leaves NOTHING behind. "RESULT: n passed, 0 failed" = good.

do $test$
declare
  org_a uuid := gen_random_uuid();
  u_req uuid := gen_random_uuid(); u_hod uuid := gen_random_uuid(); u_ex uuid := gen_random_uuid(); u_pm uuid := gen_random_uuid();
  d_ws uuid; v1 uuid; r1 uuid; i1 uuid; q1 uuid; po uuid; k int; got text;
  want text[] := array['Stores, Gate 2', 'Main campus, Road 1', null];
  report text := ''; passed int := 0; failed int := 0; ok boolean; label text;
begin
  insert into auth.users (id, email) values (u_req, 'req@test.invalid'), (u_hod, 'hod@test.invalid'), (u_ex, 'ex@test.invalid'), (u_pm, 'pm@test.invalid');
  insert into public.organizations (id, name, short_name, slug) values (org_a, 'Test Org A', 'TOA', 'zz-test-a');
  insert into public.memberships (organization_id, user_id, roles) values
    (org_a, u_req, '{faculty}'), (org_a, u_hod, '{faculty}'), (org_a, u_ex, '{procurement_executive}'), (org_a, u_pm, '{procurement_manager}');
  insert into public.departments (organization_id, name, head_user_id) values (org_a, 'Workshop', u_hod) returning id into d_ws;
  update public.memberships set department_id = d_ws where organization_id = org_a and user_id in (u_req, u_hod);
  insert into public.organization_modules (organization_id, module, enabled) values (org_a, 'procurement', true);
  insert into public.vendors (organization_id, name) values (org_a, 'Alpha Tools') returning id into v1;
  update public.procurement_settings set min_quotes = 1 where organization_id = org_a;
  update public.approval_steps set active = false where organization_id = org_a and stage in ('spend', 'po');

  for k in 1..3 loop
    execute 'reset role';
    update public.procurement_settings
    set po_delivery_address = case k when 1 then 'Stores, Gate 2' when 2 then '  ' else null end,
        org_address = case k when 3 then null else 'Main campus, Road 1' end
    where organization_id = org_a;

    perform set_config('request.headers', json_build_object('x-org-id', org_a)::text, true);
    execute 'set local role authenticated';
    perform set_config('request.jwt.claims', json_build_object('sub', u_req, 'role', 'authenticated')::text, true);
    r1 := public.save_requisition(org_a, null, 'goods', 'Drill ' || k, null, null, '[{"description":"Drill","quantity":"1","item_type":"consumable","est_unit_cost":"1000"}]'::jsonb);
    select id into i1 from public.requisition_items where requisition_id = r1;
    perform public.submit_requisition(org_a, r1);
    perform set_config('request.jwt.claims', json_build_object('sub', u_hod, 'role', 'authenticated')::text, true);
    perform public.decide_approval(org_a, (select y.id from public.approvals y where y.entity_id = r1 and y.status = 'pending'), 'approve', null);
    perform set_config('request.jwt.claims', json_build_object('sub', u_ex, 'role', 'authenticated')::text, true);
    q1 := public.save_quotation(org_a, null, r1, v1, null, null, null, 5, null, true, null, jsonb_build_array(jsonb_build_object('requisition_item_id', i1, 'unit_price', '1000', 'tax_percent', '0')));
    perform public.send_quotations_to_hod(org_a, r1);
    perform set_config('request.jwt.claims', json_build_object('sub', u_hod, 'role', 'authenticated')::text, true);
    perform public.choose_quotation(org_a, q1, 'Only one');
    perform set_config('request.jwt.claims', json_build_object('sub', u_pm, 'role', 'authenticated')::text, true);
    po := public.create_purchase_order(org_a, r1);
    select p.delivery_address into got from public.purchase_orders p where p.id = po;

    ok := got is not distinct from want[k];
    label := case k
      when 1 then 'with a default set, a new PO is delivered to the default'
      when 2 then 'with the default blank, a new PO is delivered to the client''s address from PO terms'
      else 'with neither set, a new PO has no delivery address (the PDF says "As agreed")' end;
    report := report || case when ok then 'PASS ' else 'FAIL ' end || label || coalesce(' [got: ' || got || ']', '') || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;
  end loop;

  -- The Procurement Manager can still change it on the draft.
  perform public.update_purchase_order(org_a, po, null, 'Library back door', null, null);
  ok := (select p.delivery_address from public.purchase_orders p where p.id = po) = 'Library back door';
  label := 'the Procurement Manager can still change it on the draft';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  execute 'reset role';
  ok := not has_function_privilege('authenticated', 'private.po_default_delivery_address()', 'execute')
    and not has_function_privilege('anon', 'private.po_default_delivery_address()', 'execute');
  label := 'the trigger''s function can''t be called directly';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  raise exception E'\n%RESULT: % passed, % failed', report, passed, failed;
end;
$test$;
