-- AssetNXG v2 · procurement quotations (06 §B 5.4–5.6): recording
-- quotations, totals with tax, one per vendor, choosing one (minimum
-- quotations, a reason), the spend stage by amount, choosing again and
-- changing the chosen price restart it, withdrawing, the urgent route,
-- who sees and who may write.
--
-- Leaves NOTHING behind. "RESULT: n passed, 0 failed" = good. (19-11-2026: 16 passed.)

do $test$
declare
  org_a uuid := gen_random_uuid();
  u_req uuid := gen_random_uuid(); u_head uuid := gen_random_uuid(); u_pm uuid := gen_random_uuid(); u_ex uuid := gen_random_uuid();
  u_acc uuid := gen_random_uuid(); u_dir uuid := gen_random_uuid(); u_dean uuid := gen_random_uuid(); u_oth uuid := gen_random_uuid();
  d1 uuid; d2 uuid; v1 uuid; v2 uuid; v3 uuid;
  q1 uuid; q2 uuid; q3 uuid; i1 uuid; i2 uuid; i3 uuid;
  quo1 uuid; quo2 uuid; quo3 uuid; ap uuid;
  v_status public.requisition_status; v_code text; n int; rec record;
  report text := ''; passed int := 0; failed int := 0; ok boolean; label text;
begin
  insert into auth.users (id, email) values
    (u_req, 'req@test.invalid'), (u_head, 'head@test.invalid'), (u_pm, 'pm@test.invalid'), (u_ex, 'ex@test.invalid'),
    (u_acc, 'acc@test.invalid'), (u_dir, 'dir@test.invalid'), (u_dean, 'dean@test.invalid'), (u_oth, 'oth@test.invalid');
  insert into public.organizations (id, name, short_name, slug) values (org_a, 'Test Org A', 'TOA', 'zz-test-a');
  insert into public.memberships (organization_id, user_id, roles) values
    (org_a, u_req, '{faculty}'), (org_a, u_head, '{faculty}'), (org_a, u_pm, '{procurement_manager}'), (org_a, u_ex, '{procurement_executive}'),
    (org_a, u_acc, '{accounts}'), (org_a, u_dir, '{director}'), (org_a, u_dean, '{dean}'), (org_a, u_oth, '{faculty}');
  insert into public.departments (organization_id, name, head_user_id) values (org_a, 'Workshop', u_head) returning id into d1;
  insert into public.departments (organization_id, name) values (org_a, 'Library') returning id into d2;
  update public.memberships set department_id = d1 where organization_id = org_a and user_id in (u_req, u_head);
  update public.memberships set department_id = d2 where organization_id = org_a and user_id = u_oth;
  insert into public.organization_modules (organization_id, module, enabled) values (org_a, 'procurement', true);
  -- A DoFA limit for the Director: ₹1,00,000.
  update public.approval_steps set amount_from = 100000 where organization_id = org_a and stage = 'spend' and position = 2;
  insert into public.vendors (organization_id, name) values (org_a, 'Alpha Tools') returning id into v1;
  insert into public.vendors (organization_id, name) values (org_a, 'Beta Supplies') returning id into v2;
  insert into public.vendors (organization_id, name) values (org_a, 'Gamma Traders') returning id into v3;

  -- A requisition whose need is approved.
  insert into public.requisitions (organization_id, department_id, requester_id, title, status, round, estimated_total)
  values (org_a, d1, u_req, 'Drills and bits', 'need_approved', 1, 3000) returning id into q1;
  insert into public.requisition_items (organization_id, requisition_id, line_no, description, quantity) values (org_a, q1, 1, 'Drill', 2) returning id into i1;
  insert into public.requisition_items (organization_id, requisition_id, line_no, description, quantity) values (org_a, q1, 2, 'Bits', 1) returning id into i2;

  perform set_config('request.headers', json_build_object('x-org-id', org_a)::text, true);
  execute 'set local role authenticated';

  -- ── Recording quotations ────────────────────────────────────────────────
  perform set_config('request.jwt.claims', json_build_object('sub', u_req, 'role', 'authenticated')::text, true);
  label := 'only the Procurement Executive or Manager records quotations';
  begin perform public.save_quotation(org_a, null, q1, v1, null, null, null, null, null, true, null, '[]'); ok := false;
  exception when insufficient_privilege then ok := true; end;
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  perform set_config('request.jwt.claims', json_build_object('sub', u_ex, 'role', 'authenticated')::text, true);
  quo1 := public.save_quotation(org_a, null, q1, v1, 'AT/77', current_date, current_date + 30, 7, '50% advance', true, null,
    jsonb_build_array(jsonb_build_object('requisition_item_id', i1, 'unit_price', '1000', 'tax_percent', '18'),
                      jsonb_build_object('requisition_item_id', i2, 'unit_price', '500')));
  execute 'reset role';
  select * into rec from public.quotations where id = quo1;
  ok := rec.code = 'QUO-' || extract(year from private.org_today(org_a)) || '-0001' and rec.subtotal = 2500 and rec.tax = 360 and rec.total = 2860
        and (select count(*) from public.quotation_items where quotation_id = quo1) = 2;
  label := 'a quotation is numbered by the database and totalled per line with tax (2 × 1,000 + 18% + 500 = 2,860)';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  execute 'set local role authenticated';
  label := 'every item needs a price; one quotation per vendor';
  ok := true;
  begin perform public.save_quotation(org_a, null, q1, v2, null, null, null, null, null, true, null,
          jsonb_build_array(jsonb_build_object('requisition_item_id', i1, 'unit_price', '900'))); ok := false;
  exception when invalid_parameter_value then ok := sqlerrm = 'Item 2: enter the price per unit.'; end;
  begin perform public.save_quotation(org_a, null, q1, v1, null, null, null, null, null, true, null,
          jsonb_build_array(jsonb_build_object('requisition_item_id', i1, 'unit_price', '1'), jsonb_build_object('requisition_item_id', i2, 'unit_price', '1'))); ok := false;
  exception when invalid_parameter_value then null; end;
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  -- ── Choosing ────────────────────────────────────────────────────────────
  label := 'choosing needs the minimum quotations (2) and a reason';
  ok := true;
  begin perform public.choose_quotation(org_a, quo1, 'Cheapest'); ok := false;
  exception when invalid_parameter_value then ok := sqlerrm = 'Collect at least 2 quotations first (1 so far).'; end;
  quo2 := public.save_quotation(org_a, null, q1, v2, null, null, null, null, null, false, 'Different model',
    jsonb_build_array(jsonb_build_object('requisition_item_id', i1, 'unit_price', '1200'), jsonb_build_object('requisition_item_id', i2, 'unit_price', '600')));
  begin perform public.choose_quotation(org_a, quo1, '  '); ok := false; exception when invalid_parameter_value then null; end;
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  v_status := public.choose_quotation(org_a, quo1, 'Lowest price that meets the specification');
  execute 'reset role';
  ok := v_status = 'spend_pending'
    and exists (select 1 from public.requisitions where id = q1 and chosen_quotation_id = quo1 and chosen_by = u_ex)
    and (select count(*) from public.approvals where entity_id = q1 and stage = 'spend') = 1
    and exists (select 1 from public.approvals where entity_id = q1 and stage = 'spend' and status = 'pending' and roles = '{accounts}' and amount = 2860)
    and exists (select 1 from public.notifications where user_id = u_acc and type = 'approval_requested' and ref_id = q1);
  label := 'choosing starts the spend stage for the amount with tax: Accounts only below the Director''s limit, and told';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  select id into ap from public.approvals where entity_id = q1 and stage = 'spend' and status = 'pending';
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', u_acc, 'role', 'authenticated')::text, true);
  v_status := public.decide_approval(org_a, ap, 'approve', null);
  execute 'reset role';
  ok := v_status = 'approved'
    and exists (select 1 from public.notifications where user_id = u_ex and type = 'requisition_approved' and ref_id = q1 and title like 'Spend approved:%')
    and exists (select 1 from public.notifications where user_id = u_req and type = 'requisition_approved' and ref_id = q1 and title like 'Spend approved:%');
  label := 'Accounts approves: approved, and the Executive and requester are told';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', u_ex, 'role', 'authenticated')::text, true);
  v_status := public.choose_quotation(org_a, quo2, 'Alpha can''t deliver in time');
  execute 'reset role';
  ok := v_status = 'spend_pending'
    and (select count(*) from public.approvals where entity_id = q1 and stage = 'spend' and status = 'cancelled') = 1
    and exists (select 1 from public.approvals where entity_id = q1 and stage = 'spend' and status = 'pending' and amount = 3000);
  label := 'choosing another restarts the spend stage for its amount (the earlier approval no longer counts)';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  execute 'set local role authenticated';
  perform public.save_quotation(org_a, quo2, q1, v2, null, null, null, null, null, true, null,
    jsonb_build_array(jsonb_build_object('requisition_item_id', i1, 'unit_price', '1100'), jsonb_build_object('requisition_item_id', i2, 'unit_price', '600')));
  execute 'reset role';
  ok := exists (select 1 from public.approvals where entity_id = q1 and stage = 'spend' and status = 'pending' and amount = 2800)
    and (select count(*) from public.approvals where entity_id = q1 and stage = 'spend' and status = 'pending') = 1
    and (select count(*) from public.quotation_items where quotation_id = quo2) = 2;
  label := 'changing the chosen quotation''s price restarts the spend stage; lines are updated, not added';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  execute 'set local role authenticated';
  label := 'the chosen quotation can''t be withdrawn; another one can';
  begin perform public.withdraw_quotation(org_a, quo2, null); ok := false; exception when invalid_parameter_value then ok := true; end;
  perform public.withdraw_quotation(org_a, quo1, 'Price no longer valid');
  execute 'reset role';
  ok := ok and exists (select 1 from public.quotations where id = quo1 and status = 'withdrawn' and withdrawn_reason = 'Price no longer valid');
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  -- ── Above the Director's limit ──────────────────────────────────────────
  insert into public.requisitions (organization_id, department_id, requester_id, title, status, round) values (org_a, d1, u_req, 'Lathe', 'need_approved', 1) returning id into q2;
  insert into public.requisition_items (organization_id, requisition_id, line_no, description, quantity) values (org_a, q2, 1, 'Lathe', 1) returning id into i3;
  execute 'set local role authenticated';
  quo3 := public.save_quotation(org_a, null, q2, v1, null, null, null, null, null, true, null, jsonb_build_array(jsonb_build_object('requisition_item_id', i3, 'unit_price', '150000')));
  perform public.save_quotation(org_a, null, q2, v3, null, null, null, null, null, true, null, jsonb_build_array(jsonb_build_object('requisition_item_id', i3, 'unit_price', '170000')));
  perform public.choose_quotation(org_a, quo3, 'Lowest');
  execute 'reset role';
  ok := (select string_agg(a.label, ' → ' order by a.position) from public.approvals a where a.entity_id = q2 and a.stage = 'spend') = 'Accounts → Director (above the DoFA limit)';
  label := 'at ₹1,50,000 the spend goes to Accounts, then the Director';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  -- ── Before the need is approved; who sees ───────────────────────────────
  update public.requisitions set status = 'submitted' where id = q2;
  execute 'set local role authenticated';
  label := 'no quotations before the need is approved';
  begin perform public.save_quotation(org_a, null, q2, v2, null, null, null, null, null, true, null, jsonb_build_array(jsonb_build_object('requisition_item_id', i3, 'unit_price', '1'))); ok := false;
  exception when invalid_parameter_value then ok := true; end;
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  perform set_config('request.jwt.claims', json_build_object('sub', u_req, 'role', 'authenticated')::text, true);
  ok := (select count(*) from public.quotations where requisition_id = q1) = 2 and (select count(*) from public.quotation_items where quotation_id = quo2) = 2;
  perform set_config('request.jwt.claims', json_build_object('sub', u_oth, 'role', 'authenticated')::text, true);
  ok := ok and (select count(*) from public.quotations) = 0 and (select count(*) from public.quotation_items) = 0;
  label := 'the requester sees the quotations; staff of another department don''t';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  label := 'quotations can''t be written directly';
  perform set_config('request.jwt.claims', json_build_object('sub', u_ex, 'role', 'authenticated')::text, true);
  begin update public.quotations set total = 1 where id = quo2; ok := false; exception when insufficient_privilege then ok := true; end;
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;
  execute 'reset role';

  -- ── Urgent ──────────────────────────────────────────────────────────────
  insert into public.requisitions (organization_id, department_id, requester_id, title) values (org_a, d1, u_req, 'Pump seal') returning id into q3;
  insert into public.requisition_items (organization_id, requisition_id, line_no, description, quantity) values (org_a, q3, 1, 'Seal', 1) returning id into i3;
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', u_req, 'role', 'authenticated')::text, true);
  label := 'urgent needs its reasons';
  begin perform public.set_requisition_urgency(org_a, q3, true, 'critical_item', ' '); ok := false; exception when invalid_parameter_value then ok := true; end;
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  perform public.set_requisition_urgency(org_a, q3, true, 'critical_item', 'The fire pump is down');
  perform public.submit_requisition(org_a, q3);
  execute 'reset role';
  select id into ap from public.approvals where entity_id = q3 and stage = 'need' and status = 'pending';
  ok := (select count(*) from public.approvals where entity_id = q3) = 1
    and exists (select 1 from public.approvals where id = ap and roles = '{dean,director}')
    and exists (select 1 from public.notifications where user_id = u_dean and type = 'approval_requested' and ref_id = q3)
    and exists (select 1 from public.notifications where user_id = u_dir and type = 'approval_requested' and ref_id = q3)
    and not exists (select 1 from public.notifications where user_id = u_head and ref_id = q3);
  label := 'an urgent requisition goes straight to the Dean or Director (both told; not the HOD)';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', u_dean, 'role', 'authenticated')::text, true);
  v_status := public.decide_approval(org_a, ap, 'approve', null);
  perform set_config('request.jwt.claims', json_build_object('sub', u_ex, 'role', 'authenticated')::text, true);
  quo3 := public.save_quotation(org_a, null, q3, v3, null, null, null, 1, null, true, null, jsonb_build_array(jsonb_build_object('requisition_item_id', i3, 'unit_price', '4000')));
  v_status := public.choose_quotation(org_a, quo3, 'Only vendor with stock today');
  execute 'reset role';
  ok := v_status = 'approved' and not exists (select 1 from public.approvals where entity_id = q3 and stage = 'spend');
  label := 'urgent: one quotation is enough, and with no urgent spend steps it is approved at once';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  raise exception E'\n%RESULT: % passed, % failed', report, passed, failed;
end;
$test$;
