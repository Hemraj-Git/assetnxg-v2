-- AssetNXG v2 · save_requisition (06 §B 5.1; migration 20261119175613).
-- Drafts, items replaced on change, the estimate, the checks, who may save.
--
-- Leaves NOTHING behind. "RESULT: n passed, 0 failed" = good. (19-11-2026: 7 passed.)

do $test$
declare
  org_a uuid := gen_random_uuid();
  u_req uuid := gen_random_uuid(); u_oth uuid := gen_random_uuid(); u_nodept uuid := gen_random_uuid();
  d1 uuid; q uuid; n int; v_total numeric;
  report text := ''; passed int := 0; failed int := 0; ok boolean; label text;
begin
  insert into auth.users (id, email) values (u_req, 'req@test.invalid'), (u_oth, 'oth@test.invalid'), (u_nodept, 'nd@test.invalid');
  insert into public.organizations (id, name, short_name, slug) values (org_a, 'Test Org A', 'TOA', 'zz-test-a');
  insert into public.memberships (organization_id, user_id, roles) values (org_a, u_req, '{faculty}'), (org_a, u_oth, '{faculty}'), (org_a, u_nodept, '{faculty}');
  insert into public.departments (organization_id, name) values (org_a, 'Workshop') returning id into d1;
  update public.memberships set department_id = d1 where organization_id = org_a and user_id in (u_req, u_oth);

  perform set_config('request.headers', json_build_object('x-org-id', org_a)::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', u_req, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';

  label := 'without the module nothing is saved';
  begin perform public.save_requisition(org_a, null, 'Drills', null, null, '[{"description":"Drill","quantity":"1"}]'); ok := false;
  exception when insufficient_privilege then ok := true; end;
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;
  execute 'reset role';
  insert into public.organization_modules (organization_id, module, enabled) values (org_a, 'procurement', true);
  execute 'set local role authenticated';

  q := public.save_requisition(org_a, null, '  Drills  ', 'For the workshop', null,
    '[{"description":"Drill","quantity":"2","est_unit_cost":"4500.50","unit":""},{"description":"Bits","specs":"HSS set","quantity":"1.5","est_unit_cost":"0"},{"description":"Gloves","quantity":"3"}]');
  execute 'reset role';
  select estimated_total into v_total from public.requisitions where id = q;
  ok := exists (select 1 from public.requisitions where id = q and title = 'Drills' and status = 'draft' and requester_id = u_req and department_id = d1)
    and (select count(*) from public.requisition_items where requisition_id = q) = 3
    and exists (select 1 from public.requisition_items where requisition_id = q and line_no = 1 and unit = 'nos' and quantity = 2)
    and v_total = 9001.00;
  label := 'a draft is saved in the requester''s department with its items and estimate (unknown cost = 0)';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  execute 'set local role authenticated';
  perform public.save_requisition(org_a, q, 'Drills', null, null, '[{"description":"Cordless drill","quantity":"1","est_unit_cost":"8000"}]');
  execute 'reset role';
  ok := (select count(*) from public.requisition_items where requisition_id = q) = 1
    and exists (select 1 from public.requisitions where id = q and estimated_total = 8000 and justification is null);
  label := 'changing it replaces the items and the estimate';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  execute 'set local role authenticated';
  label := 'the checks: title, at least one item, how many, cost (a blank cost is refused; the app sends 0), a date not passed';
  ok := true;
  begin perform public.save_requisition(org_a, null, ' ', null, null, '[{"description":"x","quantity":"1"}]'); ok := false; exception when invalid_parameter_value then null; end;
  begin perform public.save_requisition(org_a, null, 'X', null, null, '[]'); ok := false; exception when invalid_parameter_value then null; end;
  begin perform public.save_requisition(org_a, null, 'X', null, null, '[{"description":"x","quantity":"0"}]'); ok := false; exception when invalid_parameter_value then null; end;
  begin perform public.save_requisition(org_a, null, 'X', null, null, '[{"description":"x","quantity":"1","est_unit_cost":"abc"}]'); ok := false; exception when invalid_parameter_value then null; end;
  begin perform public.save_requisition(org_a, null, 'X', null, null, '[{"description":"x","quantity":"1","est_unit_cost":""}]'); ok := false; exception when invalid_parameter_value then null; end;
  begin perform public.save_requisition(org_a, null, 'X', null, current_date - 5, '[{"description":"x","quantity":"1"}]'); ok := false; exception when invalid_parameter_value then null; end;
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  perform set_config('request.jwt.claims', json_build_object('sub', u_oth, 'role', 'authenticated')::text, true);
  label := 'only the requester changes it';
  begin perform public.save_requisition(org_a, q, 'Mine now', null, null, '[{"description":"x","quantity":"1"}]'); ok := false;
  exception when insufficient_privilege then ok := true; end;
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  perform set_config('request.jwt.claims', json_build_object('sub', u_nodept, 'role', 'authenticated')::text, true);
  label := 'someone in no department is told to ask an Admin';
  begin perform public.save_requisition(org_a, null, 'X', null, null, '[{"description":"x","quantity":"1"}]'); ok := false;
  exception when invalid_parameter_value then ok := sqlerrm like 'You aren''t in a department yet%'; end;
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  perform set_config('request.jwt.claims', json_build_object('sub', u_req, 'role', 'authenticated')::text, true);
  perform public.submit_requisition(org_a, q);
  label := 'once sent, it can''t be changed';
  begin perform public.save_requisition(org_a, q, 'Drills', null, null, '[{"description":"x","quantity":"1"}]'); ok := false;
  exception when invalid_parameter_value then ok := true; end;
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;
  execute 'reset role';

  raise exception E'\n%RESULT: % passed, % failed', report, passed, failed;
end;
$test$;
