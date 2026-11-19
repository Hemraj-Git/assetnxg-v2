-- AssetNXG v2 · Warranty & AMC reminders: the reminder days setting, the
-- daily job (which contracts, who is told, once per day, again after the
-- end date moves, a missed morning, module off), who reads the log.
--
-- Leaves NOTHING behind. "RESULT: n passed, 0 failed" = good. (19-11-2026: 13 passed.)

do $test$
declare
  org_a     uuid := gen_random_uuid();
  org_b     uuid := gen_random_uuid();
  u_admin   uuid := gen_random_uuid();
  u_tech    uuid := gen_random_uuid();
  u_admin_b uuid := gen_random_uuid();
  room_a uuid; room_b uuid; sub_a uuid; sub_b uuid; vend uuid;
  a1 uuid; a2 uuid; a3 uuid; a4 uuid; a5 uuid; a6 uuid; b1 uuid;
  c1 uuid; c_late uuid;
  today date;
  days int[];
  n int;
  rec record;
  report text := ''; passed int := 0; failed int := 0; ok boolean; label text;
begin
  insert into auth.users (id, email) values
    (u_admin, 'admin@test.invalid'), (u_tech, 'tech@test.invalid'), (u_admin_b, 'adminb@test.invalid');
  insert into public.organizations (id, name, short_name, slug) values
    (org_a, 'Test Org A', 'TOA', 'zz-test-a'), (org_b, 'Test Org B', 'TOB', 'zz-test-b');
  insert into public.organization_modules (organization_id, module, enabled) values (org_a, 'warranty_amc', true);
  insert into public.memberships (organization_id, user_id, roles) values
    (org_a, u_admin, '{admin}'), (org_a, u_tech, '{technician}'), (org_b, u_admin_b, '{admin}');
  today := private.org_today(org_a);

  with c as (insert into public.campuses (organization_id, name) values (org_a, 'Main') returning id),
       b as (insert into public.buildings (organization_id, campus_id, name) select org_a, id, 'Block A' from c returning id)
  insert into public.rooms (organization_id, building_id, name) select org_a, id, 'Room 1' from b returning id into room_a;
  with c as (insert into public.categories (organization_id, name) values (org_a, 'HVAC') returning id)
  insert into public.sub_categories (organization_id, category_id, name) select org_a, id, 'Split AC' from c returning id into sub_a;
  with c as (insert into public.campuses (organization_id, name) values (org_b, 'B') returning id),
       b as (insert into public.buildings (organization_id, campus_id, name) select org_b, id, 'B' from c returning id)
  insert into public.rooms (organization_id, building_id, name) select org_b, id, 'B' from b returning id into room_b;
  with c as (insert into public.categories (organization_id, name) values (org_b, 'HVAC') returning id)
  insert into public.sub_categories (organization_id, category_id, name) select org_b, id, 'B AC' from c returning id into sub_b;
  insert into public.vendors (organization_id, name) values (org_a, 'Cool Air') returning id into vend;
  insert into public.assets (organization_id, name, sub_category_id, room_id, assigned_to) values (org_a, 'AC 1', sub_a, room_a, u_tech) returning id into a1;
  insert into public.assets (organization_id, name, sub_category_id, room_id) values (org_a, 'AC 2', sub_a, room_a) returning id into a2;
  insert into public.assets (organization_id, name, sub_category_id, room_id) values (org_a, 'AC 3', sub_a, room_a) returning id into a3;
  insert into public.assets (organization_id, name, sub_category_id, room_id) values (org_a, 'AC 4', sub_a, room_a) returning id into a4;
  insert into public.assets (organization_id, name, sub_category_id, room_id) values (org_a, 'AC 5', sub_a, room_a) returning id into a5;
  insert into public.assets (organization_id, name, sub_category_id, room_id) values (org_a, 'AC 6', sub_a, room_a) returning id into a6;
  insert into public.assets (organization_id, name, sub_category_id, room_id) values (org_b, 'B AC', sub_b, room_b) returning id into b1;

  -- ── The setting ─────────────────────────────────────────────────────────
  ok := private.contract_reminder_days(org_a) = array[90, 60, 30, 7, 0];
  label := 'reminder days are 90, 60, 30, 7 and 0 until an Admin changes them';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  perform set_config('request.jwt.claims', json_build_object('sub', u_admin, 'role', 'authenticated')::text, true);
  perform set_config('request.headers', json_build_object('x-org-id', org_a)::text, true);
  execute 'set local role authenticated';
  days := public.set_contract_reminder_days(org_a, array[7, 30, 30, 0, null]);
  ok := days = array[30, 7, 0];
  label := 'an Admin sets the days (repeats and blanks dropped, largest first)';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  label := 'days must be 0 to 365, at least one, at most 8';
  ok := true;
  begin perform public.set_contract_reminder_days(org_a, array[400]); ok := false; exception when invalid_parameter_value then null; end;
  begin perform public.set_contract_reminder_days(org_a, array[-1]); ok := false; exception when invalid_parameter_value then null; end;
  begin perform public.set_contract_reminder_days(org_a, '{}'); ok := false; exception when invalid_parameter_value then null; end;
  begin perform public.set_contract_reminder_days(org_a, array[1,2,3,4,5,6,7,8,9]); ok := false; exception when invalid_parameter_value then null; end;
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  -- Contracts (as the Admin).
  insert into public.contracts (organization_id, kind, vendor_id, starts_on, ends_on, asset_ids)
  values (org_a, 'amc', vend, today - 300, today + 20, array[a1, a2]) returning id into c1;
  -- Far off: nothing yet.
  insert into public.contracts (organization_id, kind, starts_on, ends_on, asset_ids) values (org_a, 'warranty', today - 300, today + 200, array[a1]);
  -- Won't be renewed: no reminders.
  insert into public.contracts (organization_id, kind, vendor_id, starts_on, ends_on, asset_ids, not_renewing)
  values (org_a, 'amc', vend, today - 300, today + 5, array[a3], true);
  -- Renewed: the old one gets no reminders, the new one is far off.
  with old as (
    insert into public.contracts (organization_id, kind, starts_on, ends_on, asset_ids) values (org_a, 'warranty', today - 300, today + 3, array[a3]) returning id
  )
  insert into public.contracts (organization_id, kind, starts_on, ends_on, asset_ids, renewed_from_id)
  select org_a, 'warranty', today + 4, today + 400, array[a3], id from old;
  -- Ended 2 days ago (a missed morning) and 5 days ago (too late).
  insert into public.contracts (organization_id, kind, starts_on, ends_on, asset_ids) values (org_a, 'extended_warranty', today - 300, today - 2, array[a4]) returning id into c_late;
  insert into public.contracts (organization_id, kind, starts_on, ends_on, asset_ids) values (org_a, 'extended_warranty', today - 300, today - 5, array[a5]);

  label := 'a technician can''t change the days';
  perform set_config('request.jwt.claims', json_build_object('sub', u_tech, 'role', 'authenticated')::text, true);
  begin perform public.set_contract_reminder_days(org_a, array[10]); ok := false; exception when insufficient_privilege then ok := true; end;
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  -- Client B has the module off and a contract ending in 7 days.
  perform set_config('request.jwt.claims', json_build_object('sub', u_admin_b, 'role', 'authenticated')::text, true);
  perform set_config('request.headers', json_build_object('x-org-id', org_b)::text, true);
  label := 'without the module the days can''t be set';
  begin perform public.set_contract_reminder_days(org_b, array[10]); ok := false; exception when insufficient_privilege then ok := true; end;
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;
  insert into public.contracts (organization_id, kind, starts_on, ends_on, asset_ids) values (org_b, 'warranty', today - 300, today + 7, array[b1]);
  execute 'reset role';

  -- ── The job ─────────────────────────────────────────────────────────────
  perform private.notify_contracts_expiring();
  select count(*) into n from public.contract_reminders where organization_id in (org_a, org_b);
  select * into rec from public.contract_reminders where contract_id = c1;
  ok := n = 2 and rec.days_before = 30 and rec.days_left = 20 and rec.recipients = 2
        and exists (select 1 from public.contract_reminders where contract_id = c_late and days_before = 0 and days_left = -2);
  label := 'the job reminds about the AMC ending in 20 days and the one that ended 2 days ago; not far-off, renewed, not-renewing, 5-days-late or module-off ones';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  select count(*) into n from public.notifications
  where ref_id = c1 and type = 'contract_expiring' and user_id in (u_admin, u_tech)
    and title = 'AMC ends in 20 days'
    and body = 'Cool Air · 2 assets · ends ' || to_char(today + 20, 'DD-MM-YYYY') || '. Renew it or mark it as not renewing.';
  ok := n = 2 and exists (select 1 from public.notifications where ref_id = c_late and user_id = u_admin and title = 'Extended warranty ended 2 days ago' and body like 'From the maker · 1 asset · %')
        and not exists (select 1 from public.notifications where ref_id = c_late and user_id = u_tech);
  label := 'Admins and the covered assets'' assigned people are told, in plain words';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  perform private.notify_contracts_expiring();
  select count(*) into n from public.notifications where ref_id in (c1, c_late) and type = 'contract_expiring';
  ok := n = 3;
  label := 'running again the same day sends nothing more';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  update public.contracts set ends_on = today + 6 where id = c1;
  perform private.notify_contracts_expiring();
  ok := exists (select 1 from public.contract_reminders where contract_id = c1 and ends_on = today + 6 and days_before = 7)
        and exists (select 1 from public.notifications where ref_id = c1 and user_id = u_admin and title = 'AMC ends in 6 days');
  label := 'moving the end date starts the reminders again for the new date';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  -- ── Who reads the log ───────────────────────────────────────────────────
  perform set_config('request.jwt.claims', json_build_object('sub', u_admin, 'role', 'authenticated')::text, true);
  perform set_config('request.headers', json_build_object('x-org-id', org_a)::text, true);
  execute 'set local role authenticated';
  select count(*) into n from public.contract_reminders;
  ok := n = 3;
  label := 'an Admin sees their client''s reminder log';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  label := 'nobody writes the log by hand';
  begin
    insert into public.contract_reminders (organization_id, contract_id, ends_on, days_before, days_left) values (org_a, c1, today, 1, 1);
    ok := false;
  exception when insufficient_privilege then ok := true; end;
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  perform set_config('request.jwt.claims', json_build_object('sub', u_tech, 'role', 'authenticated')::text, true);
  select count(*) into n from public.contract_reminders;
  ok := n = 0;
  perform set_config('request.jwt.claims', json_build_object('sub', u_admin_b, 'role', 'authenticated')::text, true);
  perform set_config('request.headers', json_build_object('x-org-id', org_b)::text, true);
  select count(*) into n from public.contract_reminders;
  ok := ok and n = 0;
  label := 'technicians and other clients see none of it';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;
  execute 'reset role';

  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  perform set_config('request.headers', '', true);
  execute 'set local role anon';
  label := 'signed-out visitors can''t read the log or set the days';
  ok := true;
  begin select count(*) into n from public.contract_reminders; ok := n = 0; exception when insufficient_privilege then null; end;
  begin perform public.set_contract_reminder_days(org_a, array[10]); ok := false; exception when insufficient_privilege then null; end;
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;
  execute 'reset role';

  raise exception E'\n%RESULT: % passed, % failed', report, passed, failed;
end;
$test$;
