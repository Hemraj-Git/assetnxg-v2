-- Assistant proposed actions (06 §C, slice 2): the person confirms or
-- cancels their own. Confirming first claims the action ('confirming'), so a
-- double click can't run it twice; the app then calls the same Server Action
-- the normal screen uses and settles it: confirmed with the result, or back
-- to proposed with the reason, so it can be edited and tried again.

alter table public.assistant_actions drop constraint if exists assistant_actions_status_check;
alter table public.assistant_actions add constraint assistant_actions_status_check
  check (status in ('proposed', 'confirming', 'confirmed', 'cancelled', 'failed'));

create function private.my_assistant_action(p_id uuid)
returns public.assistant_actions
language plpgsql
security definer
set search_path = ''
as $$
declare
  a public.assistant_actions;
begin
  select * into a from public.assistant_actions where id = p_id for update;
  if not found or a.user_id is distinct from (select auth.uid()) or not private.assistant_on(a.organization_id) then
    raise exception 'That suggestion isn''t yours, or isn''t there any more.' using errcode = '42501';
  end if;
  return a;
end;
$$;

-- Claim it for confirming, with the (possibly edited) details. Returns them.
create function public.claim_assistant_action(p_id uuid, p_payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  a public.assistant_actions := private.my_assistant_action(p_id);
begin
  if a.status <> 'proposed' then
    raise exception 'This suggestion was already %.', case a.status when 'confirming' then 'being done' else a.status end using errcode = '22023';
  end if;
  if p_payload is not null and jsonb_typeof(p_payload) <> 'object' then
    raise exception 'Check the details.' using errcode = '22023';
  end if;
  update public.assistant_actions set status = 'confirming', payload = coalesce(p_payload, payload) where id = p_id;
  return coalesce(p_payload, a.payload);
end;
$$;

-- After the Server Action: done (confirmed, with what it made) or not (back
-- to proposed, with the reason).
create function public.settle_assistant_action(p_id uuid, p_done boolean, p_result jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  a public.assistant_actions := private.my_assistant_action(p_id);
begin
  if a.status <> 'confirming' then
    raise exception 'This suggestion isn''t being done.' using errcode = '22023';
  end if;
  update public.assistant_actions
  set status = case when p_done then 'confirmed' else 'proposed' end,
      result = p_result,
      decided_at = case when p_done then now() end
  where id = p_id;
end;
$$;

create function public.cancel_assistant_action(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  a public.assistant_actions := private.my_assistant_action(p_id);
begin
  if a.status <> 'proposed' then
    raise exception 'This suggestion was already %.', case a.status when 'confirming' then 'being done' else a.status end using errcode = '22023';
  end if;
  update public.assistant_actions set status = 'cancelled', decided_at = now() where id = p_id;
end;
$$;

revoke execute on function private.my_assistant_action(uuid) from public, anon, authenticated;
revoke execute on function public.claim_assistant_action(uuid, jsonb), public.settle_assistant_action(uuid, boolean, jsonb), public.cancel_assistant_action(uuid) from public, anon;
grant execute on function public.claim_assistant_action(uuid, jsonb), public.settle_assistant_action(uuid, boolean, jsonb), public.cancel_assistant_action(uuid) to authenticated;
