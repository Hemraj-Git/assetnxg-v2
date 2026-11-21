-- AssetNXG v2 · AI assistant storage (06 §C): each person's conversations,
-- messages and proposed actions are theirs alone; usage is theirs and the
-- Admins'; messages are never changed; actions start as proposed; the
-- module must be on. Leaves NOTHING behind. (21-11-2026: 7 passed.)

do $test$
declare
  org_a uuid := gen_random_uuid(); org_b uuid := gen_random_uuid();
  u_a uuid := gen_random_uuid(); u_b uuid := gen_random_uuid(); u_adm uuid := gen_random_uuid(); u_x uuid := gen_random_uuid();
  conv uuid; n int;
  report text := ''; passed int := 0; failed int := 0; ok boolean; label text;
begin
  insert into auth.users (id, email) values (u_a, 'a@test.invalid'), (u_b, 'b@test.invalid'), (u_adm, 'adm@test.invalid'), (u_x, 'x@test.invalid');
  insert into public.organizations (id, name, short_name, slug) values (org_a, 'Test Org A', 'TOA', 'zz-test-a'), (org_b, 'Test Org B', 'TOB', 'zz-test-b');
  insert into public.memberships (organization_id, user_id, roles) values
    (org_a, u_a, '{faculty}'), (org_a, u_b, '{faculty}'), (org_a, u_adm, '{admin}'), (org_b, u_x, '{admin}');
  insert into public.organization_modules (organization_id, module, enabled) values (org_a, 'ai_assistant', true), (org_b, 'ai_assistant', true);

  perform set_config('request.headers', json_build_object('x-org-id', org_a)::text, true);
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', u_a, 'role', 'authenticated')::text, true);
  insert into public.assistant_conversations (organization_id, title) values (org_a, 'Overdue jobs') returning id into conv;
  insert into public.assistant_messages (organization_id, conversation_id, seq, role, content)
  values (org_a, conv, 0, 'user', '"Which jobs are overdue?"'), (org_a, conv, 1, 'assistant', '[{"type":"text","text":"Two."}]');
  insert into public.assistant_usage (organization_id, conversation_id, model, input_tokens, output_tokens) values (org_a, conv, 'claude-opus-5-5', 1200, 80);
  ok := (select count(*) from public.assistant_messages where conversation_id = conv) = 2 and (select user_id from public.assistant_conversations where id = conv) = u_a;
  label := 'a person starts a conversation and keeps its messages and usage';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  label := 'messages are never changed';
  begin update public.assistant_messages set content = '"x"' where conversation_id = conv; ok := false; exception when insufficient_privilege then ok := true; end;
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  label := 'actions start as proposed only';
  ok := true;
  insert into public.assistant_actions (organization_id, conversation_id, kind, summary, payload) values (org_a, conv, 'service_request', 'Raise a request', '{}');
  begin
    insert into public.assistant_actions (organization_id, conversation_id, kind, summary, payload, status) values (org_a, conv, 'service_request', 'x', '{}', 'confirmed');
    ok := false;
  exception when insufficient_privilege then null; end;
  begin update public.assistant_actions set status = 'confirmed' where conversation_id = conv; ok := false; exception when insufficient_privilege then null; end;
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  perform set_config('request.jwt.claims', json_build_object('sub', u_b, 'role', 'authenticated')::text, true);
  ok := (select count(*) from public.assistant_conversations) = 0 and (select count(*) from public.assistant_messages) = 0
    and (select count(*) from public.assistant_actions) = 0 and (select count(*) from public.assistant_usage) = 0;
  label := 'a colleague sees none of it';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  label := 'nobody adds to someone else''s conversation';
  begin
    insert into public.assistant_messages (organization_id, conversation_id, seq, role, content) values (org_a, conv, 2, 'user', '"hi"');
    ok := false;
  exception when insufficient_privilege then ok := true; end;
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  perform set_config('request.jwt.claims', json_build_object('sub', u_adm, 'role', 'authenticated')::text, true);
  ok := (select count(*) from public.assistant_usage) = 1 and (select count(*) from public.assistant_messages) = 0;
  perform set_config('request.jwt.claims', json_build_object('sub', u_x, 'role', 'authenticated')::text, true);
  perform set_config('request.headers', json_build_object('x-org-id', org_b)::text, true);
  ok := ok and (select count(*) from public.assistant_usage) = 0;
  perform set_config('request.headers', json_build_object('x-org-id', org_a)::text, true);
  label := 'Admins see the usage (not the messages); another client''s Admin sees nothing';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  execute 'reset role';
  update public.organization_modules set enabled = false where organization_id = org_a and module = 'ai_assistant';
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', u_a, 'role', 'authenticated')::text, true);
  ok := (select count(*) from public.assistant_conversations) = 0;
  begin insert into public.assistant_conversations (organization_id) values (org_a); ok := false; exception when insufficient_privilege then null; end;
  label := 'with the module off, nothing is shown or started';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;
  execute 'reset role';

  raise exception E'\n%RESULT: % passed, % failed', report, passed, failed;
end;
$test$;
