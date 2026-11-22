-- AssetNXG v2 · temporary passwords (owner, 22-11-2026): an Admin marks a
-- pending member; others can't; someone who set their own password can't be
-- marked; support logins can't; each person clears only their own flag;
-- the flags can't be changed directly. Leaves NOTHING behind.
-- (22-11-2026: 5 passed.)

do $test$
declare
  org_a uuid := gen_random_uuid(); org_b uuid := gen_random_uuid();
  u_adm uuid := gen_random_uuid(); u_new uuid := gen_random_uuid(); u_old uuid := gen_random_uuid();
  u_staff uuid := gen_random_uuid(); u_badm uuid := gen_random_uuid(); u_sup uuid := gen_random_uuid();
  report text := ''; passed int := 0; failed int := 0; ok boolean; label text;
begin
  insert into auth.users (id, email) values
    (u_adm, 'adm@test.invalid'), (u_new, 'new@test.invalid'), (u_old, 'old@test.invalid'),
    (u_staff, 'staff@test.invalid'), (u_badm, 'badm@test.invalid'), (u_sup, 'help@assetnxg.app');
  insert into public.organizations (id, name, short_name, slug) values (org_a, 'Test Org A', 'TOA', 'zz-test-a'), (org_b, 'Test Org B', 'TOB', 'zz-test-b');
  insert into public.memberships (organization_id, user_id, roles) values
    (org_a, u_adm, '{admin}'), (org_a, u_new, '{faculty}'), (org_a, u_old, '{faculty}'), (org_a, u_staff, '{faculty}'), (org_b, u_badm, '{admin}');
  insert into public.memberships (organization_id, user_id, roles, support_access) values (org_a, u_sup, '{admin}', true);
  update public.profiles set first_signed_in_at = now() where id in (u_adm, u_old, u_staff, u_badm);

  execute 'set local role authenticated';
  perform set_config('request.headers', json_build_object('x-org-id', org_a)::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', u_adm, 'role', 'authenticated')::text, true);
  perform public.mark_temp_password(org_a, u_new);
  execute 'reset role';
  ok := exists (select 1 from public.profiles where id = u_new and must_set_password
                and temp_password_until between now() + interval '6 days 23 hours' and now() + interval '7 days 1 minute');
  label := 'an Admin marks a member who has not signed in: must set a password, for 7 days';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  execute 'set local role authenticated';
  label := 'someone who set their own password, or a support login, can''t be marked';
  ok := true;
  begin perform public.mark_temp_password(org_a, u_old); ok := false; exception when invalid_parameter_value then null; end;
  begin perform public.mark_temp_password(org_a, u_sup); ok := false; exception when insufficient_privilege then null; end;
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  label := 'a non-Admin, or another client''s Admin, can''t mark anyone';
  ok := true;
  perform set_config('request.jwt.claims', json_build_object('sub', u_staff, 'role', 'authenticated')::text, true);
  begin perform public.mark_temp_password(org_a, u_new); ok := false; exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claims', json_build_object('sub', u_badm, 'role', 'authenticated')::text, true);
  perform set_config('request.headers', json_build_object('x-org-id', org_b)::text, true);
  begin perform public.mark_temp_password(org_a, u_new); ok := false; exception when insufficient_privilege then null; end;
  perform set_config('request.headers', json_build_object('x-org-id', org_a)::text, true);
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  label := 'nobody changes the flags directly';
  perform set_config('request.jwt.claims', json_build_object('sub', u_new, 'role', 'authenticated')::text, true);
  begin update public.profiles set must_set_password = false where id = u_new; ok := false; exception when insufficient_privilege then ok := true; end;
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  perform set_config('request.jwt.claims', json_build_object('sub', u_staff, 'role', 'authenticated')::text, true);
  perform public.password_set();
  perform set_config('request.jwt.claims', json_build_object('sub', u_new, 'role', 'authenticated')::text, true);
  execute 'reset role';
  ok := exists (select 1 from public.profiles where id = u_new and must_set_password);
  execute 'set local role authenticated';
  perform public.password_set();
  execute 'reset role';
  ok := ok and exists (select 1 from public.profiles where id = u_new and not must_set_password and temp_password_until is null);
  label := 'each person clears only their own flag once they set a password';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  raise exception E'\n%RESULT: % passed, % failed', report, passed, failed;
end;
$test$;
