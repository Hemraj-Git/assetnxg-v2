-- AssetNXG v2 · designations (owner, 26-11-2026): each client's list of job
-- titles, one (optional) per membership.
--
-- Leaves NOTHING behind (ends by raising the report, which rolls everything
-- back). It has a DELETE (removing a designation), so run it in the SQL
-- editor; the Supabase MCP tool refuses deletes. "RESULT: n passed, 0 failed" = good.

do $test$
declare
  org_a uuid := gen_random_uuid();
  org_b uuid := gen_random_uuid();
  u_admin uuid := gen_random_uuid();
  u_tech uuid := gen_random_uuid();
  u_admin_b uuid := gen_random_uuid();
  t1 uuid; t2 uuid; tb uuid; n int; v text;
  report text := ''; passed int := 0; failed int := 0; ok boolean; label text;
begin
  insert into auth.users (id, email) values (u_admin, 'admin@test.invalid'), (u_tech, 'tech@test.invalid'), (u_admin_b, 'adminb@test.invalid');
  insert into public.organizations (id, name, short_name, slug) values (org_a, 'Test Org A', 'TOA', 'zz-test-a'), (org_b, 'Test Org B', 'TOB', 'zz-test-b');
  insert into public.memberships (organization_id, user_id, roles) values
    (org_a, u_admin, '{admin}'), (org_a, u_tech, '{technician}'), (org_b, u_admin_b, '{admin}');

  -- ── An Admin keeps the list ───────────────────────────────────────────────
  perform set_config('request.headers', json_build_object('x-org-id', org_a)::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', u_admin, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';

  insert into public.designations (organization_id, name) values (org_a, '  Assistant   Professor ') returning id, name into t1, v;
  ok := v = 'Assistant Professor';
  label := 'an Admin adds a designation; spaces are tidied';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  label := 'the same name twice is refused, whatever the case';
  begin insert into public.designations (organization_id, name) values (org_a, 'assistant professor'); ok := false;
  exception when unique_violation then ok := true; end;
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  label := 'a blank or over-long name is refused';
  ok := true;
  begin insert into public.designations (organization_id, name) values (org_a, '   '); ok := false; exception when check_violation then null; end;
  begin insert into public.designations (organization_id, name) values (org_a, repeat('x', 81)); ok := false; exception when check_violation then null; end;
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  insert into public.designations (organization_id, name) values (org_a, 'Lab Technician') returning id into t2;
  update public.memberships set designation_id = t2 where organization_id = org_a and user_id = u_tech;
  get diagnostics n = row_count;
  ok := n = 1 and (select designation_id from public.memberships where organization_id = org_a and user_id = u_tech) = t2;
  label := 'an Admin gives a person a designation';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  update public.memberships set designation_id = t1 where organization_id = org_a and user_id = u_admin;
  get diagnostics n = row_count;
  ok := n = 1;
  label := 'an Admin can set their own designation (only roles are locked for yourself)';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  update public.designations set name = 'Laboratory Technician' where id = t2;
  ok := (select name from public.designations where id = t2) = 'Laboratory Technician';
  label := 'renaming keeps the people who have it';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;
  execute 'reset role';

  -- ── Staff read, don't write ───────────────────────────────────────────────
  perform set_config('request.jwt.claims', json_build_object('sub', u_tech, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  select count(*) into n from public.designations;
  ok := n = 2;
  label := 'staff see their client''s list';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  label := 'staff can''t add to the list or change their own designation';
  ok := true;
  begin insert into public.designations (organization_id, name) values (org_a, 'Chief'); ok := false; exception when insufficient_privilege then null; end;
  update public.memberships set designation_id = t1 where organization_id = org_a and user_id = u_tech;
  get diagnostics n = row_count;
  ok := ok and n = 0;
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;
  execute 'reset role';

  -- ── Other clients ─────────────────────────────────────────────────────────
  perform set_config('request.headers', json_build_object('x-org-id', org_b)::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', u_admin_b, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  select count(*) into n from public.designations where organization_id = org_a;
  ok := n = 0;
  label := 'another client''s Admin sees none of A''s list';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  insert into public.designations (organization_id, name) values (org_b, 'Assistant Professor') returning id into tb;
  ok := tb is not null;
  label := 'each client has its own list (the same name in B is fine)';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  label := 'another client''s Admin can''t add to A''s list';
  begin insert into public.designations (organization_id, name) values (org_a, 'Spy'); ok := false; exception when insufficient_privilege then ok := true; end;
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;
  execute 'reset role';

  label := 'a person can''t have a designation from another client''s list';
  begin update public.memberships set designation_id = tb where organization_id = org_a and user_id = u_tech; ok := false;
  exception when foreign_key_violation then ok := true; end;
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  -- ── Removing one ──────────────────────────────────────────────────────────
  perform set_config('request.headers', json_build_object('x-org-id', org_a)::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', u_admin, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  delete from public.designations where id = t2;
  execute 'reset role';
  ok := (select designation_id from public.memberships where organization_id = org_a and user_id = u_tech) is null
    and (select roles from public.memberships where organization_id = org_a and user_id = u_tech) = '{technician}'
    and (select organization_id from public.memberships where organization_id = org_a and user_id = u_tech) = org_a;
  label := 'deleting a designation leaves its people with none (roles unchanged)';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  select count(*) into n from public.audit_log where organization_id = org_a and table_name = 'designations';
  ok := n >= 4;
  label := 'changes to the list are in the audit log';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  -- ── Signed out ────────────────────────────────────────────────────────────
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  perform set_config('request.headers', '', true);
  execute 'set local role anon';
  label := 'signed-out visitors can''t read designations';
  begin select count(*) into n from public.designations; ok := n = 0; exception when insufficient_privilege then ok := true; end;
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;
  execute 'reset role';

  raise exception E'\n%RESULT: % passed, % failed', report, passed, failed;
end;
$test$;
