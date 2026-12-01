-- AssetNXG v2 · procurement (owner, 01-12-2026): the vendor is evaluated on
-- six criteria once the requisition is completed (five on its first: there is
-- no past performance to rate), and the HOD selecting a quotation sees the
-- average. Needs 20261201140000.
--
-- Leaves NOTHING behind. "RESULT: n passed, 0 failed" = good.

do $test$
declare
  org_a uuid := gen_random_uuid(); org_b uuid := gen_random_uuid();
  u_req uuid := gen_random_uuid(); u_hod uuid := gen_random_uuid(); u_ex uuid := gen_random_uuid(); u_pm uuid := gen_random_uuid();
  u_dean uuid := gen_random_uuid(); u_far uuid := gen_random_uuid(); u_admin uuid := gen_random_uuid(); u_other uuid := gen_random_uuid();
  d_ws uuid; v1 uuid; r1 uuid; i1 uuid; q1 uuid; po uuid; c1 uuid; e1 uuid; a uuid; n int;
  v2 uuid; r2 uuid; i2 uuid; q2 uuid; q3 uuid; po2 uuid; c2 uuid; e2 uuid; u_sub uuid := gen_random_uuid();
  good jsonb := '{"quality":5,"price":4,"delivery":4,"support":3,"compliance":5,"past_performance":4}';
  report text := ''; passed int := 0; failed int := 0; ok boolean; label text;
begin
  insert into auth.users (id, email) values (u_req, 'req@test.invalid'), (u_hod, 'hod@test.invalid'), (u_ex, 'ex@test.invalid'), (u_pm, 'pm@test.invalid'),
    (u_dean, 'dean@test.invalid'), (u_far, 'far@test.invalid'), (u_admin, 'adm@test.invalid'), (u_other, 'other@test.invalid'), (u_sub, 'sub@test.invalid');
  insert into public.organizations (id, name, short_name, slug) values (org_a, 'Test Org A', 'TOA', 'zz-test-a'), (org_b, 'Test Org B', 'TOB', 'zz-test-b');
  insert into public.memberships (organization_id, user_id, roles) values
    (org_a, u_req, '{faculty}'), (org_a, u_hod, '{faculty}'), (org_a, u_ex, '{procurement_executive}'), (org_a, u_pm, '{procurement_manager}'),
    (org_a, u_dean, '{dean}'), (org_a, u_far, '{faculty}'), (org_a, u_admin, '{admin}'), (org_a, u_sub, '{faculty}'), (org_b, u_other, '{procurement_manager}');
  insert into public.departments (organization_id, name, head_user_id) values (org_a, 'Workshop', u_hod) returning id into d_ws;
  update public.memberships set department_id = d_ws where organization_id = org_a and user_id in (u_req, u_hod);
  insert into public.organization_modules (organization_id, module, enabled) values (org_a, 'procurement', true), (org_a, 'spares', true), (org_b, 'procurement', true);
  insert into public.vendors (organization_id, name) values (org_a, 'Bright Painters') returning id into v1;
  update public.procurement_settings set min_quotes = 1 where organization_id = org_a;
  update public.approval_steps set active = false where organization_id = org_a and stage in ('spend', 'po');

  perform set_config('request.headers', json_build_object('x-org-id', org_a)::text, true);
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', u_req, 'role', 'authenticated')::text, true);
  r1 := public.save_requisition(org_a, null, 'service', 'Paint the hall', null, null, '[{"description":"Repaint","quantity":"1","est_unit_cost":"9000"}]'::jsonb);
  select id into i1 from public.requisition_items where requisition_id = r1;
  perform public.submit_requisition(org_a, r1);
  perform set_config('request.jwt.claims', json_build_object('sub', u_hod, 'role', 'authenticated')::text, true);
  perform public.decide_approval(org_a, (select x.id from public.approvals x where x.entity_id = r1 and x.status = 'pending'), 'approve', null);
  perform set_config('request.jwt.claims', json_build_object('sub', u_ex, 'role', 'authenticated')::text, true);
  q1 := public.save_quotation(org_a, null, r1, v1, null, null, null, 5, null, true, null, jsonb_build_array(jsonb_build_object('requisition_item_id', i1, 'unit_price', '9000', 'tax_percent', '0')));
  perform public.send_quotations_to_hod(org_a, r1);
  perform set_config('request.jwt.claims', json_build_object('sub', u_hod, 'role', 'authenticated')::text, true);
  perform public.choose_quotation(org_a, q1, 'Only one');
  perform set_config('request.jwt.claims', json_build_object('sub', u_pm, 'role', 'authenticated')::text, true);
  po := public.create_purchase_order(org_a, r1);
  perform public.submit_purchase_order(org_a, po);
  perform set_config('request.jwt.claims', json_build_object('sub', u_ex, 'role', 'authenticated')::text, true);
  perform public.issue_purchase_order(org_a, po, 'a@bright.invalid');

  label := 'not before the requisition is completed';
  begin perform public.save_vendor_evaluation(org_a, po, good, 'Good work'); ok := false; exception when invalid_parameter_value then ok := true; end;
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  c1 := public.ask_service_check(org_a, po);
  perform set_config('request.jwt.claims', json_build_object('sub', u_req, 'role', 'authenticated')::text, true);
  perform public.answer_service_check(org_a, c1, 'done', null, 5);
  perform set_config('request.jwt.claims', json_build_object('sub', u_ex, 'role', 'authenticated')::text, true);
  perform public.confirm_po_document(org_a, d.id, true, null) from (select x.id from public.po_document_checks x where x.po_id = po) d;
  perform public.mark_service_received(org_a, po);
  execute 'reset role';
  ok := (select status from public.requisitions where id = r1) = 'completed'
    and (select count(*) from public.notifications where type = 'procurement_task' and title like 'Evaluate the vendor:%' and user_id in (u_ex, u_pm)) = 2
    and not exists (select 1 from public.notifications where title like 'Evaluate the vendor:%' and user_id not in (u_ex, u_pm));
  label := 'completed: the Executive and the Manager each get a task';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  update public.purchase_orders set evaluation_asked_at = now() - interval '3 days' where id = po;
  perform private.remind_vendor_evaluations();
  perform private.remind_vendor_evaluations();
  ok := (select count(*) from public.notifications where title like 'Still to evaluate:%') = 2;
  label := 'after 2 days both are reminded, once a day';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  -- A second request, quoted by the vendor that has had an order and by a new one.
  insert into public.vendors (organization_id, name) values (org_a, 'New Painters') returning id into v2;
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', u_req, 'role', 'authenticated')::text, true);
  r2 := public.save_requisition(org_a, null, 'service', 'Paint the gate', null, null, '[{"description":"Repaint","quantity":"1","est_unit_cost":"4000"}]'::jsonb);
  select id into i2 from public.requisition_items where requisition_id = r2;
  perform public.submit_requisition(org_a, r2);
  perform set_config('request.jwt.claims', json_build_object('sub', u_hod, 'role', 'authenticated')::text, true);
  perform public.decide_approval(org_a, (select x.id from public.approvals x where x.entity_id = r2 and x.status = 'pending'), 'approve', null);
  perform set_config('request.jwt.claims', json_build_object('sub', u_ex, 'role', 'authenticated')::text, true);
  q2 := public.save_quotation(org_a, null, r2, v1, null, null, null, 5, null, true, null, jsonb_build_array(jsonb_build_object('requisition_item_id', i2, 'unit_price', '4000', 'tax_percent', '0')));
  q3 := public.save_quotation(org_a, null, r2, v2, null, null, null, 5, null, true, null, jsonb_build_array(jsonb_build_object('requisition_item_id', i2, 'unit_price', '3900', 'tax_percent', '0')));
  perform set_config('request.jwt.claims', json_build_object('sub', u_hod, 'role', 'authenticated')::text, true);
  ok := not exists (select 1 from public.vendor_ratings_for_requisition(org_a, r2));
  label := 'the HOD sees no rating before the quotations are sent to select from';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  perform set_config('request.jwt.claims', json_build_object('sub', u_ex, 'role', 'authenticated')::text, true);
  perform public.send_quotations_to_hod(org_a, r2);
  perform set_config('request.jwt.claims', json_build_object('sub', u_hod, 'role', 'authenticated')::text, true);
  ok := (select count(*) from public.vendor_ratings_for_requisition(org_a, r2)) = 2
    and exists (select 1 from public.vendor_ratings_for_requisition(org_a, r2) x where x.vendor_id = v1 and x.average is null and x.rated = 0 and x.orders = 1)
    and exists (select 1 from public.vendor_ratings_for_requisition(org_a, r2) x where x.vendor_id = v2 and x.average is null and x.rated = 0 and x.orders = 0);
  label := 'the HOD selecting: not rated yet (1 order), and a new vendor with no orders; neither has a figure';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  perform set_config('request.jwt.claims', json_build_object('sub', u_ex, 'role', 'authenticated')::text, true);
  ok := exists (select 1 from public.vendor_ratings_for_requisition(org_a, r1) x where x.vendor_id = v1 and x.orders = 0);
  label := 'a requisition''s own order isn''t counted beside its quotations';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  label := 'a rating of 0 or 6, a missing criterion, or no remarks are refused';
  ok := true;
  begin perform public.save_vendor_evaluation(org_a, po, good || '{"price":0}', 'x'); ok := false; exception when invalid_parameter_value then null; end;
  begin perform public.save_vendor_evaluation(org_a, po, good || '{"price":6}', 'x'); ok := false; exception when invalid_parameter_value then null; end;
  begin perform public.save_vendor_evaluation(org_a, po, good || '{"price":4.5}', 'x'); ok := false; exception when invalid_parameter_value then null; end;
  begin perform public.save_vendor_evaluation(org_a, po, good - 'support', 'x'); ok := false; exception when invalid_parameter_value then null; end;
  begin perform public.save_vendor_evaluation(org_a, po, good, '   '); ok := false; exception when invalid_parameter_value then null; end;
  begin perform public.save_vendor_evaluation(org_a, po, null, 'x'); ok := false; exception when invalid_parameter_value then null; end;
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  execute 'reset role';
  update public.memberships set roles = '{faculty,procurement_executive}' where organization_id = org_a and user_id = u_req;
  execute 'set local role authenticated';
  ok := true;
  perform set_config('request.jwt.claims', json_build_object('sub', u_req, 'role', 'authenticated')::text, true);
  begin perform public.save_vendor_evaluation(org_a, po, good, 'Mine'); ok := false; exception when insufficient_privilege then ok := ok and sqlerrm like 'You raised%'; end;
  perform set_config('request.jwt.claims', json_build_object('sub', u_dean, 'role', 'authenticated')::text, true);
  begin perform public.save_vendor_evaluation(org_a, po, good, 'Dean'); ok := false; exception when insufficient_privilege then null; end;
  execute 'reset role';
  update public.memberships set roles = '{faculty}' where organization_id = org_a and user_id = u_req;
  execute 'set local role authenticated';
  label := 'not by the requester (even as an Executive), nor anyone else';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  perform set_config('request.jwt.claims', json_build_object('sub', u_ex, 'role', 'authenticated')::text, true);
  e1 := public.save_vendor_evaluation(org_a, po, good, '  Neat work, on time  ');
  ok := (select average from public.vendor_evaluations where id = e1) = 4.20
    and (select past_performance from public.vendor_evaluations where id = e1) is null and (select remarks from public.vendor_evaluations where id = e1) = 'Neat work, on time'
    and (select vendor_id from public.vendor_evaluations where id = e1) = v1
    and exists (select 1 from public.requisition_events where requisition_id = r1 and kind = 'vendor_evaluated' and summary not like '%4%' and summary not like '%21%');
  begin perform public.save_vendor_evaluation(org_a, po, good || '{"quality":1}', 'Changed'); ok := false; exception when insufficient_privilege then null; end;
  label := 'the Executive evaluates: the first leaves Past Performance out even if given (21 of 25: 4.20); one per PO; the rating isn''t in the requester''s history';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  perform set_config('request.jwt.claims', json_build_object('sub', u_pm, 'role', 'authenticated')::text, true);
  perform public.save_vendor_evaluation(org_a, po, good || '{"quality":1}', 'Paint peeled after a week');
  execute 'reset role';
  ok := (select quality from public.vendor_evaluations where id = e1) = 1 and (select average from public.vendor_evaluations where id = e1) = 3.40
    and (select corrected_by from public.vendor_evaluations where id = e1) = u_pm and (select evaluated_by from public.vendor_evaluations where id = e1) = u_ex
    and (select count(*) from public.audit_log where table_name = 'vendor_evaluations' and record_id = e1 and action = 'update') = 1
    and (select count(*) from public.vendor_evaluations where po_id = po) = 1;
  label := 'the Manager corrects it, and the change is in the audit log';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  insert into public.approval_delegations (organization_id, from_user_id, to_user_id, starts_on, ends_on)
  values (org_a, u_hod, u_sub, private.org_today(org_a), private.org_today(org_a) + 2);
  execute 'set local role authenticated';
  ok := true;
  foreach a in array array[u_hod, u_sub, u_ex, u_pm, u_dean, u_admin] loop
    perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
    ok := ok and exists (select 1 from public.vendor_ratings_for_requisition(org_a, r2) x where x.vendor_id = v1 and x.average = 3.40 and x.rated = 1 and x.orders = 1);
  end loop;
  perform set_config('request.jwt.claims', json_build_object('sub', u_hod, 'role', 'authenticated')::text, true);
  ok := ok and (select count(*) from public.vendor_evaluations) = 0;
  label := 'the HOD, the person acting for them, the procurement roles and Admins see the average; the HOD still can''t read evaluations';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  ok := true;
  foreach a in array array[u_req, u_far] loop
    perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
    ok := ok and not exists (select 1 from public.vendor_ratings_for_requisition(org_a, r2));
  end loop;
  perform set_config('request.headers', json_build_object('x-org-id', org_b)::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', u_other, 'role', 'authenticated')::text, true);
  ok := ok and not exists (select 1 from public.vendor_ratings_for_requisition(org_a, r2)) and not exists (select 1 from public.vendor_ratings_for_requisition(org_b, r2));
  perform set_config('request.headers', json_build_object('x-org-id', org_a)::text, true);
  label := 'the requester, other staff and another client see no rating';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  execute 'reset role';
  delete from public.approval_delegations where organization_id = org_a;
  perform private.remind_vendor_evaluations();
  execute 'set local role authenticated';
  ok := true;
  foreach a in array array[u_ex, u_pm, u_dean, u_admin] loop
    perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
    ok := ok and (select count(*) from public.vendor_evaluations) = 1;
  end loop;
  foreach a in array array[u_req, u_hod, u_far] loop
    perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
    ok := ok and (select count(*) from public.vendor_evaluations) = 0;
  end loop;
  begin update public.vendor_evaluations set quality = 5 where id = e1; ok := false; exception when insufficient_privilege then null; end;
  perform set_config('request.headers', json_build_object('x-org-id', org_b)::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', u_other, 'role', 'authenticated')::text, true);
  ok := ok and (select count(*) from public.vendor_evaluations) = 0;
  begin perform public.save_vendor_evaluation(org_b, po, good, 'x'); ok := false; exception when insufficient_privilege or invalid_parameter_value then null; end;
  label := 'procurement roles and Admins read it; the requester, the HOD, other staff and another client don''t';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  -- The second order: Past Performance is needed now.
  perform set_config('request.headers', json_build_object('x-org-id', org_a)::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', u_hod, 'role', 'authenticated')::text, true);
  perform public.choose_quotation(org_a, q2, 'Known to us');
  perform set_config('request.jwt.claims', json_build_object('sub', u_pm, 'role', 'authenticated')::text, true);
  po2 := public.create_purchase_order(org_a, r2);
  perform public.submit_purchase_order(org_a, po2);
  perform set_config('request.jwt.claims', json_build_object('sub', u_ex, 'role', 'authenticated')::text, true);
  perform public.issue_purchase_order(org_a, po2, 'a@bright.invalid');
  c2 := public.ask_service_check(org_a, po2);
  perform set_config('request.jwt.claims', json_build_object('sub', u_req, 'role', 'authenticated')::text, true);
  perform public.answer_service_check(org_a, c2, 'done', null, 5);
  perform set_config('request.jwt.claims', json_build_object('sub', u_ex, 'role', 'authenticated')::text, true);
  perform public.confirm_po_document(org_a, d.id, true, null) from (select x.id from public.po_document_checks x where x.po_id = po2) d;
  perform public.mark_service_received(org_a, po2);
  ok := true;
  begin perform public.save_vendor_evaluation(org_a, po2, good - 'past_performance', 'x'); ok := false; exception when invalid_parameter_value then ok := ok and sqlerrm like '%Past Performance%'; end;
  begin perform public.save_vendor_evaluation(org_a, po2, good || '{"past_performance":6}', 'x'); ok := false; exception when invalid_parameter_value then null; end;
  e2 := public.save_vendor_evaluation(org_a, po2, good, 'Good again');
  ok := ok and (select average from public.vendor_evaluations where id = e2) = 4.17 and (select past_performance from public.vendor_evaluations where id = e2) = 4;
  label := 'the second evaluation needs Past Performance (25 of 30: 4.17)';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  perform set_config('request.jwt.claims', json_build_object('sub', u_pm, 'role', 'authenticated')::text, true);
  perform public.save_vendor_evaluation(org_a, po, good, 'Corrected again');
  ok := (select past_performance from public.vendor_evaluations where id = e1) is null and (select average from public.vendor_evaluations where id = e1) = 4.20;
  begin perform public.save_vendor_evaluation(org_a, po2, good - 'past_performance', 'x'); ok := false; exception when invalid_parameter_value then null; end;
  label := 'correcting the first still leaves it out, and correcting the second still needs it';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  perform set_config('request.jwt.claims', json_build_object('sub', u_hod, 'role', 'authenticated')::text, true);
  ok := exists (select 1 from public.vendor_ratings_for_requisition(org_a, r2) x where x.vendor_id = v1 and x.average = 4.20 and x.rated = 1 and x.orders = 1);
  label := 'after selecting, the HOD still sees the figures (without this requisition''s own order)';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  execute 'reset role';
  ok := not has_function_privilege('anon', 'public.save_vendor_evaluation(uuid, uuid, jsonb, text)', 'execute')
    and not has_function_privilege('anon', 'public.vendor_ratings_for_requisition(uuid, uuid)', 'execute')
    and not has_function_privilege('authenticated', 'private.remind_vendor_evaluations()', 'execute')
    and exists (select 1 from cron.job where jobname = 'evaluation-reminders');
  label := 'signed-out people can''t call it; the reminder is scheduled';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  raise exception E'\n%RESULT: % passed, % failed', report, passed, failed;
end;
$test$;
