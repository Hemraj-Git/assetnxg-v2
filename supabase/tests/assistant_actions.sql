-- AssetNXG v2 · assistant proposed actions (06 §C, slice 2): only the person
-- confirms or cancels their own; a claim stops a double click; a failed
-- attempt goes back to proposed with the reason. Leaves NOTHING behind.
-- (21-11-2026: 4 passed.)

do $test$
declare
  org_a uuid := gen_random_uuid();
  u_a uuid := gen_random_uuid(); u_b uuid := gen_random_uuid();
  conv uuid; a1 uuid; a2 uuid; v jsonb;
  report text := ''; passed int := 0; failed int := 0; ok boolean; label text;
begin
  insert into auth.users (id, email) values (u_a, 'a@test.invalid'), (u_b, 'b@test.invalid');
  insert into public.organizations (id, name, short_name, slug) values (org_a, 'Test Org A', 'TOA', 'zz-test-a');
  insert into public.memberships (organization_id, user_id, roles) values (org_a, u_a, '{admin}'), (org_a, u_b, '{admin}');
  insert into public.organization_modules (organization_id, module, enabled) values (org_a, 'ai_assistant', true);
  perform set_config('request.headers', json_build_object('x-org-id', org_a)::text, true);
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', u_a, 'role', 'authenticated')::text, true);
  insert into public.assistant_conversations (organization_id) values (org_a) returning id into conv;
  insert into public.assistant_actions (organization_id, conversation_id, kind, summary, payload) values (org_a, conv, 'service_request', 'Raise SR', '{"title":"AC leak"}') returning id into a1;
  insert into public.assistant_actions (organization_id, conversation_id, kind, summary, payload) values (org_a, conv, 'service_request', 'Raise SR 2', '{}') returning id into a2;

  perform set_config('request.jwt.claims', json_build_object('sub', u_b, 'role', 'authenticated')::text, true);
  label := 'nobody confirms or cancels someone else''s suggestion';
  ok := true;
  begin perform public.claim_assistant_action(a1, null); ok := false; exception when insufficient_privilege then null; end;
  begin perform public.cancel_assistant_action(a1); ok := false; exception when insufficient_privilege then null; end;
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  perform set_config('request.jwt.claims', json_build_object('sub', u_a, 'role', 'authenticated')::text, true);
  v := public.claim_assistant_action(a1, '{"title":"AC leak in 204"}');
  label := 'claiming takes the edited details, and a second claim (double click) is refused';
  begin perform public.claim_assistant_action(a1, null); ok := false; exception when invalid_parameter_value then ok := sqlerrm = 'This suggestion was already being done.'; end;
  ok := ok and v ->> 'title' = 'AC leak in 204' and (select status from public.assistant_actions where id = a1) = 'confirming';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  perform public.settle_assistant_action(a1, false, '{"error":"Choose the room."}');
  ok := exists (select 1 from public.assistant_actions where id = a1 and status = 'proposed' and result ->> 'error' = 'Choose the room.' and decided_at is null);
  perform public.claim_assistant_action(a1, null);
  perform public.settle_assistant_action(a1, true, '{"message":"SR-2026-0001 raised."}');
  ok := ok and exists (select 1 from public.assistant_actions where id = a1 and status = 'confirmed' and decided_at is not null);
  label := 'a failed attempt goes back to proposed with the reason; then confirmed with the result';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  label := 'a confirmed one can''t be cancelled or settled again; a proposed one cancels';
  ok := true;
  begin perform public.cancel_assistant_action(a1); ok := false; exception when invalid_parameter_value then null; end;
  begin perform public.settle_assistant_action(a1, true, null); ok := false; exception when invalid_parameter_value then null; end;
  perform public.cancel_assistant_action(a2);
  ok := ok and (select status from public.assistant_actions where id = a2) = 'cancelled';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;
  execute 'reset role';

  raise exception E'\n%RESULT: % passed, % failed', report, passed, failed;
end;
$test$;
