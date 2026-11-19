-- AssetNXG v2 · Web Push and the morning "due today" reminder (Phase 3)
-- Rules: 03 §12 (every new notification row is queued and sent by the
-- send-push Edge Function through pg_net; VAPID keys made on first use and
-- kept in a service-role-only table; subscriptions per device with a failure
-- count; titles starting "[E2E]" never push), 02 "Background behaviour"
-- (08:00 IST: each technician or inspector gets one list of their
-- preventive jobs and inspections due today), 04 (cron 30 2 * * *).
--
-- - New service requests reach Admins as `request_raised` notifications, so
--   one push path (notifications) covers them.
-- - A device belongs to a person, not a client: subscriptions have no
--   organization_id. What a push says comes from the notification, which
--   already belongs to one client.

create extension if not exists pg_net with schema extensions;

create table public.push_config (
  id                boolean primary key default true check (id),
  vapid_public_key  text not null,
  vapid_private_jwk jsonb not null,
  functions_url     text,
  subject           text,
  created_at        timestamptz not null default now()
);

alter table public.push_config enable row level security;
revoke all on public.push_config from anon, authenticated;

create table public.push_subscriptions (
  id               uuid primary key default gen_random_uuid(),
  user_id          uuid not null references public.profiles (id) on delete cascade,
  endpoint         text not null unique,
  p256dh           text not null,
  auth             text not null,
  user_agent       text,
  created_at       timestamptz not null default now(),
  last_success_at  timestamptz,
  failure_count    integer not null default 0
);

create index push_subscriptions_user_idx on public.push_subscriptions (user_id);

alter table public.push_subscriptions enable row level security;
create policy "own devices: read" on public.push_subscriptions for select to authenticated
  using (user_id = (select auth.uid()));
create policy "own devices: remove" on public.push_subscriptions for delete to authenticated
  using (user_id = (select auth.uid()));
revoke all on public.push_subscriptions from anon;
revoke insert, update, truncate, references, trigger on public.push_subscriptions from authenticated;

-- Only the browsers' own push services (no other hosts get called).
create function private.is_push_endpoint(p text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select p ~ '^https://(fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|([a-z0-9-]+\.)*push\.apple\.com|([a-z0-9-]+\.)*notify\.windows\.com)/'
    and length(p) <= 1000;
$$;

-- Turn alerts on for this device (re-registering moves it to me).
create function public.register_push_subscription(p_endpoint text, p_p256dh text, p_auth text, p_user_agent text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'Sign in to turn on alerts.' using errcode = '42501';
  end if;
  if not private.is_push_endpoint(p_endpoint) then
    raise exception 'This browser''s alert service isn''t supported.' using errcode = '22023';
  end if;
  if p_p256dh !~ '^[A-Za-z0-9_-]{87}$' or p_auth !~ '^[A-Za-z0-9_-]{22}$' then
    raise exception 'This browser sent an alert key we can''t use. Try again.' using errcode = '22023';
  end if;
  insert into public.push_subscriptions (user_id, endpoint, p256dh, auth, user_agent)
  values (auth.uid(), p_endpoint, p_p256dh, p_auth, left(p_user_agent, 300))
  on conflict (endpoint) do update
    set user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth,
        user_agent = excluded.user_agent, created_at = now(), failure_count = 0;
end;
$$;

-- Ask the send-push function to deliver one notification. Never fails the
-- insert that called it.
create function private.queue_push(p_kind text, p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  url text;
begin
  select c.functions_url into url from public.push_config c where c.id;
  if url is null then
    return;
  end if;
  perform net.http_post(
    url := url || '/send-push',
    body := jsonb_build_object('kind', p_kind, 'id', p_id),
    headers := '{"Content-Type": "application/json"}'::jsonb,
    timeout_milliseconds := 10000
  );
exception when others then
  raise warning 'push not queued for % %: %', p_kind, p_id, sqlerrm;
end;
$$;

create function private.notification_after_insert_push()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.title not like '[E2E]%'
     and exists (select 1 from public.push_subscriptions s where s.user_id = new.user_id) then
    perform private.queue_push('notification', new.id);
  end if;
  return null;
end;
$$;

create trigger notifications_after_insert_push after insert on public.notifications
  for each row execute function private.notification_after_insert_push();

-- 08:00 IST: one "Due today" per person per client, listing their open
-- preventive jobs and inspections due today. Returns how many were sent.
create function private.notify_due_today()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  r record;
  n integer := 0;
begin
  for r in
    with due as (
      select w.organization_id as org, w.assigned_to as uid, 'work_orders'::text as tbl, w.id, w.code as num,
             coalesce(a.name, w.title) as what, 1 as pm, 0 as insp
      from public.work_orders w
      left join public.assets a on a.id = w.asset_id
      where w.kind = 'preventive' and w.status in ('scheduled', 'in_progress') and w.assigned_to is not null
        and w.due_on = private.org_today(w.organization_id)
        and private.org_has_module(w.organization_id, 'maintenance')
      union all
      select i.organization_id, i.assigned_to, 'inspections', i.id, i.code, coalesce(a.name, i.title), 0, 1
      from public.inspections i
      left join public.assets a on a.id = i.asset_id
      where i.status in ('scheduled', 'in_progress') and i.assigned_to is not null
        and i.due_on = private.org_today(i.organization_id)
        and private.org_has_module(i.organization_id, 'inspections')
    )
    select d.org, d.uid, sum(d.pm)::int as pms, sum(d.insp)::int as insps, count(*)::int as total,
           string_agg(coalesce(d.num, 'Pending Assignment') || ' ' || d.what, '; ' order by d.num) as items,
           min(d.tbl) as one_tbl, max(d.tbl) as other_tbl,
           (array_agg(d.id))[1] as one_id, (array_agg(d.num))[1] as one_num
    from due d
    join public.organizations o on o.id = d.org and o.status = 'active'
    join public.memberships m on m.organization_id = d.org and m.user_id = d.uid
    where not exists (
      select 1 from public.notifications x
      where x.user_id = d.uid and x.organization_id = d.org and x.type = 'due_today'
        and x.created_at >= (private.org_today(d.org)::timestamp at time zone private.org_time_zone(d.org))
    )
    group by d.org, d.uid
  loop
    perform private.notify(
      r.org, r.uid, 'due_today',
      'Due today: ' || concat_ws(', ',
        case when r.pms = 1 then '1 preventive job' when r.pms > 1 then r.pms || ' preventive jobs' end,
        case when r.insps = 1 then '1 inspection' when r.insps > 1 then r.insps || ' inspections' end),
      left(r.items, 300),
      case when r.one_tbl = r.other_tbl then r.one_tbl end,
      case when r.total = 1 then r.one_id end,
      case when r.total = 1 then r.one_num end
    );
    n := n + 1;
  end loop;
  return n;
end;
$$;

select cron.schedule('due-today', '30 2 * * *', $$select private.notify_due_today()$$);

revoke execute on function
  private.queue_push(text, uuid),
  private.notification_after_insert_push(),
  private.notify_due_today()
from public, anon, authenticated;
revoke execute on function public.register_push_subscription(text, text, text, text) from public, anon;
grant execute on function public.register_push_subscription(text, text, text, text) to authenticated;
