-- AssetNXG v2 · guest access and requests from the phone: guest_email_allowed,
-- guest_join, field_attach_request_photos, the returning-guest read rule.
-- Rolls back. "RESULT: n passed, 0 failed" = good. (19-11-2026: 6 passed.)

do $test$
declare
  org_a uuid := gen_random_uuid();
  u_staff uuid := gen_random_uuid(); u_g1 uuid := gen_random_uuid(); u_g2 uuid := gen_random_uuid(); u_g3 uuid := gen_random_uuid();
  room_a uuid; r1 uuid; p1 text; p_other text; n int; rec record;
  report text := ''; passed int := 0; failed int := 0; ok boolean; label text;
begin
  insert into auth.users (id, email) values (u_staff, 'ravi@test.invalid');
  insert into auth.users (id, email, is_anonymous) values (u_g1, null, true), (u_g2, null, true), (u_g3, null, true);
  insert into public.organizations (id, name, short_name, slug) values (org_a, 'Test Org A', 'TOA', 'zz-test-a');
  insert into public.organization_modules (organization_id, module, enabled) values (org_a, 'maintenance', true);
  insert into public.memberships (organization_id, user_id, roles) values (org_a, u_staff, '{technician}');
  with c as (insert into public.campuses (organization_id, name) values (org_a, 'Main') returning id),
       b as (insert into public.buildings (organization_id, campus_id, name) select org_a, id, 'Block A' from c returning id)
  insert into public.rooms (organization_id, building_id, name) select org_a, id, 'Lab 204' from b returning id into room_a;

  ok := public.guest_email_allowed('zz-test-a', ' RAVI@test.invalid ') = false and public.guest_email_allowed('zz-test-a', 'visitor@test.invalid') = true
    and not has_function_privilege('anon', 'public.guest_email_allowed(text, text)', 'execute')
    and not has_function_privilege('authenticated', 'public.guest_email_allowed(text, text)', 'execute');
  label := 'a staff email is refused for guest access, any other is fine; nobody outside the database can ask (09-12-2026)';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  perform set_config('request.jwt.claims', json_build_object('sub', u_staff, 'role', 'authenticated', 'is_anonymous', false)::text, true);
  execute 'set local role authenticated';
  label := 'only an anonymous visitor session joins as a guest; staff emails refused';
  ok := true;
  begin perform public.guest_join(org_a, 'Me', 'me@test.invalid', '9876543210'); ok := false; exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claims', json_build_object('sub', u_g1, 'role', 'authenticated', 'is_anonymous', true)::text, true);
  begin perform public.guest_join(org_a, 'Sneaky', 'ravi@test.invalid', '9876543210'); ok := false; exception when invalid_parameter_value then null; end;
  begin perform public.guest_join(org_a, 'No Phone', 'v@test.invalid', '12'); ok := false; exception when invalid_parameter_value then null; end;
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  perform public.guest_join(org_a, ' Priya Shah ', ' Visitor@Test.invalid ', '98765 43210');
  perform set_config('request.headers', json_build_object('x-org-id', org_a)::text, true);
  insert into public.service_requests (organization_id, kind, title, description, room_id) values (org_a, 'maintenance', 'Tap leaking', 'Tap leaking in Lab 204', room_a) returning id into r1;
  execute 'reset role';
  select * into rec from public.service_requests where id = r1;
  ok := rec.requester_role = 'guest' and rec.requester_name = 'Priya Shah' and rec.requester_email = 'visitor@test.invalid'
        and exists (select 1 from public.memberships where user_id = u_g1 and organization_id = org_a and roles = '{guest}');
  label := 'a guest joins with name, email and mobile, and raises a request';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  perform set_config('request.jwt.claims', json_build_object('sub', u_g3, 'role', 'authenticated', 'is_anonymous', true)::text, true);
  perform set_config('assetnxg.guest_join', 'on', true);
  label := 'nobody gives themselves a staff role, even on the guest path';
  begin insert into public.memberships (organization_id, user_id, roles) values (org_a, u_g3, '{admin}'); ok := false;
  exception when insufficient_privilege then ok := true; end;
  perform set_config('assetnxg.guest_join', '', true);
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  p1 := org_a || '/service_requests/' || gen_random_uuid() || '/a.jpg';
  p_other := org_a || '/service_requests/' || gen_random_uuid() || '/b.jpg';
  insert into storage.objects (bucket_id, name, owner_id) values ('evidence', p1, u_g1::text), ('evidence', p_other, u_staff::text);
  perform set_config('request.jwt.claims', json_build_object('sub', u_g1, 'role', 'authenticated', 'is_anonymous', true)::text, true);
  execute 'set local role authenticated';
  label := 'the requester adds their own photos, once';
  ok := true;
  begin perform public.field_attach_request_photos(org_a, r1, array[p_other]); ok := false; exception when invalid_parameter_value then null; end;
  perform public.field_attach_request_photos(org_a, r1, array[p1]);
  ok := ok and (select photo_paths from public.service_requests where id = r1) = array[p1];
  begin perform public.field_attach_request_photos(org_a, r1, array[p1]); ok := false; exception when invalid_parameter_value then null; end;
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  perform set_config('request.jwt.claims', json_build_object('sub', u_g2, 'role', 'authenticated', 'is_anonymous', true)::text, true);
  perform public.guest_join(org_a, '', 'visitor@test.invalid', '9876543210');
  select count(*) into n from public.service_requests where organization_id = org_a;
  ok := n = 1 and (select full_name from public.profiles where id = u_g2) = 'Priya Shah';
  perform set_config('request.jwt.claims', json_build_object('sub', u_g3, 'role', 'authenticated', 'is_anonymous', true)::text, true);
  perform public.guest_join(org_a, 'Other', 'other@test.invalid', '9876543210');
  select count(*) into n from public.service_requests where organization_id = org_a;
  ok := ok and n = 0;
  label := 'a returning guest (same email, name left blank) sees the earlier visit and its name; another guest does not';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  execute 'reset role';
  raise exception E'\n%RESULT: % passed, % failed', report, passed, failed;
end;
$test$;
