-- AssetNXG v2 · PM schedules: deletes (run in the Supabase SQL editor; the
-- MCP tool declines statements that delete). Leaves NOTHING behind.
-- "RESULT: n passed, 0 failed" = good.

do $test$
declare
  org_a     uuid := gen_random_uuid();
  u_admin   uuid := gen_random_uuid();
  u_admin2  uuid := gen_random_uuid();
  room_a    uuid;
  sub_a     uuid;
  a1        uuid;
  tpl       uuid;
  s1        uuid;
  today     date;
  report    text := '';
  passed    int := 0;
  failed    int := 0;
  ok        boolean;
  label     text;
begin
  insert into auth.users (id, email) values (u_admin, 'admin@test.invalid'), (u_admin2, 'admin2@test.invalid');
  insert into public.organizations (id, name, short_name, slug) values (org_a, 'Test Org A', 'TOA', 'zz-test-a');
  insert into public.organization_modules (organization_id, module, enabled) values (org_a, 'maintenance', true);
  insert into public.memberships (organization_id, user_id, roles) values (org_a, u_admin, '{admin}'), (org_a, u_admin2, '{admin}');
  today := private.org_today(org_a);
  with c as (insert into public.campuses (organization_id, name) values (org_a, 'Main') returning id),
       b as (insert into public.buildings (organization_id, campus_id, name) select org_a, id, 'Block A' from c returning id)
  insert into public.rooms (organization_id, building_id, name) select org_a, id, 'Lab 204' from b returning id into room_a;
  with c as (insert into public.categories (organization_id, name) values (org_a, 'HVAC') returning id)
  insert into public.sub_categories (organization_id, category_id, name) select org_a, id, 'Split AC' from c returning id into sub_a;
  insert into public.assets (organization_id, name, sub_category_id, room_id) values (org_a, 'AC 1', sub_a, room_a) returning id into a1;
  insert into public.checklist_templates (organization_id, kind, title, repeats, items) values
    (org_a, 'pm', 'AC monthly', 'monthly', '[{"key":"filters","text":"Clean filters","response":"checkbox","mandatory":false,"photo_required":false}]')
  returning id into tpl;

  -- The second Admin starts the schedule (so they are its creator).
  perform set_config('request.jwt.claims', json_build_object('sub', u_admin2, 'role', 'authenticated')::text, true);
  perform set_config('request.headers', json_build_object('x-org-id', org_a)::text, true);
  execute 'set local role authenticated';
  perform public.start_schedules(org_a, tpl, array[a1], today);
  select id into s1 from public.schedules where asset_id = a1;

  perform set_config('request.jwt.claims', json_build_object('sub', u_admin, 'role', 'authenticated')::text, true);
  label := 'a checklist with a running schedule can''t be deleted (plain reason)';
  begin
    delete from public.checklist_templates where id = tpl;
    ok := false;
  exception when foreign_key_violation then ok := sqlerrm = '1 running schedule still uses it. Stop them first.';
  end;
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n';
  if ok then passed := passed + 1; else failed := failed + 1; end if;

  -- Stopped (and its job cancelled): the checklist can go; the ended
  -- schedule and the job keep their history with the link cleared.
  perform public.stop_schedule(org_a, s1, 'Not needed');
  delete from public.checklist_templates where id = tpl;
  ok := (select template_id from public.schedules where id = s1) is null
        and (select template_id from public.work_orders where source_id = s1) is null
        and (select status from public.work_orders where source_id = s1) = 'cancelled';
  label := 'once stopped, the checklist can be deleted; ended schedule and job keep their history';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n';
  if ok then passed := passed + 1; else failed := failed + 1; end if;

  -- The person who started it is removed altogether: the record stays.
  execute 'reset role';
  delete from auth.users where id = u_admin2;
  ok := exists (select 1 from public.schedules where id = s1 and created_by is null and ended_at is not null);
  label := 'deleting the person who started a schedule keeps it (creator cleared)';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n';
  if ok then passed := passed + 1; else failed := failed + 1; end if;

  raise exception E'\n%RESULT: % passed, % failed', report, passed, failed;
end;
$test$;
