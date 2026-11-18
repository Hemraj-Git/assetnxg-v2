-- AssetNXG v2 · work orders: deletes (run in the Supabase SQL editor; the
-- MCP tool declines statements that delete). Leaves NOTHING behind.
-- "RESULT: n passed, 0 failed" = good.

do $test$
declare
  org_a     uuid := gen_random_uuid();
  u_admin   uuid := gen_random_uuid();
  u_tech    uuid := gen_random_uuid();
  room_a    uuid;
  sub_a     uuid;
  vend      uuid;
  a1        uuid;
  tpl       uuid;
  w1        uuid;
  n         int;
  report    text := '';
  passed    int := 0;
  failed    int := 0;
  ok        boolean;
  label     text;
begin
  insert into auth.users (id, email) values (u_admin, 'admin@test.invalid'), (u_tech, 'tech@test.invalid');
  insert into public.organizations (id, name, short_name, slug) values (org_a, 'Test Org A', 'TOA', 'zz-test-a');
  insert into public.organization_modules (organization_id, module, enabled) values (org_a, 'maintenance', true);
  insert into public.memberships (organization_id, user_id, roles) values (org_a, u_admin, '{admin}'), (org_a, u_tech, '{technician}');
  with c as (insert into public.campuses (organization_id, name) values (org_a, 'Main') returning id),
       b as (insert into public.buildings (organization_id, campus_id, name) select org_a, id, 'Block A' from c returning id)
  insert into public.rooms (organization_id, building_id, name) select org_a, id, 'Lab 204' from b returning id into room_a;
  with c as (insert into public.categories (organization_id, name) values (org_a, 'HVAC') returning id)
  insert into public.sub_categories (organization_id, category_id, name) select org_a, id, 'Split AC' from c returning id into sub_a;
  insert into public.vendors (organization_id, name) values (org_a, 'Cool Air') returning id into vend;
  insert into public.assets (organization_id, name, sub_category_id, room_id) values (org_a, 'AC 1', sub_a, room_a) returning id into a1;
  insert into public.checklist_templates (organization_id, kind, title, repeats, items) values
    (org_a, 'pm', 'AC monthly', 'monthly', '[{"key":"filters","text":"Clean filters","response":"checkbox","mandatory":true,"photo_required":false}]')
  returning id into tpl;

  perform set_config('request.jwt.claims', json_build_object('sub', u_admin, 'role', 'authenticated')::text, true);
  perform set_config('request.headers', json_build_object('x-org-id', org_a)::text, true);
  execute 'set local role authenticated';

  insert into public.work_orders (organization_id, kind, title, asset_id, template_id, due_on)
  values (org_a, 'preventive', 'AC monthly PM', a1, tpl, private.org_today(org_a)) returning id into w1;
  update public.work_orders set done_by = 'vendor', vendor_id = vend where id = w1;

  label := 'a template used by an open job can''t be deleted (plain reason)';
  begin delete from public.checklist_templates where id = tpl; ok := false;
  exception when foreign_key_violation then ok := sqlerrm = '1 open job still uses it. Finish or cancel them first.'; end;
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n';
  if ok then passed := passed + 1; else failed := failed + 1; end if;

  label := 'an asset, room or vendor with jobs can''t be deleted (plain reasons)';
  ok := true;
  begin delete from public.assets where id = a1; ok := false;
  exception when foreign_key_violation then ok := ok and sqlerrm = 'This asset has 1 job on record, so it can''t be deleted. Retire it instead.'; end;
  begin delete from public.vendors where id = vend; ok := false;
  exception when foreign_key_violation then ok := ok and sqlerrm = 'This vendor did 1 job on record, so it can''t be deleted.'; end;
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n';
  if ok then passed := passed + 1; else failed := failed + 1; end if;

  label := 'nobody deletes a job (cancel instead)';
  begin
    delete from public.work_orders where id = w1;
    get diagnostics n = row_count;
    ok := n = 0;
  exception when insufficient_privilege then ok := true;
  end;
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n';
  if ok then passed := passed + 1; else failed := failed + 1; end if;

  -- Once the job is cancelled, the template can go; the job keeps its copy.
  update public.work_orders set status = 'cancelled', cancel_reason = 'Not needed' where id = w1;
  delete from public.checklist_templates where id = tpl;
  ok := (select template_id from public.work_orders where id = w1) is null
        and jsonb_array_length((select checklist from public.work_orders where id = w1)) = 1;
  label := 'once no open job uses it, the template can be deleted; jobs keep their checklist copy';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n';
  if ok then passed := passed + 1; else failed := failed + 1; end if;

  -- A person removed from AssetNXG altogether: their finished job stays,
  -- with no one named.
  insert into public.work_orders (organization_id, kind, title, room_id, due_on, assigned_to)
  values (org_a, 'corrective', 'Door hinge', room_a, private.org_today(org_a), u_tech) returning id into w1;
  update public.work_orders set status = 'completed', solution = 'Replaced hinge' where id = w1;
  execute 'reset role';
  delete from auth.users where id = u_tech;
  ok := exists (select 1 from public.work_orders where id = w1 and status = 'completed' and assigned_to is null);
  label := 'deleting a person keeps their completed job (assignee cleared)';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n';
  if ok then passed := passed + 1; else failed := failed + 1; end if;

  raise exception E'\n%RESULT: % passed, % failed', report, passed, failed;
end;
$test$;
