-- AI assistant "Ask AssetNXG" (06 §C): conversations, their messages (the
-- exact content sent to and from the model, so a conversation can go on),
-- proposed actions (the next slice confirms them), and token usage for cost.
-- Each person sees only their own; Admins also see usage, for cost. Needs
-- the ai_assistant module. The assistant reads data with the person's own
-- session, so RLS on every other table limits what it can see.

create function private.assistant_on(p_org uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p_org in (select private.my_staff_org_ids()) and private.org_has_module(p_org, 'ai_assistant');
$$;

create table public.assistant_conversations (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  title text not null default 'New conversation' check (length(title) between 1 and 120),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index assistant_conversations_owner on public.assistant_conversations (organization_id, user_id, updated_at desc);
create trigger assistant_conversations_updated_at before update on public.assistant_conversations
  for each row execute function private.set_updated_at();

create table public.assistant_messages (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  conversation_id uuid not null references public.assistant_conversations (id) on delete cascade,
  seq integer not null check (seq >= 0),
  role text not null check (role in ('user', 'assistant')),
  content jsonb not null,
  created_at timestamptz not null default now(),
  unique (conversation_id, seq)
);

create table public.assistant_actions (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  conversation_id uuid not null references public.assistant_conversations (id) on delete cascade,
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  kind text not null check (length(kind) between 1 and 60),
  summary text not null check (length(summary) between 1 and 300),
  payload jsonb not null,
  status text not null default 'proposed' check (status in ('proposed', 'confirmed', 'cancelled', 'failed')),
  result jsonb,
  created_at timestamptz not null default now(),
  decided_at timestamptz
);
create index assistant_actions_conversation on public.assistant_actions (conversation_id);
create trigger assistant_actions_audit after insert or update or delete on public.assistant_actions
  for each row execute function private.audit_row();

create table public.assistant_usage (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  user_id uuid default auth.uid() references public.profiles (id) on delete set null,
  conversation_id uuid references public.assistant_conversations (id) on delete set null,
  model text not null,
  input_tokens integer not null default 0 check (input_tokens >= 0),
  output_tokens integer not null default 0 check (output_tokens >= 0),
  cache_read_tokens integer not null default 0 check (cache_read_tokens >= 0),
  cache_write_tokens integer not null default 0 check (cache_write_tokens >= 0),
  created_at timestamptz not null default now()
);
create index assistant_usage_org on public.assistant_usage (organization_id, created_at desc);

alter table public.assistant_conversations enable row level security;
alter table public.assistant_messages enable row level security;
alter table public.assistant_actions enable row level security;
alter table public.assistant_usage enable row level security;

-- Conversations: the person's own, in this client, with the module on.
create policy "people read own conversations" on public.assistant_conversations for select to authenticated
  using (user_id = (select auth.uid()) and (select private.assistant_on(organization_id)));
create policy "people start conversations" on public.assistant_conversations for insert to authenticated
  with check (user_id = (select auth.uid()) and (select private.assistant_on(organization_id)));
create policy "people rename own conversations" on public.assistant_conversations for update to authenticated
  using (user_id = (select auth.uid()) and (select private.assistant_on(organization_id)))
  with check (user_id = (select auth.uid()) and (select private.assistant_on(organization_id)));
create policy "people remove own conversations" on public.assistant_conversations for delete to authenticated
  using (user_id = (select auth.uid()));

-- Messages: in the person's own conversations; added, never changed.
create policy "people read own assistant messages" on public.assistant_messages for select to authenticated
  using (exists (select 1 from public.assistant_conversations c
                 where c.id = assistant_messages.conversation_id and c.user_id = (select auth.uid())
                   and c.organization_id = assistant_messages.organization_id)
         and (select private.assistant_on(organization_id)));
create policy "people add own assistant messages" on public.assistant_messages for insert to authenticated
  with check (exists (select 1 from public.assistant_conversations c
                      where c.id = assistant_messages.conversation_id and c.user_id = (select auth.uid())
                        and c.organization_id = assistant_messages.organization_id)
              and (select private.assistant_on(organization_id)));

-- Proposed actions: the person's own; only proposed here (confirming comes
-- with the actions slice).
create policy "people read own assistant actions" on public.assistant_actions for select to authenticated
  using (user_id = (select auth.uid()) and (select private.assistant_on(organization_id)));
create policy "people record proposed actions" on public.assistant_actions for insert to authenticated
  with check (user_id = (select auth.uid()) and status = 'proposed' and decided_at is null and result is null
              and exists (select 1 from public.assistant_conversations c
                          where c.id = assistant_actions.conversation_id and c.user_id = (select auth.uid())
                            and c.organization_id = assistant_actions.organization_id)
              and (select private.assistant_on(organization_id)));

-- Usage: recorded for one's own turns; read by the person and by Admins.
create policy "people and admins read assistant usage" on public.assistant_usage for select to authenticated
  using ((user_id = (select auth.uid()) and (select private.assistant_on(organization_id)))
         or organization_id in (select private.my_org_ids_with_role(array['admin']::public.app_role[])));
create policy "people record own assistant usage" on public.assistant_usage for insert to authenticated
  with check (user_id = (select auth.uid()) and (select private.assistant_on(organization_id)));

revoke all on public.assistant_conversations, public.assistant_messages, public.assistant_actions, public.assistant_usage from anon;
revoke update, delete, truncate, trigger, references on public.assistant_messages, public.assistant_actions, public.assistant_usage from authenticated;
revoke update on public.assistant_conversations from authenticated;
grant update (title) on public.assistant_conversations to authenticated;
revoke execute on function private.assistant_on(uuid) from public, anon;
grant execute on function private.assistant_on(uuid) to authenticated;
