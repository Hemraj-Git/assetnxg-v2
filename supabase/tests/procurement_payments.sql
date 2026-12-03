-- AssetNXG v2 · procurement payments (owner, 01-12-2026): the payment
-- schedule, payment requests and their approval, what Accounts pays, the
-- separation of duties, who sees what, reversals, and closing the PO.
--
-- Leaves NOTHING behind. "RESULT: n passed, 0 failed" = good.

do $test$
declare
  org_a uuid := gen_random_uuid(); org_b uuid := gen_random_uuid();
  u_req uuid := gen_random_uuid(); u_hod uuid := gen_random_uuid(); u_ex uuid := gen_random_uuid(); u_pm uuid := gen_random_uuid();
  u_dean uuid := gen_random_uuid(); u_dir uuid := gen_random_uuid(); u_acc uuid := gen_random_uuid(); u_acc2 uuid := gen_random_uuid();
  u_far uuid := gen_random_uuid(); u_admin uuid := gen_random_uuid(); u_other uuid := gen_random_uuid();
  d_ws uuid; d_lib uuid; v1 uuid; cat uuid; sub uuid; r1 uuid; i1 uuid; q1 uuid; po uuid; po_i uuid; g1 uuid; gi uuid;
  t1 uuid; t2 uuid; t3 uuid; pay1 uuid; pay2 uuid; pay3 uuid; a uuid; pm1 uuid; n int; v text; v_status text; x numeric;
  r2 uuid; i2 uuid; q2 uuid; po2 uuid; t4 uuid; pay4 uuid;
  report text := ''; passed int := 0; failed int := 0; ok boolean; label text;
begin
  insert into auth.users (id, email) values (u_req, 'req@test.invalid'), (u_hod, 'hod@test.invalid'), (u_ex, 'ex@test.invalid'), (u_pm, 'pm@test.invalid'),
    (u_dean, 'dean@test.invalid'), (u_dir, 'dir@test.invalid'), (u_acc, 'acc@test.invalid'), (u_acc2, 'acc2@test.invalid'),
    (u_far, 'far@test.invalid'), (u_admin, 'adm@test.invalid'), (u_other, 'other@test.invalid');
  insert into public.organizations (id, name, short_name, slug) values (org_a, 'Test Org A', 'TOA', 'zz-test-a'), (org_b, 'Test Org B', 'TOB', 'zz-test-b');
  insert into public.memberships (organization_id, user_id, roles) values
    (org_a, u_req, '{faculty}'), (org_a, u_hod, '{faculty}'), (org_a, u_ex, '{procurement_executive}'), (org_a, u_pm, '{procurement_manager}'),
    (org_a, u_dean, '{dean}'), (org_a, u_dir, '{director}'), (org_a, u_acc, '{accounts}'), (org_a, u_acc2, '{accounts}'),
    (org_a, u_far, '{faculty}'), (org_a, u_admin, '{admin}'), (org_b, u_other, '{accounts}');
  insert into public.departments (organization_id, name, head_user_id) values (org_a, 'Workshop', u_hod) returning id into d_ws;
  insert into public.departments (organization_id, name) values (org_a, 'Library') returning id into d_lib;
  update public.memberships set department_id = d_ws where organization_id = org_a and user_id in (u_req, u_hod);
  update public.memberships set department_id = d_lib where organization_id = org_a and user_id = u_far;
  insert into public.organization_modules (organization_id, module, enabled) values
    (org_a, 'procurement', true), (org_a, 'spares', true), (org_b, 'procurement', true);
  insert into public.vendors (organization_id, name) values (org_a, 'Alpha Tools') returning id into v1;
  insert into public.categories (organization_id, name) values (org_a, 'Tools') returning id into cat;
  insert into public.sub_categories (organization_id, category_id, name) values (org_a, cat, 'Power tools') returning id into sub;
  update public.procurement_settings set min_quotes = 1 where organization_id = org_a;
  update public.approval_steps set active = false where organization_id = org_a and stage in ('spend', 'po');

  ok := (select string_agg(s.label, ' → ' order by s.position) from public.approval_steps s where s.organization_id = org_a and s.stage = 'payment' and s.active) = 'Dean → Director';
  label := 'a new client gets the payment steps: Dean → Director, for every amount';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  perform set_config('request.headers', json_build_object('x-org-id', org_a)::text, true);
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', u_req, 'role', 'authenticated')::text, true);
  r1 := public.save_requisition(org_a, null, 'goods', 'Drill', null, null, '[{"description":"Drill","quantity":"1","item_type":"consumable","est_unit_cost":"1000"}]'::jsonb);
  select id into i1 from public.requisition_items where requisition_id = r1;
  perform public.submit_requisition(org_a, r1);
  perform set_config('request.jwt.claims', json_build_object('sub', u_hod, 'role', 'authenticated')::text, true);
  perform public.decide_approval(org_a, (select y.id from public.approvals y where y.entity_id = r1 and y.status = 'pending'), 'approve', null);
  perform set_config('request.jwt.claims', json_build_object('sub', u_ex, 'role', 'authenticated')::text, true);
  q1 := public.save_quotation(org_a, null, r1, v1, null, null, null, 5, null, true, null, jsonb_build_array(jsonb_build_object('requisition_item_id', i1, 'unit_price', '1000.01', 'tax_percent', '0')));
  perform public.send_quotations_to_hod(org_a, r1);
  perform set_config('request.jwt.claims', json_build_object('sub', u_hod, 'role', 'authenticated')::text, true);
  perform public.choose_quotation(org_a, q1, 'Only one');
  perform set_config('request.jwt.claims', json_build_object('sub', u_pm, 'role', 'authenticated')::text, true);
  po := public.create_purchase_order(org_a, r1);
  select id into po_i from public.po_items where po_id = po;

  -- ── 1. The schedule ───────────────────────────────────────────────────────
  ok := (select count(*) from public.po_payment_parts where po_id = po) = 1 and (select amount from public.po_payment_parts where po_id = po) = 1000.01
    and (select count(*) from public.payment_plan_templates where organization_id = org_a) = 3;
  label := 'a new PO starts from the default plan (100% after receipt); three plans to choose from';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  label := '99% and 101% are refused, and so are no parts, 11 parts and a part of 0%';
  ok := true;
  begin perform public.set_po_payment_parts(org_a, po, '[{"label":"A","percent":50,"due":"advance"},{"label":"B","percent":49,"due":"after_receipt"}]'); ok := false;
  exception when invalid_parameter_value then ok := ok and sqlerrm like '%99%%100%'; end;
  begin perform public.set_po_payment_parts(org_a, po, '[{"label":"A","percent":50,"due":"advance"},{"label":"B","percent":51,"due":"after_receipt"}]'); ok := false; exception when invalid_parameter_value then null; end;
  begin perform public.set_po_payment_parts(org_a, po, '[]'); ok := false; exception when invalid_parameter_value then null; end;
  begin perform public.set_po_payment_parts(org_a, po, (select jsonb_agg(jsonb_build_object('label', 'P' || g, 'percent', case when g = 11 then 10 else 9 end, 'due', 'advance')) from generate_series(1, 11) g)); ok := false; exception when invalid_parameter_value then null; end;
  begin perform public.set_po_payment_parts(org_a, po, '[{"label":"A","percent":0,"due":"advance"},{"label":"B","percent":100,"due":"advance"}]'); ok := false; exception when invalid_parameter_value then null; end;
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  label := 'a date that doesn''t exist, and "on a date" without one, are refused';
  ok := true;
  begin perform public.set_po_payment_parts(org_a, po, '[{"label":"A","percent":100,"due":"on_date","date":"2026-02-31"}]'); ok := false; exception when invalid_parameter_value then null; end;
  begin perform public.set_po_payment_parts(org_a, po, '[{"label":"A","percent":100,"due":"on_date"}]'); ok := false; exception when invalid_parameter_value then null; end;
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  perform set_config('request.jwt.claims', json_build_object('sub', u_ex, 'role', 'authenticated')::text, true);
  label := 'only the Procurement Manager sets it';
  begin perform public.set_po_payment_parts(org_a, po, '[{"label":"A","percent":100,"due":"advance"}]'); ok := false; exception when insufficient_privilege then ok := true; end;
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  perform set_config('request.jwt.claims', json_build_object('sub', u_pm, 'role', 'authenticated')::text, true);
  perform public.set_po_payment_parts(org_a, po, '[{"label":"Advance","percent":33.33,"due":"advance","days":0},{"label":"On delivery","percent":33.33,"due":"on_delivery","days":0},{"label":"Balance","percent":33.34,"due":"after_receipt","days":15}]');
  select id into t1 from public.po_payment_parts where po_id = po and position = 1;
  select id into t2 from public.po_payment_parts where po_id = po and position = 2;
  select id into t3 from public.po_payment_parts where po_id = po and position = 3;
  ok := (select sum(amount) from public.po_payment_parts where po_id = po) = 1000.01
    and (select amount from public.po_payment_parts where id = t1) = 333.30
    and (select amount from public.po_payment_parts where id = t3) = 333.41;
  label := 'three parts: each rounded, the last takes the difference, adding up to the total';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  execute 'reset role';
  delete from public.po_payment_parts where po_id = po and position = 3;
  execute 'set local role authenticated';
  label := 'a PO without a complete schedule doesn''t go to Accounts';
  begin perform public.submit_purchase_order(org_a, po); ok := false; exception when invalid_parameter_value then ok := sqlerrm like '%payment schedule%'; end;
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;
  perform public.set_po_payment_parts(org_a, po, '[{"label":"Advance","percent":30,"due":"advance","days":0},{"label":"On delivery","percent":40,"due":"on_delivery","days":0},{"label":"Balance","percent":30,"due":"after_receipt","days":15}]');
  select id into t1 from public.po_payment_parts where po_id = po and position = 1;
  select id into t2 from public.po_payment_parts where po_id = po and position = 2;
  select id into t3 from public.po_payment_parts where po_id = po and position = 3;
  perform public.submit_purchase_order(org_a, po);
  label := 'once it has gone to Accounts the schedule is fixed';
  begin perform public.set_po_payment_parts(org_a, po, '[{"label":"A","percent":100,"due":"advance"}]'); ok := false; exception when invalid_parameter_value then ok := true; end;
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  -- ── 2. Asking for a payment ───────────────────────────────────────────────
  label := 'nothing is asked for before the PO goes to the vendor';
  begin perform public.request_payment(org_a, po, t1, 300, null, null, null); ok := false; exception when invalid_parameter_value then ok := true; end;
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', u_ex, 'role', 'authenticated')::text, true);
  perform public.issue_purchase_order(org_a, po, 'a@alpha.invalid');
  label := 'the Executive doesn''t ask for payments';
  begin perform public.request_payment(org_a, po, t1, 300, null, null, null); ok := false; exception when insufficient_privilege then ok := true; end;
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', u_pm, 'role', 'authenticated')::text, true);
  label := 'a part that isn''t due is refused (on delivery; after receipt)';
  ok := true;
  begin perform public.request_payment(org_a, po, t2, 100, null, null, null); ok := false; exception when invalid_parameter_value then ok := ok and sqlerrm like '%isn''t due yet%'; end;
  begin perform public.request_payment(org_a, po, t3, 100, null, null, null); ok := false; exception when invalid_parameter_value then ok := ok and sqlerrm like '%isn''t due yet%'; end;
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  label := 'never more than the part: 300.01 of 300.00, or 200 and then 101';
  ok := true;
  begin perform public.request_payment(org_a, po, t1, 300.01, null, null, null); ok := false; exception when invalid_parameter_value then null; end;
  begin perform public.request_payment(org_a, po, t1, 0, null, null, null); ok := false; exception when invalid_parameter_value then null; end;
  begin perform public.request_payment(org_a, po, t1, 10.005, null, null, null); ok := false; exception when invalid_parameter_value then null; end;
  pay1 := public.request_payment(org_a, po, t1, 200, 'Vendor needs the advance', 'PI-77', private.org_today(org_a));
  begin perform public.request_payment(org_a, po, t1, 101, null, null, null); ok := false; exception when invalid_parameter_value then null; end;
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  execute 'reset role';
  ok := (select code from public.payment_requests where id = pay1) = 'PAY-' || extract(year from private.org_today(org_a)) || '-0001'
    and exists (select 1 from public.approvals where entity_table = 'payment_requests' and entity_id = pay1 and stage = 'payment' and status = 'pending' and roles = '{dean}' and amount = 200)
    and exists (select 1 from public.notifications where user_id = u_dean and type = 'approval_requested' and ref_table = 'payment_requests' and ref_id = pay1)
    and not exists (select 1 from public.notifications where user_id = u_dir and ref_id = pay1);
  label := 'PAY-… from the database; the Dean is asked first, the Director not yet';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  -- ── 3. Approval and the separation of duties ──────────────────────────────
  select id into a from public.approvals where entity_id = pay1 and status = 'pending';
  perform set_config('request.jwt.claims', '{}', true); -- nobody signed in: no one may change their own role
  update public.memberships set roles = '{procurement_manager,dean}' where organization_id = org_a and user_id = u_pm;
  update public.memberships set roles = '{faculty,dean}' where organization_id = org_a and user_id = u_req;
  execute 'set local role authenticated';
  ok := true;
  perform set_config('request.jwt.claims', json_build_object('sub', u_pm, 'role', 'authenticated')::text, true);
  begin perform public.decide_approval(org_a, a, 'approve', null); ok := false; exception when insufficient_privilege then ok := ok and sqlerrm like 'You asked for this payment%'; end;
  ok := ok and not exists (select 1 from public.my_pending_approvals(org_a) m where m.approval_id = a);
  perform set_config('request.jwt.claims', json_build_object('sub', u_req, 'role', 'authenticated')::text, true);
  begin perform public.decide_approval(org_a, a, 'approve', null); ok := false; exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claims', json_build_object('sub', u_dir, 'role', 'authenticated')::text, true);
  begin perform public.decide_approval(org_a, a, 'approve', null); ok := false; exception when insufficient_privilege then null; end;
  execute 'reset role';
  perform set_config('request.jwt.claims', '{}', true); -- nobody signed in: no one may change their own role
  update public.memberships set roles = '{procurement_manager}' where organization_id = org_a and user_id = u_pm;
  update public.memberships set roles = '{faculty}' where organization_id = org_a and user_id = u_req;
  label := 'not by whoever asked for it, nor the requester, even as Dean; nor the Director out of turn';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;
  execute 'set local role authenticated';

  perform set_config('request.jwt.claims', json_build_object('sub', u_dean, 'role', 'authenticated')::text, true);
  perform public.decide_approval(org_a, a, 'send_back', 'Attach the proforma');
  execute 'reset role';
  ok := (select status from public.payment_requests where id = pay1) = 'sent_back'
    and exists (select 1 from public.notifications where user_id = u_pm and title like 'Payment sent back:%')
    and not exists (select 1 from public.approvals where entity_id = pay1 and status in ('pending', 'waiting'));
  label := 'the Dean sends it back to the Manager, with the reason';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;
  execute 'set local role authenticated';

  perform set_config('request.jwt.claims', json_build_object('sub', u_acc, 'role', 'authenticated')::text, true);
  label := 'Accounts can''t pay what isn''t approved';
  begin perform public.record_payment(org_a, pay1, private.org_today(org_a), 'neft_rtgs', 'UTR1', 100, 0, null); ok := false; exception when invalid_parameter_value then ok := true; end;
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  perform set_config('request.jwt.claims', json_build_object('sub', u_pm, 'role', 'authenticated')::text, true);
  perform public.resubmit_payment(org_a, pay1, 300, 'Proforma attached', 'PI-77', private.org_today(org_a));
  perform set_config('request.jwt.claims', json_build_object('sub', u_dean, 'role', 'authenticated')::text, true);
  perform public.decide_approval(org_a, (select y.id from public.approvals y where y.entity_id = pay1 and y.status = 'pending'), 'approve', null);
  execute 'reset role';
  ok := (select round from public.payment_requests where id = pay1) = 2 and (select status from public.payment_requests where id = pay1) = 'pending_approval'
    and exists (select 1 from public.approvals where entity_id = pay1 and round = 2 and status = 'pending' and roles = '{director}');
  label := 'changed (to 300) and sent again: the Dean approves round 2, then it is with the Director';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', u_dir, 'role', 'authenticated')::text, true);
  perform public.decide_approval(org_a, (select y.id from public.approvals y where y.entity_id = pay1 and y.status = 'pending'), 'approve', null);
  execute 'reset role';
  ok := (select status from public.payment_requests where id = pay1) = 'approved'
    and exists (select 1 from public.notifications where user_id = u_acc and title like 'To pay:%')
    and (select count(*) from public.payment_events where payment_request_id = pay1) = 5
    and not exists (select 1 from public.requisition_events where requisition_id = r1 and kind like 'approval_%' and ref_id in (select y.id from public.approvals y where y.entity_id = pay1));
  label := 'approved: Accounts is told; every step is in the payment''s history, none in the requisition''s';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  -- ── 4. Paying ─────────────────────────────────────────────────────────────
  perform set_config('request.jwt.claims', '{}', true); -- nobody signed in: no one may change their own role
  update public.memberships set roles = '{accounts,director}' where organization_id = org_a and user_id = u_dir;
  update public.memberships set roles = '{procurement_manager,accounts}' where organization_id = org_a and user_id = u_pm;
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', u_dir, 'role', 'authenticated')::text, true);
  ok := true;
  begin perform public.record_payment(org_a, pay1, private.org_today(org_a), 'neft_rtgs', 'UTR1', 100, 0, null); ok := false; exception when insufficient_privilege then ok := ok and sqlerrm like 'You approved%'; end;
  perform set_config('request.jwt.claims', json_build_object('sub', u_pm, 'role', 'authenticated')::text, true);
  begin perform public.record_payment(org_a, pay1, private.org_today(org_a), 'neft_rtgs', 'UTR1', 100, 0, null); ok := false; exception when insufficient_privilege then ok := ok and sqlerrm like 'You asked%'; end;
  execute 'reset role';
  perform set_config('request.jwt.claims', '{}', true); -- nobody signed in: no one may change their own role
  update public.memberships set roles = '{director}' where organization_id = org_a and user_id = u_dir;
  update public.memberships set roles = '{procurement_manager}' where organization_id = org_a and user_id = u_pm;
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', u_ex, 'role', 'authenticated')::text, true);
  begin perform public.record_payment(org_a, pay1, private.org_today(org_a), 'neft_rtgs', 'UTR1', 100, 0, null); ok := false; exception when insufficient_privilege then null; end;
  label := 'not recorded by who approved it, who asked for it, or anyone outside Accounts';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  perform set_config('request.jwt.claims', json_build_object('sub', u_acc, 'role', 'authenticated')::text, true);
  label := 'refused: a future day, no reference, TDS above the amount, more than is left';
  ok := true;
  begin perform public.record_payment(org_a, pay1, private.org_today(org_a) + 1, 'neft_rtgs', 'UTR1', 100, 0, null); ok := false; exception when invalid_parameter_value then null; end;
  begin perform public.record_payment(org_a, pay1, private.org_today(org_a), 'neft_rtgs', ' ', 100, 0, null); ok := false; exception when invalid_parameter_value then null; end;
  begin perform public.record_payment(org_a, pay1, private.org_today(org_a), 'neft_rtgs', 'UTR1', 100, 101, null); ok := false; exception when invalid_parameter_value then null; end;
  begin perform public.record_payment(org_a, pay1, private.org_today(org_a), 'neft_rtgs', 'UTR1', 300.01, 0, null); ok := false; exception when invalid_parameter_value then null; end;
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  v := public.record_payment(org_a, pay1, private.org_today(org_a), 'neft_rtgs', 'UTR-001', 100, 2, null);
  ok := v = 'part_paid' and exists (select 1 from public.po_payments where payment_request_id = pay1 and net = 98 and tds = 2);
  begin perform public.record_payment(org_a, pay1, private.org_today(org_a), 'cheque', 'CHQ-9', 201, 0, null); ok := false; exception when invalid_parameter_value then null; end;
  v := public.record_payment(org_a, pay1, private.org_today(org_a), 'cheque', 'CHQ-9', 200, 0, null);
  ok := ok and v = 'paid';
  label := 'paid in two payments (the first with TDS: net 98), never more than the amount';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  perform set_config('request.jwt.claims', json_build_object('sub', u_pm, 'role', 'authenticated')::text, true);
  ok := true;
  begin perform public.cancel_purchase_order(org_a, po, 'Changed our mind'); ok := false; exception when invalid_parameter_value then ok := ok and sqlerrm like 'Money has been paid%'; end;
  begin perform public.cancel_payment_request(org_a, pay1, 'Mistake'); ok := false; exception when invalid_parameter_value then null; end;
  label := 'a PO with money paid can''t be cancelled, nor can a paid request';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  select id into pm1 from public.po_payments where payment_request_id = pay1 and reference = 'CHQ-9';
  ok := true;
  begin perform public.reverse_payment(org_a, pm1, 'Cheque bounced'); ok := false; exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claims', json_build_object('sub', u_acc2, 'role', 'authenticated')::text, true);
  begin perform public.reverse_payment(org_a, pm1, '  '); ok := false; exception when invalid_parameter_value then null; end;
  v := public.reverse_payment(org_a, pm1, 'Cheque bounced');
  ok := ok and v = 'part_paid' and (select count(*) from public.po_payments where payment_request_id = pay1) = 3;
  begin perform public.reverse_payment(org_a, pm1, 'Again'); ok := false; exception when invalid_parameter_value then null; end;
  v := public.record_payment(org_a, pay1, private.org_today(org_a), 'neft_rtgs', 'UTR-002', 200, 0, null);
  ok := ok and v = 'paid';
  label := 'a reversal (Accounts, with a reason, once) keeps the row and opens the amount again';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  label := 'nothing is changed or deleted directly by anyone';
  ok := true;
  begin delete from public.po_payments where payment_request_id = pay1; ok := false; exception when insufficient_privilege then null; end;
  begin update public.payment_requests set status = 'paid' where id = pay1; ok := false; exception when insufficient_privilege then null; end;
  begin insert into public.po_payment_parts (organization_id, po_id, position, label, percent, amount, due) values (org_a, po, 9, 'x', 1, 1, 'advance'); ok := false; exception when insufficient_privilege then null; end;
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  -- ── 5. Who sees payments ──────────────────────────────────────────────────
  ok := true;
  foreach a in array array[u_ex, u_pm, u_dean, u_dir, u_acc, u_admin] loop
    perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
    ok := ok and (select count(*) from public.payment_requests) = 1 and (select count(*) from public.po_payments) = 4
      and (select count(*) from public.po_payment_parts where po_id = po) = 3 and (select count(*) from public.payment_events) > 0
      and (select count(*) from public.po_payment_schedule(org_a, po)) = 3;
  end loop;
  foreach a in array array[u_req, u_hod, u_far] loop
    perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
    ok := ok and (select count(*) from public.payment_requests) = 0 and (select count(*) from public.po_payments) = 0
      and (select count(*) from public.po_payment_parts) = 0 and (select count(*) from public.payment_events) = 0
      and (select count(*) from public.approvals where entity_table = 'payment_requests') = 0
      and (select count(*) from public.payment_plan_templates) = 0 and (select count(*) from public.po_payment_schedule(org_a, po)) = 0;
  end loop;
  perform set_config('request.headers', json_build_object('x-org-id', org_b)::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', u_other, 'role', 'authenticated')::text, true);
  ok := ok and (select count(*) from public.payment_requests) = 0 and (select count(*) from public.po_payment_parts) = 0 and (select count(*) from public.po_payments) = 0;
  begin perform public.record_payment(org_a, pay1, current_date, 'cash', null, 1, 0, null); ok := false; exception when insufficient_privilege or invalid_parameter_value then null; end;
  perform set_config('request.headers', json_build_object('x-org-id', org_a)::text, true);
  label := 'the payment roles and Admins see payments; the requester, the HOD, others and another client don''t';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  perform set_config('request.jwt.claims', json_build_object('sub', u_admin, 'role', 'authenticated')::text, true);
  perform public.set_vendor_bank_details(org_a, v1, 'SBI A/c 1234, IFSC SBIN0001');
  ok := (select details from public.vendor_bank_details where vendor_id = v1) like 'SBI%';
  perform set_config('request.jwt.claims', json_build_object('sub', u_acc, 'role', 'authenticated')::text, true);
  ok := ok and exists (select 1 from public.vendor_bank_details where vendor_id = v1);
  begin perform public.set_vendor_bank_details(org_a, v1, 'Mine'); ok := false; exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claims', json_build_object('sub', u_far, 'role', 'authenticated')::text, true);
  ok := ok and not exists (select 1 from public.vendor_bank_details);
  begin update public.vendors set bank_details = 'x' where id = v1; ok := false; exception when insufficient_privilege then null; end;
  label := 'bank details: set by Admins, read by the payment roles, not by other staff';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  -- ── 6. The other parts, and closing ───────────────────────────────────────
  perform set_config('request.jwt.claims', json_build_object('sub', u_ex, 'role', 'authenticated')::text, true);
  g1 := public.save_goods_receipt(org_a, null, po, private.org_today(org_a), 'DC-1', null,
    jsonb_build_array(jsonb_build_object('po_item_id', po_i, 'received', '1', 'accepted', '1', 'rejected', '0')));
  perform public.sign_off_goods_receipt(org_a, g1);
  execute 'reset role';
  perform private.remind_payments();
  perform private.remind_payments();
  ok := (select count(*) from public.notifications where user_id = u_pm and title like 'Payment to ask for:%' and ref_id = po) = 2;
  label := 'received: the Manager is reminded once a day of each part now due (2)';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;
  execute 'set local role authenticated';

  perform set_config('request.jwt.claims', json_build_object('sub', u_pm, 'role', 'authenticated')::text, true);
  pay2 := public.request_payment(org_a, po, t2, 400, null, null, null);
  perform set_config('request.jwt.claims', json_build_object('sub', u_dean, 'role', 'authenticated')::text, true);
  perform public.decide_approval(org_a, (select y.id from public.approvals y where y.entity_id = pay2 and y.status = 'pending'), 'reject', 'Wrong amount');
  ok := (select status from public.payment_requests where id = pay2) = 'rejected';
  perform set_config('request.jwt.claims', json_build_object('sub', u_pm, 'role', 'authenticated')::text, true);
  pay2 := public.request_payment(org_a, po, t2, 400, null, null, null);
  label := 'a rejected request is closed, and its amount can be asked for again';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', u_dean, 'role', 'authenticated')::text, true);
  perform public.decide_approval(org_a, (select y.id from public.approvals y where y.entity_id = pay2 and y.status = 'pending'), 'approve', null);
  perform set_config('request.jwt.claims', json_build_object('sub', u_dir, 'role', 'authenticated')::text, true);
  perform public.decide_approval(org_a, (select y.id from public.approvals y where y.entity_id = pay2 and y.status = 'pending'), 'approve', null);
  execute 'reset role';
  update public.payment_requests set approved_at = now() - interval '3 days' where id = pay2;
  perform private.remind_payments();
  perform private.remind_payments();
  ok := (select count(*) from public.notifications where user_id = u_acc and title like 'Still to pay:%' and ref_id = pay2) = 1;
  label := 'approved over 2 days ago and unpaid: Accounts is reminded once a day';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', u_acc, 'role', 'authenticated')::text, true);
  perform public.record_payment(org_a, pay2, private.org_today(org_a), 'neft_rtgs', 'UTR-003', 400, 0, null);

  -- Stock it, check the documents, give it: the requisition completes.
  perform set_config('request.jwt.claims', json_build_object('sub', u_ex, 'role', 'authenticated')::text, true);
  select id into gi from public.goods_receipt_items where receipt_id = g1;
  perform public.add_receipt_to_inventory(org_a, g1, jsonb_build_array(jsonb_build_object('receipt_item_id', gi, 'new_item', jsonb_build_object('name', 'Drill', 'sub_category_id', sub))));
  execute 'reset role';
  if to_regclass('public.po_document_checks') is not null then
    execute 'update public.po_document_checks set status = ''received'' where po_id = $1' using po;
  end if;
  execute 'set local role authenticated';
  v_status := public.issue_to_requester(org_a, r1, jsonb_build_array(jsonb_build_object('requisition_item_id', i1, 'quantity', '1')), null);
  ok := v_status = 'completed' and (select status from public.purchase_orders where id = po) = 'received';
  label := 'the requisition completes; the PO stays open, as one part isn''t paid';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  -- Changed steps are respected: the Director's step is switched off.
  execute 'reset role';
  update public.approval_steps s set active = false where s.organization_id = org_a and s.stage = 'payment' and s.label = 'Director';
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', u_pm, 'role', 'authenticated')::text, true);
  select amount into x from public.po_payment_parts where id = t3;
  pay3 := public.request_payment(org_a, po, t3, x, null, 'INV-9', private.org_today(org_a));
  perform set_config('request.jwt.claims', json_build_object('sub', u_dean, 'role', 'authenticated')::text, true);
  perform public.decide_approval(org_a, (select y.id from public.approvals y where y.entity_id = pay3 and y.status = 'pending'), 'approve', null);
  ok := (select status from public.payment_requests where id = pay3) = 'approved';
  label := 'the steps can be changed: with the Director off, the Dean''s approval is enough';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  perform set_config('request.jwt.claims', json_build_object('sub', u_acc, 'role', 'authenticated')::text, true);
  perform public.record_payment(org_a, pay3, private.org_today(org_a), 'cash', null, x, 0, null);
  ok := (select status from public.purchase_orders where id = po) = 'closed'
    and (select sum(case kind when 'payment' then gross else -gross end) from public.po_payments) = 1000.01;
  label := 'the last part paid: the PO closes, and exactly its total has been paid';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  select id into pm1 from public.po_payments where payment_request_id = pay3;
  perform public.reverse_payment(org_a, pm1, 'Entered twice');
  ok := (select status from public.purchase_orders where id = po) = 'received' and (select status from public.payment_requests where id = pay3) = 'approved'
    and (select status from public.requisitions where id = r1) = 'completed';
  label := 'a reversal opens a closed PO again; the requisition stays completed';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  -- ── 7. No steps, cancelling, and a service ────────────────────────────────
  execute 'reset role';
  update public.approval_steps set active = false where organization_id = org_a and stage = 'payment';
  update public.payment_plan_templates set is_default = false where organization_id = org_a;
  update public.payment_plan_templates set is_default = true where organization_id = org_a and name = '30 / 40 / 30';
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', u_req, 'role', 'authenticated')::text, true);
  r2 := public.save_requisition(org_a, null, 'service', 'Deep cleaning', null, null, '[{"description":"Deep clean","quantity":"1","est_unit_cost":"9000"}]'::jsonb);
  select id into i2 from public.requisition_items where requisition_id = r2;
  perform public.submit_requisition(org_a, r2);
  perform set_config('request.jwt.claims', json_build_object('sub', u_hod, 'role', 'authenticated')::text, true);
  perform public.decide_approval(org_a, (select y.id from public.approvals y where y.entity_id = r2 and y.status = 'pending'), 'approve', null);
  perform set_config('request.jwt.claims', json_build_object('sub', u_ex, 'role', 'authenticated')::text, true);
  q2 := public.save_quotation(org_a, null, r2, v1, null, null, null, 5, null, true, null, jsonb_build_array(jsonb_build_object('requisition_item_id', i2, 'unit_price', '9000', 'tax_percent', '0')));
  perform public.send_quotations_to_hod(org_a, r2);
  perform set_config('request.jwt.claims', json_build_object('sub', u_hod, 'role', 'authenticated')::text, true);
  perform public.choose_quotation(org_a, q2, 'Only one');
  perform set_config('request.jwt.claims', json_build_object('sub', u_pm, 'role', 'authenticated')::text, true);
  po2 := public.create_purchase_order(org_a, r2);
  ok := (select string_agg(due, ',' order by position) from public.po_payment_parts where po_id = po2) = 'advance,after_receipt,after_receipt';
  begin perform public.set_po_payment_parts(org_a, po2, '[{"label":"A","percent":100,"due":"on_delivery"}]'); ok := false; exception when invalid_parameter_value then null; end;
  label := 'a service has no dispatch or delivery: the plan becomes "after the work is accepted"';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  perform public.submit_purchase_order(org_a, po2);
  perform public.issue_purchase_order(org_a, po2, 'a@alpha.invalid');
  select id into t4 from public.po_payment_parts where po_id = po2 and position = 1;
  pay4 := public.request_payment(org_a, po2, t4, 2700, null, null, null);
  ok := (select status from public.payment_requests where id = pay4) = 'approved';
  label := 'with every payment step off, a request goes straight to Accounts';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  perform public.cancel_purchase_order(org_a, po2, 'The vendor withdrew');
  ok := (select status from public.payment_requests where id = pay4) = 'cancelled' and (select status from public.purchase_orders where id = po2) = 'cancelled';
  label := 'cancelling an unpaid PO cancels its open payment requests';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  execute 'reset role';
  ok := not has_function_privilege('anon', 'public.record_payment(uuid, uuid, date, text, text, numeric, numeric, text)', 'execute')
    and not has_function_privilege('anon', 'public.request_payment(uuid, uuid, uuid, numeric, text, text, date)', 'execute')
    and not has_function_privilege('authenticated', 'private.remind_payments()', 'execute')
    and not has_function_privilege('authenticated', 'private.log_payment_event(uuid, text, text, numeric)', 'execute')
    and not has_function_privilege('authenticated', 'private.refresh_payment_status(uuid)', 'execute')
    and exists (select 1 from cron.job where jobname = 'payment-reminders');
  label := 'signed-out people can''t call any of it; the helpers aren''t callable; the reminder is scheduled';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  raise exception E'\n%RESULT: % passed, % failed', report, passed, failed;
end;
$test$;
