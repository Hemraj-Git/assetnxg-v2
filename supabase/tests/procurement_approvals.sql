-- AssetNXG v2 · procurement approvals (06 §B 5.1, 5.5): the SoMS template,
-- the need stage (HOD → Procurement Manager), who may decide, send back,
-- reject, resubmit, the head-of-own-department rule, stand-ins, "nobody can
-- approve", withdraw, reminders, numbering, who sees a requisition.
--
-- Leaves NOTHING behind. "RESULT: n passed, 0 failed" = good. (19-11-2026: 22 passed.)

do $test$
declare
  org_a uuid := gen_random_uuid(); org_b uuid := gen_random_uuid();
  u_req uuid := gen_random_uuid();  -- faculty in Marine Engineering
  u_h1 uuid := gen_random_uuid();   -- head of Marine Engineering, also a Procurement Manager
  u_h2 uuid := gen_random_uuid();   -- head of Academics (above)
  u_pm uuid := gen_random_uuid();   -- Procurement Manager
  u_ex uuid := gen_random_uuid();   -- Procurement Executive
  u_acc uuid := gen_random_uuid();  -- Accounts
  u_adm uuid := gen_random_uuid();  -- Admin
  u_oth uuid := gen_random_uuid();  -- faculty in Library
  u_d1 uuid := gen_random_uuid();   -- stands in for the Marine Engineering head
  u_b uuid := gen_random_uuid();    -- Procurement Manager at another client
  d_acad uuid; d_marine uuid; d_lib uuid;
  q1 uuid; q2 uuid; q3 uuid; q4 uuid; q5 uuid;
  ap1 uuid; ap2 uuid;
  v_status public.requisition_status;
  v_code text;
  n int; rec record;
  report text := ''; passed int := 0; failed int := 0; ok boolean; label text;
begin
  insert into auth.users (id, email) values
    (u_req, 'req@test.invalid'), (u_h1, 'h1@test.invalid'), (u_h2, 'h2@test.invalid'), (u_pm, 'pm@test.invalid'),
    (u_ex, 'ex@test.invalid'), (u_acc, 'acc@test.invalid'), (u_adm, 'adm@test.invalid'), (u_oth, 'oth@test.invalid'),
    (u_d1, 'd1@test.invalid'), (u_b, 'b@test.invalid');
  update public.profiles set full_name = 'Ravi Kumar' where id = u_req;
  update public.profiles set full_name = 'Meera Iyer' where id = u_h1;
  update public.profiles set full_name = 'Arun Das' where id = u_h2;
  insert into public.organizations (id, name, short_name, slug) values (org_a, 'Test Org A', 'TOA', 'zz-test-a'), (org_b, 'Test Org B', 'TOB', 'zz-test-b');
  insert into public.memberships (organization_id, user_id, roles) values
    (org_a, u_req, '{faculty}'), (org_a, u_h1, '{faculty,procurement_manager}'), (org_a, u_h2, '{faculty}'),
    (org_a, u_pm, '{procurement_manager}'), (org_a, u_ex, '{procurement_executive}'), (org_a, u_acc, '{accounts}'),
    (org_a, u_adm, '{admin}'), (org_a, u_oth, '{faculty}'), (org_a, u_d1, '{faculty}'), (org_b, u_b, '{procurement_manager}');
  insert into public.departments (organization_id, name, head_user_id) values (org_a, 'Academics', u_h2) returning id into d_acad;
  insert into public.departments (organization_id, name, parent_id, head_user_id) values (org_a, 'Marine Engineering', d_acad, u_h1) returning id into d_marine;
  insert into public.departments (organization_id, name) values (org_a, 'Library') returning id into d_lib;
  update public.memberships set department_id = d_marine where organization_id = org_a and user_id in (u_req, u_h1);
  update public.memberships set department_id = d_acad where organization_id = org_a and user_id = u_h2;
  update public.memberships set department_id = d_lib where organization_id = org_a and user_id = u_oth;

  -- ── The template ────────────────────────────────────────────────────────
  insert into public.organization_modules (organization_id, module, enabled) values (org_a, 'procurement', true), (org_b, 'procurement', true);
  select count(*) into n from public.approval_steps where organization_id = org_a;
  ok := n = 5 and exists (select 1 from public.procurement_settings where organization_id = org_a and min_quotes = 2 and one_approval_per_person)
        and exists (select 1 from public.approval_steps where organization_id = org_a and route = 'standard' and stage = 'need' and position = 1 and approver_kind = 'department_head')
        and exists (select 1 from public.approval_steps where organization_id = org_a and route = 'standard' and stage = 'spend' and position = 2 and roles = '{director}' and amount_from is null);
  label := 'switching procurement on sets up the SoMS steps (HOD → PM; Accounts → Director with no lower limit yet; urgent: Dean or Director)';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  insert into public.requisitions (organization_id, department_id, requester_id, title, estimated_total)
  values (org_a, d_marine, u_req, 'Two multimeters', 9000) returning id, code into q1, v_code;
  insert into public.requisition_items (organization_id, requisition_id, line_no, description, quantity, est_unit_cost)
  values (org_a, q1, 1, 'Digital multimeter', 2, 4500);
  ok := v_code = 'REQ-' || extract(year from private.org_today(org_a)) || '-0001';
  label := 'requisitions are numbered by the database (REQ-<year>-0001)';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  -- ── Submit ──────────────────────────────────────────────────────────────
  perform set_config('request.headers', json_build_object('x-org-id', org_a)::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', u_oth, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  label := 'only the requester sends it';
  begin perform public.submit_requisition(org_a, q1); ok := false; exception when insufficient_privilege then ok := true; end;
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  perform set_config('request.jwt.claims', json_build_object('sub', u_req, 'role', 'authenticated')::text, true);
  v_status := public.submit_requisition(org_a, q1);
  execute 'reset role';
  select id into ap1 from public.approvals where entity_id = q1 and position = 1;
  select id into ap2 from public.approvals where entity_id = q1 and position = 2;
  ok := v_status = 'submitted'
    and exists (select 1 from public.approvals where id = ap1 and status = 'pending' and assignee_id = u_h1 and route_note = 'Meera Iyer, head of Marine Engineering')
    and exists (select 1 from public.approvals where id = ap2 and status = 'waiting' and roles = '{procurement_manager}' and assignee_id is null)
    and exists (select 1 from public.notifications where user_id = u_h1 and type = 'approval_requested' and ref_id = q1 and title = 'Approval needed: ' || v_code)
    and (select round from public.requisitions where id = q1) = 1;
  label := 'sending it takes a snapshot: the head of the department first (told), then the Procurement Manager';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  -- ── Who sees it ─────────────────────────────────────────────────────────
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', u_req, 'role', 'authenticated')::text, true);
  ok := (select count(*) from public.requisitions where id = q1) = 1 and (select count(*) from public.requisition_items where requisition_id = q1) = 1
        and (select count(*) from public.approvals where entity_id = q1) = 2;
  perform set_config('request.jwt.claims', json_build_object('sub', u_h2, 'role', 'authenticated')::text, true);
  ok := ok and (select count(*) from public.requisitions where id = q1) = 1;
  perform set_config('request.jwt.claims', json_build_object('sub', u_ex, 'role', 'authenticated')::text, true);
  ok := ok and (select count(*) from public.requisitions where id = q1) = 1;
  perform set_config('request.jwt.claims', json_build_object('sub', u_acc, 'role', 'authenticated')::text, true);
  ok := ok and (select count(*) from public.requisitions where id = q1) = 1;
  -- Admins too (owner, 21-11-2026), with the items and approvals.
  perform set_config('request.jwt.claims', json_build_object('sub', u_adm, 'role', 'authenticated')::text, true);
  ok := ok and (select count(*) from public.requisitions where id = q1) = 1 and (select count(*) from public.requisition_items where requisition_id = q1) = 1
        and (select count(*) from public.approvals where entity_id = q1) = 2;
  label := 'the requester, heads above, the Executive, Accounts and Admins see it';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  perform set_config('request.jwt.claims', json_build_object('sub', u_oth, 'role', 'authenticated')::text, true);
  ok := (select count(*) from public.requisitions where id = q1) = 0 and (select count(*) from public.requisition_items where requisition_id = q1) = 0;
  perform set_config('request.jwt.claims', json_build_object('sub', u_b, 'role', 'authenticated')::text, true);
  perform set_config('request.headers', json_build_object('x-org-id', org_b)::text, true);
  ok := ok and (select count(*) from public.requisitions) = 0;
  perform set_config('request.headers', json_build_object('x-org-id', org_a)::text, true);
  label := 'staff of another department and other clients don''t';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  -- ── Deciding ────────────────────────────────────────────────────────────
  label := 'only the person the step is for decides it (the PM can''t take the HOD step)';
  perform set_config('request.jwt.claims', json_build_object('sub', u_pm, 'role', 'authenticated')::text, true);
  begin perform public.decide_approval(org_a, ap1, 'approve', null); ok := false;
  exception when insufficient_privilege then ok := sqlerrm = 'This step is for Meera Iyer.'; end;
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  perform set_config('request.jwt.claims', json_build_object('sub', u_h1, 'role', 'authenticated')::text, true);
  v_status := public.decide_approval(org_a, ap1, 'approve', 'Needed for the lab');
  label := 'the HOD approves; then, having approved, can''t also take the PM step';
  begin perform public.decide_approval(org_a, ap2, 'approve', null); ok := false;
  exception when insufficient_privilege then ok := sqlerrm like 'You approved an earlier step%'; end;
  ok := ok and v_status = 'submitted';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  perform set_config('request.jwt.claims', json_build_object('sub', u_pm, 'role', 'authenticated')::text, true);
  v_status := public.decide_approval(org_a, ap2, 'approve', null);
  execute 'reset role';
  ok := v_status = 'need_approved'
    and exists (select 1 from public.notifications where user_id = u_pm and type = 'approval_requested' and ref_id = q1)
    and exists (select 1 from public.notifications where user_id = u_req and type = 'requisition_approved' and ref_id = q1)
    and exists (select 1 from public.notifications where user_id = u_ex and type = 'requisition_approved' and ref_id = q1 and title = 'To buy: ' || v_code)
    and (select count(*) from public.notifications where user_id = u_h1 and type = 'approval_requested' and ref_id = q1) = 1;
  label := 'the PM (not the HOD who approved step 1) was told when it was their turn; then the requester and the Executive';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  execute 'set local role authenticated';
  label := 'a decided step can''t be decided again';
  begin perform public.decide_approval(org_a, ap2, 'reject', 'x'); ok := false; exception when invalid_parameter_value then ok := true; end;
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;
  execute 'reset role';

  -- ── Send back, resubmit, reject ─────────────────────────────────────────
  insert into public.requisitions (organization_id, department_id, requester_id, title, estimated_total) values (org_a, d_marine, u_req, 'Chairs', 20000) returning id into q2;
  insert into public.requisition_items (organization_id, requisition_id, line_no, description, quantity, est_unit_cost) values (org_a, q2, 1, 'Chair', 10, 2000);
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', u_req, 'role', 'authenticated')::text, true);
  perform public.submit_requisition(org_a, q2);
  select id into ap1 from public.approvals where entity_id = q2 and round = 1 and position = 1;
  perform set_config('request.jwt.claims', json_build_object('sub', u_h1, 'role', 'authenticated')::text, true);
  label := 'sending back needs a reason';
  begin perform public.decide_approval(org_a, ap1, 'send_back', '  '); ok := false; exception when invalid_parameter_value then ok := true; end;
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  v_status := public.decide_approval(org_a, ap1, 'send_back', 'Add the model you want');
  perform set_config('request.jwt.claims', json_build_object('sub', u_req, 'role', 'authenticated')::text, true);
  perform public.submit_requisition(org_a, q2);
  execute 'reset role';
  ok := v_status = 'returned'
    and exists (select 1 from public.approvals where entity_id = q2 and round = 1 and position = 2 and status = 'cancelled')
    and exists (select 1 from public.notifications where user_id = u_req and type = 'approval_returned' and ref_id = q2 and body = 'Meera Iyer: Add the model you want')
    and (select count(*) from public.approvals where entity_id = q2 and round = 2) = 2
    and exists (select 1 from public.approvals where entity_id = q2 and round = 2 and position = 1 and status = 'pending');
  label := 'sent back: the rest is cancelled, the requester is told why; resending starts a fresh round';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  select id into ap1 from public.approvals where entity_id = q2 and round = 2 and position = 1;
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', u_h1, 'role', 'authenticated')::text, true);
  v_status := public.decide_approval(org_a, ap1, 'reject', 'Not in this year''s plan');
  execute 'reset role';
  ok := v_status = 'rejected' and exists (select 1 from public.requisitions where id = q2 and closed_reason = 'Not in this year''s plan' and closed_at is not null)
    and exists (select 1 from public.notifications where user_id = u_req and type = 'approval_rejected' and ref_id = q2);
  label := 'rejected: closed with the reason, the requester told';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  -- ── The head's own request goes up; stand-ins ───────────────────────────
  insert into public.requisitions (organization_id, department_id, requester_id, title) values (org_a, d_marine, u_h1, 'Oscilloscope') returning id into q3;
  insert into public.requisition_items (organization_id, requisition_id, line_no, description, quantity) values (org_a, q3, 1, 'Oscilloscope', 1);
  insert into public.approval_delegations (organization_id, from_user_id, to_user_id, starts_on, ends_on, reason)
  values (org_a, u_h1, u_d1, private.org_today(org_a), private.org_today(org_a) + 5, 'On leave');
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', u_h1, 'role', 'authenticated')::text, true);
  perform public.submit_requisition(org_a, q3);
  execute 'reset role';
  ok := exists (select 1 from public.approvals where entity_id = q3 and position = 1 and assignee_id = u_h2
                and route_note like 'Arun Das, head of Academics, because the requester heads Marine Engineering%');
  label := 'a head''s own request goes to the head above, even while someone stands in for them';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  insert into public.requisitions (organization_id, department_id, requester_id, title) values (org_a, d_marine, u_req, 'Soldering station') returning id into q4;
  insert into public.requisition_items (organization_id, requisition_id, line_no, description, quantity) values (org_a, q4, 1, 'Soldering station', 1);
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', u_req, 'role', 'authenticated')::text, true);
  perform public.submit_requisition(org_a, q4);
  select id into ap1 from public.approvals where entity_id = q4 and position = 1;
  perform set_config('request.jwt.claims', json_build_object('sub', u_d1, 'role', 'authenticated')::text, true);
  ok := (select count(*) from public.requisitions where id = q4) = 1;
  v_status := public.decide_approval(org_a, ap1, 'approve', null);
  execute 'reset role';
  ok := ok and exists (select 1 from public.approvals where id = ap1 and status = 'approved' and decided_by = u_d1)
        and exists (select 1 from public.approvals where id = ap1 and route_note like '%standing in for Meera Iyer%');
  label := 'the stand-in sees and decides the head''s step';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  -- ── Reminders ───────────────────────────────────────────────────────────
  update public.approvals set pending_since = now() - interval '3 days' where entity_id = q4 and status = 'pending';
  perform private.remind_pending_approvals();
  perform private.remind_pending_approvals();
  select count(*) into n from public.notifications where ref_id = q4 and user_id = u_pm and title like 'Still waiting for approval:%';
  ok := n = 1;
  label := 'a step waiting longer than the reminder days is reminded once';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  -- ── Nobody can approve ──────────────────────────────────────────────────
  update public.memberships set roles = '{faculty}' where organization_id = org_a and user_id in (u_pm, u_h1);
  insert into public.requisitions (organization_id, department_id, requester_id, title) values (org_a, d_lib, u_oth, 'Book scanner') returning id into q5;
  insert into public.requisition_items (organization_id, requisition_id, line_no, description, quantity) values (org_a, q5, 1, 'Scanner', 1);
  update public.approval_steps set active = false where organization_id = org_a and approver_kind = 'department_head';
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', u_oth, 'role', 'authenticated')::text, true);
  perform public.submit_requisition(org_a, q5);
  execute 'reset role';
  ok := exists (select 1 from public.approvals where entity_id = q5 and status = 'pending'
                and route_note like '%No one can approve this step yet: nobody else has the role Procurement Manager')
    and exists (select 1 from public.notifications where user_id = u_adm and type = 'approval_requested' and ref_table = 'approval_steps');
  label := 'a step nobody can take says so plainly and tells the Admins (steps switched off are skipped)';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  -- ── Withdraw; no direct writes ──────────────────────────────────────────
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', u_ex, 'role', 'authenticated')::text, true);
  label := 'only the requester withdraws it';
  begin perform public.cancel_requisition(org_a, q4, null); ok := false; exception when insufficient_privilege then ok := true; end;
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  perform set_config('request.jwt.claims', json_build_object('sub', u_req, 'role', 'authenticated')::text, true);
  perform public.cancel_requisition(org_a, q4, 'Found one in the store');
  execute 'reset role';
  ok := exists (select 1 from public.requisitions where id = q4 and status = 'cancelled' and closed_reason = 'Found one in the store')
    and not exists (select 1 from public.approvals where entity_id = q4 and status in ('waiting', 'pending'));
  label := 'withdrawn: its open steps are cancelled';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', u_req, 'role', 'authenticated')::text, true);
  label := 'requisitions, items and approvals can''t be written directly';
  ok := true;
  begin insert into public.requisitions (organization_id, department_id, requester_id, title) values (org_a, d_marine, u_req, 'x'); ok := false; exception when insufficient_privilege then null; end;
  begin update public.approvals set status = 'approved' where entity_id = q5; ok := false; exception when insufficient_privilege then null; end;
  begin update public.requisitions set status = 'approved' where id = q1; ok := false; exception when insufficient_privilege then null; end;
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  label := 'only Admins change "Who approves what"';
  begin
    update public.approval_steps set label = 'x' where organization_id = org_a;
    get diagnostics n = row_count; ok := n = 0;
  exception when insufficient_privilege then ok := true; end;
  perform set_config('request.jwt.claims', json_build_object('sub', u_adm, 'role', 'authenticated')::text, true);
  update public.approval_steps set amount_from = 100000 where organization_id = org_a and stage = 'spend' and position = 2;
  get diagnostics n = row_count;
  ok := ok and n = 1;
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;
  execute 'reset role';

  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  perform set_config('request.headers', '', true);
  execute 'set local role anon';
  label := 'signed-out visitors see nothing and can''t call anything';
  ok := true;
  begin select count(*) into n from public.requisitions; ok := n = 0; exception when insufficient_privilege then null; end;
  begin select count(*) into n from public.approval_steps; ok := ok and n = 0; exception when insufficient_privilege then null; end;
  begin perform public.decide_approval(org_a, ap1, 'approve', null); ok := false; exception when insufficient_privilege then null; end;
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;
  execute 'reset role';

  raise exception E'\n%RESULT: % passed, % failed', report, passed, failed;
end;
$test$;
