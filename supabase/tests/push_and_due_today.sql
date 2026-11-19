-- AssetNXG v2 · Web Push registration, push queue, morning "due today".
-- Run in the Supabase SQL editor (or the MCP tool). Rolls back.
-- "RESULT: n passed, 0 failed" = good.

do $test$
declare
  org_a     uuid := gen_random_uuid();
  u_admin   uuid := gen_random_uuid();
  u_tech    uuid := gen_random_uuid();
  u_insp    uuid := gen_random_uuid();
  u_other   uuid := gen_random_uuid();
  room_a    uuid;
  sub_a     uuid;
  a1        uuid;
  a2        uuid;
  j1        uuid;
  today     date;
  ep        text := 'https://fcm.googleapis.com/fcm/send/test-' || gen_random_uuid();
  k87       text := repeat('A', 87);
  k22       text := repeat('B', 22);
  rec       record;
  n         int;
  before_q  bigint;
  report    text := '';
  passed    int := 0;
  failed    int := 0;
  ok        boolean;
  label     text;
begin
  insert into auth.users (id, email) values
    (u_admin, 'admin@test.invalid'), (u_tech, 'tech@test.invalid'), (u_insp, 'insp@test.invalid'), (u_other, 'other@test.invalid');
  insert into public.organizations (id, name, short_name, slug) values (org_a, 'Test Org A', 'TOA', 'zz-test-a');
  insert into public.organization_modules (organization_id, module, enabled) values
    (org_a, 'maintenance', true), (org_a, 'inspections', true);
  insert into public.memberships (organization_id, user_id, roles) values
    (org_a, u_admin, '{admin}'), (org_a, u_tech, '{technician}'), (org_a, u_insp, '{technician}'), (org_a, u_other, '{technician}');
  today := private.org_today(org_a);
  with c as (insert into public.campuses (organization_id, name) values (org_a, 'Main') returning id),
       b as (insert into public.buildings (organization_id, campus_id, name) select org_a, id, 'Block A' from c returning id)
  insert into public.rooms (organization_id, building_id, name) select org_a, id, 'Lab 204' from b returning id into room_a;
  with c as (insert into public.categories (organization_id, name) values (org_a, 'HVAC') returning id)
  insert into public.sub_categories (organization_id, category_id, name) select org_a, id, 'Split AC' from c returning id into sub_a;
  insert into public.assets (organization_id, name, sub_category_id, room_id) values (org_a, 'AC 1', sub_a, room_a) returning id into a1;
  insert into public.assets (organization_id, name, sub_category_id, room_id) values (org_a, 'AC 2', sub_a, room_a) returning id into a2;

  -- ── Push registration ─────────────────────────────────────────────────
  perform set_config('request.jwt.claims', json_build_object('sub', u_tech, 'role', 'authenticated')::text, true);
  perform set_config('request.headers', json_build_object('x-org-id', org_a)::text, true);
  execute 'set local role authenticated';

  perform public.register_push_subscription(ep, k87, k22, 'Test browser');
  ok := (select count(*) from public.push_subscriptions) = 1;
  label := 'a person turns alerts on for a device and sees it';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  label := 'only browser push services, only well-formed keys';
  ok := true;
  begin perform public.register_push_subscription('https://evil.example.com/x', k87, k22); ok := false;
  exception when invalid_parameter_value then null; end;
  begin perform public.register_push_subscription(ep, 'short', k22); ok := false;
  exception when invalid_parameter_value then null; end;
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  label := 'nobody writes subscriptions directly or reads the VAPID keys';
  ok := true;
  begin insert into public.push_subscriptions (user_id, endpoint, p256dh, auth) values (u_tech, ep || 'x', k87, k22); ok := false;
  exception when insufficient_privilege then null; end;
  begin select count(*) into n from public.push_config; ok := false;
  exception when insufficient_privilege then null; end;
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  perform set_config('request.jwt.claims', json_build_object('sub', u_other, 'role', 'authenticated')::text, true);
  perform public.register_push_subscription(ep, k87, k22, 'Same browser, new person');
  ok := (select count(*) from public.push_subscriptions) = 1;
  perform set_config('request.jwt.claims', json_build_object('sub', u_tech, 'role', 'authenticated')::text, true);
  ok := ok and (select count(*) from public.push_subscriptions) = 0;
  label := 'the same browser signed in as someone else moves to them';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  -- ── Push queue ────────────────────────────────────────────────────────
  execute 'reset role';
  insert into public.push_config (vapid_public_key, vapid_private_jwk, functions_url)
  values ('test', '{}'::jsonb, 'https://example.invalid/functions/v1')
  on conflict (id) do nothing;
  select count(*) into before_q from net.http_request_queue;
  perform private.notify(org_a, u_other, 'wo_assigned', 'Pushed alert', null, null, null, null);
  perform private.notify(org_a, u_other, 'wo_assigned', '[E2E] test alert', null, null, null, null);
  perform private.notify(org_a, u_admin, 'wo_assigned', 'No device', null, null, null, null);
  select count(*) into n from net.http_request_queue;
  ok := n - before_q = 1;
  label := 'a new notification is queued for push only for people with a device, never "[E2E]" ones';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  -- ── Due today ─────────────────────────────────────────────────────────
  perform set_config('request.jwt.claims', json_build_object('sub', u_admin, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  insert into public.work_orders (organization_id, kind, title, asset_id, due_on, assigned_to)
  values (org_a, 'preventive', 'Monthly service', a1, today, u_tech) returning id into j1;
  insert into public.work_orders (organization_id, kind, title, asset_id, due_on, assigned_to)
  values (org_a, 'preventive', 'Monthly service', a2, today, u_tech);
  insert into public.work_orders (organization_id, kind, title, asset_id, due_on, assigned_to)
  values (org_a, 'preventive', 'Tomorrow', a2, today + 1, u_tech);
  insert into public.work_orders (organization_id, kind, title, asset_id, due_on, assigned_to)
  values (org_a, 'corrective', 'Breakdown', a1, today, u_tech);
  insert into public.work_orders (organization_id, kind, title, asset_id, due_on, assigned_to)
  values (org_a, 'preventive', 'One job', a1, today, u_insp);
  execute 'reset role';

  n := private.notify_due_today();
  select * into rec from public.notifications where user_id = u_tech and type = 'due_today';
  ok := n = 2 and rec.title = 'Due today: 2 preventive jobs' and rec.ref_table = 'work_orders' and rec.ref_id is null
        and rec.body like '%AC 1%' and rec.body like '%AC 2%' and rec.body not like '%Tomorrow%';
  select * into rec from public.notifications where user_id = u_insp and type = 'due_today';
  ok := ok and rec.title = 'Due today: 1 preventive job' and rec.ref_id is not null and rec.ref_number like 'WO-PM-%';
  label := 'one morning list per person: their preventive jobs due today (one item links straight to it)';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  n := private.notify_due_today();
  ok := n = 0 and (select count(*) from public.notifications where type = 'due_today' and organization_id = org_a) = 2;
  label := 'never twice in a day';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  update public.organization_modules set enabled = false where organization_id = org_a and module = 'maintenance';
  update public.notifications set created_at = created_at - interval '2 days' where type = 'due_today' and organization_id = org_a;
  n := private.notify_due_today();
  ok := n = 0;
  label := 'nothing for a module that is switched off';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  raise exception E'\n%RESULT: % passed, % failed', report, passed, failed;
end;
$test$;
