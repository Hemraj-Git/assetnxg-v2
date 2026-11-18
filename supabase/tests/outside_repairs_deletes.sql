-- AssetNXG v2 · outside repairs: deletes (run in the Supabase SQL editor; the
-- MCP tool declines statements that delete). Leaves NOTHING behind.
-- "RESULT: n passed, 0 failed" = good.

do $test$
declare
  org_a     uuid := gen_random_uuid();
  u_admin   uuid := gen_random_uuid();
  u_tech    uuid := gen_random_uuid();
  room_a    uuid;
  sub_a     uuid;
  a1        uuid;
  vend      uuid;
  job       uuid;
  r1        uuid;
  n         int;
  report    text := '';
  passed    int := 0;
  failed    int := 0;
  ok        boolean;
  label     text;
begin
  insert into auth.users (id, email) values (u_admin, 'admin@test.invalid'), (u_tech, 'tech@test.invalid');
  insert into public.organizations (id, name, short_name, slug) values (org_a, 'Test Org A', 'TOA', 'zz-test-a');
  insert into public.organization_modules (organization_id, module, enabled) values (org_a, 'maintenance', true), (org_a, 'outside_repairs', true);
  insert into public.memberships (organization_id, user_id, roles) values (org_a, u_admin, '{admin}'), (org_a, u_tech, '{technician}');
  with c as (insert into public.campuses (organization_id, name) values (org_a, 'Main') returning id),
       b as (insert into public.buildings (organization_id, campus_id, name) select org_a, id, 'Block A' from c returning id)
  insert into public.rooms (organization_id, building_id, name) select org_a, id, 'Lab 204' from b returning id into room_a;
  with c as (insert into public.categories (organization_id, name) values (org_a, 'HVAC') returning id)
  insert into public.sub_categories (organization_id, category_id, name) select org_a, id, 'Split AC' from c returning id into sub_a;
  insert into public.assets (organization_id, name, sub_category_id, room_id) values (org_a, 'AC 1', sub_a, room_a) returning id into a1;
  insert into public.vendors (organization_id, name) values (org_a, 'Cool Air Workshop') returning id into vend;

  perform set_config('request.jwt.claims', json_build_object('sub', u_admin, 'role', 'authenticated')::text, true);
  perform set_config('request.headers', json_build_object('x-org-id', org_a)::text, true);
  execute 'set local role authenticated';

  insert into public.work_orders (organization_id, kind, title, asset_id, due_on, assigned_to)
  values (org_a, 'corrective', 'Compressor noise', a1, private.org_today(org_a), u_tech) returning id into job;
  insert into public.outside_repairs (organization_id, work_order_id, scope, vendor_id, sent_on, expected_back_on)
  values (org_a, job, 'complete_asset', vend, private.org_today(org_a), private.org_today(org_a) + 7) returning id into r1;

  label := 'a vendor with repairs on record can''t be deleted (plain reason)';
  begin delete from public.vendors where id = vend; ok := false;
  exception when foreign_key_violation then ok := sqlerrm = 'This vendor has 1 outside repair on record, so it can''t be deleted.'; end;
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n';
  if ok then passed := passed + 1; else failed := failed + 1; end if;

  label := 'nobody deletes an outside repair';
  begin
    delete from public.outside_repairs where id = r1;
    get diagnostics n = row_count;
    ok := n = 0;
  exception when insufficient_privilege then ok := true;
  end;
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n';
  if ok then passed := passed + 1; else failed := failed + 1; end if;

  execute 'reset role';
  delete from auth.users where id = u_tech;
  ok := exists (select 1 from public.outside_repairs where id = r1 and status = 'out' and recorded_by = u_admin);
  label := 'deleting the job''s technician keeps the repair on record';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n';
  if ok then passed := passed + 1; else failed := failed + 1; end if;

  raise exception E'\n%RESULT: % passed, % failed', report, passed, failed;
end;
$test$;
