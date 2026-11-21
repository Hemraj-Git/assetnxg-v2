-- AssetNXG v2 · asset photo: a photo outside the client's folder or never
-- uploaded is refused; an uploaded one is kept and can be removed.
-- Leaves NOTHING behind. (21-11-2026: 2 passed.)

do $test$
declare
  org_a uuid := gen_random_uuid(); u uuid := gen_random_uuid(); cat uuid; sub uuid; room uuid; a uuid;
  report text := ''; passed int := 0; failed int := 0; ok boolean; label text;
begin
  insert into auth.users (id, email) values (u, 'adm@test.invalid');
  insert into public.organizations (id, name, short_name, slug) values (org_a, 'Test Org A', 'TOA', 'zz-test-a');
  insert into public.memberships (organization_id, user_id, roles) values (org_a, u, '{admin}');
  insert into public.categories (organization_id, name) values (org_a, 'HVAC') returning id into cat;
  insert into public.sub_categories (organization_id, category_id, name) values (org_a, cat, 'Split AC') returning id into sub;
  with c as (insert into public.campuses (organization_id, name) values (org_a, 'Main') returning id),
       b as (insert into public.buildings (organization_id, campus_id, name) select org_a, id, 'Block A' from c returning id)
  insert into public.rooms (organization_id, building_id, name) select org_a, id, 'Lab 1' from b returning id into room;
  insert into storage.objects (bucket_id, name, metadata) values ('asset-photos', org_a || '/assets/ok.jpg', '{"mimetype":"image/jpeg","size":10}');

  perform set_config('request.headers', json_build_object('x-org-id', org_a)::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  label := 'a photo outside the client''s folder, or never uploaded, is refused';
  ok := true;
  begin insert into public.assets (organization_id, name, sub_category_id, room_id, photo_path) values (org_a, 'AC', sub, room, gen_random_uuid() || '/assets/x.jpg'); ok := false;
  exception when invalid_parameter_value then null; end;
  begin insert into public.assets (organization_id, name, sub_category_id, room_id, photo_path) values (org_a, 'AC', sub, room, org_a || '/assets/missing.jpg'); ok := false;
  exception when invalid_parameter_value then ok := ok and sqlerrm like 'The photo didn%'; end;
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  insert into public.assets (organization_id, name, sub_category_id, room_id, photo_path) values (org_a, 'AC', sub, room, org_a || '/assets/ok.jpg') returning id into a;
  update public.assets set photo_path = null where id = a;
  ok := (select photo_path from public.assets where id = a) is null;
  label := 'an uploaded photo is kept; it can be removed';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;
  execute 'reset role';
  raise exception E'\n%RESULT: % passed, % failed', report, passed, failed;
end;
$test$;
