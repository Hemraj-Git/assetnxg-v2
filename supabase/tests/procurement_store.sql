-- AssetNXG v2 · the store (06 §B 5.11, 5.9): store requests (FL7) issued
-- from stock, withdrawn or closed, a requisition for what the store can't
-- give, who sees them; the monthly stock count (FL8) with its reminder,
-- differences and corrections; no direct writes; both modules needed.
--
-- Leaves NOTHING behind. "RESULT: n passed, 0 failed" = good. (21-11-2026: 20 passed.)

do $test$
declare
  org_a uuid := gen_random_uuid(); org_b uuid := gen_random_uuid();
  u_req uuid := gen_random_uuid();   -- faculty in Workshop
  u_hod uuid := gen_random_uuid();   -- head of Workshop
  u_oth uuid := gen_random_uuid();   -- faculty in Library
  u_store uuid := gen_random_uuid(); -- Store In-charge (no department)
  u_adm uuid := gen_random_uuid();   -- Admin
  u_pm uuid := gen_random_uuid();    -- Procurement Manager
  u_b uuid := gen_random_uuid();     -- Store In-charge at another client
  d1 uuid; d2 uuid; cat uuid; sub uuid; sp1 uuid; sp2 uuid; sp3 uuid;
  mr1 uuid; mr2 uuid; mr3 uuid; it1 uuid; it2 uuid; it3 uuid; q uuid; sc uuid;
  v_code text; v_status text; n int; rec record;
  report text := ''; passed int := 0; failed int := 0; ok boolean; label text;
begin
  insert into auth.users (id, email) values
    (u_req, 'req@test.invalid'), (u_hod, 'hod@test.invalid'), (u_oth, 'oth@test.invalid'), (u_store, 'store@test.invalid'),
    (u_adm, 'adm@test.invalid'), (u_pm, 'pm@test.invalid'), (u_b, 'b@test.invalid');
  insert into public.organizations (id, name, short_name, slug) values (org_a, 'Test Org A', 'TOA', 'zz-test-a'), (org_b, 'Test Org B', 'TOB', 'zz-test-b');
  insert into public.memberships (organization_id, user_id, roles) values
    (org_a, u_req, '{faculty}'), (org_a, u_hod, '{faculty}'), (org_a, u_oth, '{faculty}'), (org_a, u_store, '{procurement_executive}'),
    (org_a, u_adm, '{admin}'), (org_a, u_pm, '{procurement_manager}'), (org_b, u_b, '{procurement_executive}');
  insert into public.departments (organization_id, name, head_user_id) values (org_a, 'Workshop', u_hod) returning id into d1;
  insert into public.departments (organization_id, name) values (org_a, 'Library') returning id into d2;
  update public.memberships set department_id = d1 where organization_id = org_a and user_id in (u_req, u_hod);
  update public.memberships set department_id = d2 where organization_id = org_a and user_id = u_oth;
  insert into public.organization_modules (organization_id, module, enabled) values
    (org_a, 'procurement', true), (org_a, 'spares', true), (org_b, 'procurement', true), (org_b, 'spares', true);
  insert into public.categories (organization_id, name) values (org_a, 'Electrical') returning id into cat;
  insert into public.sub_categories (organization_id, category_id, name) values (org_a, cat, 'Consumables') returning id into sub;
  insert into public.spares (organization_id, name, sub_category_id, quantity, unit_cost) values (org_a, 'Fuse 10A', sub, 3, 20) returning id into sp1;
  insert into public.spares (organization_id, name, sub_category_id, quantity) values (org_a, 'Cable tie pack', sub, 10) returning id into sp2;
  insert into public.spares (organization_id, name, sub_category_id, quantity, unit_cost) values (org_a, 'LED bulb', sub, 0, 150) returning id into sp3;

  perform set_config('request.headers', json_build_object('x-org-id', org_a)::text, true);
  execute 'set local role authenticated';

  -- ── Asking the store ────────────────────────────────────────────────────
  perform set_config('request.jwt.claims', json_build_object('sub', u_store, 'role', 'authenticated')::text, true);
  label := 'asking the store needs a department';
  begin perform public.raise_material_request(org_a, 'x', null, jsonb_build_array(jsonb_build_object('spare_id', sp1, 'quantity', '1'))); ok := false;
  exception when invalid_parameter_value then ok := sqlerrm like 'You aren''t in a department%'; end;
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  perform set_config('request.jwt.claims', json_build_object('sub', u_req, 'role', 'authenticated')::text, true);
  label := 'the checks: a spare from this store, a whole number, no item twice';
  ok := true;
  begin perform public.raise_material_request(org_a, 'x', null, jsonb_build_array(jsonb_build_object('spare_id', gen_random_uuid(), 'quantity', '1'))); ok := false;
  exception when invalid_parameter_value then null; end;
  begin perform public.raise_material_request(org_a, 'x', null, jsonb_build_array(jsonb_build_object('spare_id', sp1, 'quantity', '1.5'))); ok := false;
  exception when invalid_parameter_value then null; end;
  begin perform public.raise_material_request(org_a, 'x', null, jsonb_build_array(jsonb_build_object('spare_id', sp1, 'quantity', '1'), jsonb_build_object('spare_id', sp1, 'quantity', '2'))); ok := false;
  exception when invalid_parameter_value then ok := ok and sqlerrm = 'Item 2: it is already on this request.'; end;
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  mr1 := public.raise_material_request(org_a, 'AC repair, Block B', null, jsonb_build_array(
    jsonb_build_object('spare_id', sp1, 'quantity', '5'), jsonb_build_object('spare_id', sp2, 'quantity', '4'), jsonb_build_object('spare_id', sp3, 'quantity', '2')));
  execute 'reset role';
  select code into v_code from public.material_requests where id = mr1;
  select id into it1 from public.material_request_items where request_id = mr1 and spare_id = sp1;
  select id into it2 from public.material_request_items where request_id = mr1 and spare_id = sp2;
  select id into it3 from public.material_request_items where request_id = mr1 and spare_id = sp3;
  ok := v_code = 'MR-' || extract(year from private.org_today(org_a)) || '-0001'
    and exists (select 1 from public.material_requests where id = mr1 and status = 'open' and department_id = d1 and requester_id = u_req)
    and exists (select 1 from public.notifications where user_id = u_store and type = 'material_requested' and ref_id = mr1
                and title = 'Store request: ' || v_code and body like 'Workshop · 3 items · AC repair%')
    and not exists (select 1 from public.notifications where user_id = u_pm and type = 'material_requested');
  label := 'numbered by the database (MR-<year>-0001); the Store In-charge is told';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  -- ── Who sees it ─────────────────────────────────────────────────────────
  execute 'set local role authenticated';
  ok := true;
  foreach q in array array[u_req, u_hod, u_store, u_adm, u_pm] loop
    perform set_config('request.jwt.claims', json_build_object('sub', q, 'role', 'authenticated')::text, true);
    ok := ok and (select count(*) from public.material_requests where id = mr1) = 1 and (select count(*) from public.material_request_items where request_id = mr1) = 3;
  end loop;
  perform set_config('request.jwt.claims', json_build_object('sub', u_oth, 'role', 'authenticated')::text, true);
  ok := ok and (select count(*) from public.material_requests) = 0 and (select count(*) from public.material_request_items) = 0;
  perform set_config('request.jwt.claims', json_build_object('sub', u_b, 'role', 'authenticated')::text, true);
  perform set_config('request.headers', json_build_object('x-org-id', org_b)::text, true);
  ok := ok and (select count(*) from public.material_requests) = 0;
  perform set_config('request.headers', json_build_object('x-org-id', org_a)::text, true);
  label := 'the requester, the head, the store, Admins and the PM see it; other departments and clients don''t';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  -- ── Issuing ─────────────────────────────────────────────────────────────
  perform set_config('request.jwt.claims', json_build_object('sub', u_req, 'role', 'authenticated')::text, true);
  label := 'only the store issues';
  begin perform public.issue_material_request(org_a, mr1, jsonb_build_array(jsonb_build_object('item_id', it2, 'quantity', '1'))); ok := false;
  exception when insufficient_privilege then ok := true; end;
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  perform set_config('request.jwt.claims', json_build_object('sub', u_store, 'role', 'authenticated')::text, true);
  label := 'not more than is in stock, nor more than asked for (and nothing is half-done)';
  ok := true;
  begin perform public.issue_material_request(org_a, mr1, jsonb_build_array(jsonb_build_object('item_id', it2, 'quantity', '4'), jsonb_build_object('item_id', it1, 'quantity', '5'))); ok := false;
  exception when invalid_parameter_value then ok := sqlerrm = 'Line 1 (Fuse 10A): Only 3 in stock.'; end;
  begin perform public.issue_material_request(org_a, mr1, jsonb_build_array(jsonb_build_object('item_id', it2, 'quantity', '5'))); ok := false;
  exception when invalid_parameter_value then ok := ok and sqlerrm = 'Line 2 (Cable tie pack): only 4 still to give.'; end;
  execute 'reset role';
  ok := ok and (select quantity from public.spares where id = sp2) = 10;
  execute 'set local role authenticated';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  v_status := public.issue_material_request(org_a, mr1, jsonb_build_array(jsonb_build_object('item_id', it1, 'quantity', '3'), jsonb_build_object('item_id', it2, 'quantity', '4')));
  execute 'reset role';
  ok := v_status = 'part_issued'
    and (select quantity from public.spares where id = sp1) = 0 and (select quantity from public.spares where id = sp2) = 6
    and exists (select 1 from public.stock_movements where spare_id = sp1 and reason = 'issued' and change = -3 and created_by = u_store and note like v_code || ' · Workshop · AC repair%')
    and (select issued_qty from public.material_request_items where id = it1) = 3
    and exists (select 1 from public.notifications where user_id = u_req and type = 'material_issued' and ref_id = mr1
                and title = 'Part ready at the store: ' || v_code and body = '3 × Fuse 10A, 4 × Cable tie pack');
  label := 'part issued: stock goes down with a movement; the requester is told what to collect';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  -- ── A requisition for what the store can't give ─────────────────────────
  execute 'set local role authenticated';
  label := 'only the requester raises a requisition from it';
  begin perform public.requisition_from_material_request(org_a, mr1); ok := false; exception when insufficient_privilege then ok := true; end;
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  perform set_config('request.jwt.claims', json_build_object('sub', u_req, 'role', 'authenticated')::text, true);
  q := public.requisition_from_material_request(org_a, mr1);
  label := 'a draft requisition for what is short, linked to the spares; only once';
  begin perform public.requisition_from_material_request(org_a, mr1); ok := false;
  exception when invalid_parameter_value then ok := sqlerrm like 'Requisition REQ-% is already raised for it.'; end;
  execute 'reset role';
  ok := ok and exists (select 1 from public.requisitions where id = q and status = 'draft' and requester_id = u_req and department_id = d1
                       and source = 'material_request' and source_id = mr1 and title = 'Store items for ' || v_code and estimated_total = 340)
    and (select count(*) from public.requisition_items where requisition_id = q) = 2
    and exists (select 1 from public.requisition_items where requisition_id = q and spare_id = sp1 and quantity = 2 and est_unit_cost = 20 and description = 'Fuse 10A')
    and exists (select 1 from public.requisition_items where requisition_id = q and spare_id = sp3 and quantity = 2 and est_unit_cost = 150);
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  -- ── Withdraw and close ──────────────────────────────────────────────────
  execute 'set local role authenticated';
  label := 'the requester can''t withdraw it once items are given';
  begin perform public.cancel_material_request(org_a, mr1, 'x'); ok := false; exception when invalid_parameter_value then ok := true; end;
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  mr3 := public.raise_material_request(org_a, 'Spare for the lab', null, jsonb_build_array(jsonb_build_object('spare_id', sp2, 'quantity', '1')));
  perform public.cancel_material_request(org_a, mr3, 'Found one');
  perform set_config('request.jwt.claims', json_build_object('sub', u_store, 'role', 'authenticated')::text, true);
  label := 'withdrawn while open; the store can''t issue it then';
  begin perform public.issue_material_request(org_a, mr3, jsonb_build_array(jsonb_build_object('item_id', (select id from public.material_request_items where request_id = mr3), 'quantity', '1'))); ok := false;
  exception when invalid_parameter_value then ok := true; end;
  execute 'reset role';
  ok := ok and exists (select 1 from public.material_requests where id = mr3 and status = 'cancelled' and closed_note = 'Found one');
  execute 'set local role authenticated';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  label := 'the store closes the rest only with a reason; the requester is told';
  begin perform public.close_material_request(org_a, mr1, ' '); ok := false; exception when invalid_parameter_value then ok := true; end;
  perform public.close_material_request(org_a, mr1, 'Fuses and bulbs not in stock');
  execute 'reset role';
  ok := ok and exists (select 1 from public.material_requests where id = mr1 and status = 'closed' and closed_by = u_store and closed_note = 'Fuses and bulbs not in stock')
    and exists (select 1 from public.notifications where user_id = u_req and type = 'material_issued' and title = 'Closed by the store: ' || v_code);
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', u_req, 'role', 'authenticated')::text, true);
  mr2 := public.raise_material_request(org_a, 'Cable dressing', private.org_today(org_a) + 2, jsonb_build_array(jsonb_build_object('spare_id', sp2, 'quantity', '6')));
  perform set_config('request.jwt.claims', json_build_object('sub', u_store, 'role', 'authenticated')::text, true);
  v_status := public.issue_material_request(org_a, mr2, jsonb_build_array(jsonb_build_object('item_id', (select id from public.material_request_items where request_id = mr2), 'quantity', '6')));
  execute 'reset role';
  ok := v_status = 'closed' and exists (select 1 from public.material_requests where id = mr2 and status = 'closed' and closed_at is not null)
    and (select quantity from public.spares where id = sp2) = 0
    and exists (select 1 from public.notifications where user_id = u_req and type = 'material_issued' and ref_id = mr2 and title like 'Ready at the store: MR-%');
  label := 'everything given closes it by itself';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  -- ── Stock count ─────────────────────────────────────────────────────────
  perform private.remind_stock_counts();
  perform private.remind_stock_counts();
  ok := (select count(*) from public.notifications where user_id = u_store and type = 'stock_count_due') = 1
    and not exists (select 1 from public.notifications where user_id = u_b and type = 'stock_count_due');  -- org_b has no spares
  label := 'the reminder goes to the Store In-charge, once a day';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', u_req, 'role', 'authenticated')::text, true);
  label := 'only the store counts; staff don''t see counts';
  begin perform public.start_stock_count(org_a); ok := false; exception when insufficient_privilege then ok := true; end;
  perform set_config('request.jwt.claims', json_build_object('sub', u_store, 'role', 'authenticated')::text, true);
  sc := public.start_stock_count(org_a);
  perform set_config('request.jwt.claims', json_build_object('sub', u_req, 'role', 'authenticated')::text, true);
  ok := ok and (select count(*) from public.stock_counts) = 0 and (select count(*) from public.stock_count_lines) = 0;
  perform set_config('request.jwt.claims', json_build_object('sub', u_adm, 'role', 'authenticated')::text, true);
  ok := ok and (select count(*) from public.stock_count_lines where count_id = sc) = 3;
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  perform set_config('request.jwt.claims', json_build_object('sub', u_store, 'role', 'authenticated')::text, true);
  label := 'one count a month; finishing needs every item counted and a reason for each difference';
  ok := true;
  begin perform public.start_stock_count(org_a); ok := false; exception when invalid_parameter_value then null; end;
  perform public.save_stock_count(org_a, sc, jsonb_build_array(jsonb_build_object('spare_id', sp1, 'counted', '0'), jsonb_build_object('spare_id', sp2, 'counted', '2')));
  begin perform public.finish_stock_count(org_a, sc); ok := false;
  exception when invalid_parameter_value then ok := ok and sqlerrm = 'Count every item first: 1 not counted yet.'; end;
  perform public.save_stock_count(org_a, sc, jsonb_build_array(jsonb_build_object('spare_id', sp3, 'counted', '0')));
  begin perform public.finish_stock_count(org_a, sc); ok := false;
  exception when invalid_parameter_value then ok := ok and sqlerrm like 'Say why Cable tie pack (INV-%) differs: counted 2, the system has 0.'; end;
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  perform public.save_stock_count(org_a, sc, jsonb_build_array(jsonb_build_object('spare_id', sp2, 'counted', '2', 'reason', 'Found a box in rack 3')));
  n := public.finish_stock_count(org_a, sc);
  execute 'reset role';
  select code into v_code from public.stock_counts where id = sc;
  ok := n = 1 and (select quantity from public.spares where id = sp2) = 2
    and exists (select 1 from public.stock_movements where spare_id = sp2 and reason = 'adjusted' and change = 2 and note = v_code || ': Found a box in rack 3')
    and exists (select 1 from public.stock_count_lines where count_id = sc and spare_id = sp2 and system_qty = 0 and difference = 2)
    and exists (select 1 from public.stock_counts where id = sc and status = 'finished' and differences = 1 and finished_by = u_store and code like 'SC-%-0001')
    and exists (select 1 from public.notifications where user_id = u_pm and type = 'stock_count_finished' and body = '1 item differed and was corrected.')
    and exists (select 1 from public.notifications where user_id = u_adm and type = 'stock_count_finished' and ref_id = sc)
    and not exists (select 1 from public.notifications where user_id = u_store and type = 'stock_count_finished');
  label := 'finished: each difference corrects the stock with a movement; the PM and Admins are told';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  perform private.remind_stock_counts();
  execute 'set local role authenticated';
  label := 'a finished count can''t be changed, and stops the reminders';
  begin perform public.save_stock_count(org_a, sc, jsonb_build_array(jsonb_build_object('spare_id', sp1, 'counted', '9'))); ok := false;
  exception when invalid_parameter_value then ok := true; end;
  execute 'reset role';
  ok := ok and (select count(*) from public.notifications where user_id = u_store and type = 'stock_count_due') = 1;
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  -- ── No direct writes; both modules ──────────────────────────────────────
  execute 'set local role authenticated';
  label := 'store requests and counts can''t be written directly';
  ok := true;
  begin update public.material_requests set status = 'open' where id = mr1; ok := false; exception when insufficient_privilege then null; end;
  begin update public.material_request_items set issued_qty = 0 where request_id = mr1; ok := false; exception when insufficient_privilege then null; end;
  begin update public.stock_count_lines set counted = 1 where count_id = sc; ok := false; exception when insufficient_privilege then null; end;
  begin insert into public.material_requests (organization_id, department_id, purpose) values (org_a, d1, 'x'); ok := false; exception when insufficient_privilege then null; end;
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  execute 'reset role';
  update public.organization_modules set enabled = false where organization_id = org_a and module = 'spares';
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', u_req, 'role', 'authenticated')::text, true);
  label := 'without the spares module there are no store requests';
  begin perform public.raise_material_request(org_a, 'x', null, jsonb_build_array(jsonb_build_object('spare_id', sp1, 'quantity', '1'))); ok := false;
  exception when insufficient_privilege then ok := true; end;
  ok := ok and (select count(*) from public.material_requests) = 0;
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;
  execute 'reset role';

  raise exception E'\n%RESULT: % passed, % failed', report, passed, failed;
end;
$test$;
