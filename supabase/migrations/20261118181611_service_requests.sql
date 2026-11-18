-- AssetNXG v2 · service requests (Phase 3, Maintenance / Housekeeping)
-- Rules: 02 "Service requests"; 03 §1 (SR-YYYY-####, IST year, by the
-- database), §2 (priority locked to the asset's, else the sub-category's,
-- else the requester chooses), §5 (SLA hours per priority as a client
-- setting, deadline = database time now + hours, kept on the request; who
-- raised it stamped from the session, with their role; rate limit 5 an hour
-- for guests, 30 for staff, Admins unlimited; equipment only from the chosen
-- room, required when the room has any; status Open → In Progress (its job
-- assigned) → Resolved (its job completed), or Closed (dismissed with a
-- reason); the requester is told when resolved or closed), owner decision
-- 18-11-2026: no Escalated status.
--
-- Also a security fix found while adding the SLA setting: client logins had
-- UPDATE on every column of public.organizations (slug, status, logos…).
-- Only platform functions change a client's record now; client settings go
-- through Admin-checked functions such as set_sla_hours().

-- ─────────────────────────────────────────────────────────────────────────
-- Security fix: clients can't rewrite their organisation row.
-- ─────────────────────────────────────────────────────────────────────────

revoke update, truncate, trigger, references on public.organizations from authenticated, anon;

-- ─────────────────────────────────────────────────────────────────────────
-- SLA hours per priority (client setting; new requests only).
-- ─────────────────────────────────────────────────────────────────────────

alter table public.organizations
  add column sla_hours jsonb not null default '{"critical": 4, "high": 12, "medium": 24, "low": 48}'::jsonb
  check (
    jsonb_typeof(sla_hours) = 'object'
    and (sla_hours ->> 'critical') ~ '^\d+$' and (sla_hours ->> 'critical')::int between 1 and 720
    and (sla_hours ->> 'high') ~ '^\d+$' and (sla_hours ->> 'high')::int between 1 and 720
    and (sla_hours ->> 'medium') ~ '^\d+$' and (sla_hours ->> 'medium')::int between 1 and 720
    and (sla_hours ->> 'low') ~ '^\d+$' and (sla_hours ->> 'low')::int between 1 and 720
  );

create function public.set_sla_hours(p_org uuid, p_critical integer, p_high integer, p_medium integer, p_low integer)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not private.has_role(p_org, 'admin') then
    raise exception 'Only Admins change SLA hours.' using errcode = '42501';
  end if;
  if least(p_critical, p_high, p_medium, p_low) < 1 or greatest(p_critical, p_high, p_medium, p_low) > 720 then
    raise exception 'SLA hours are between 1 and 720 (30 days).' using errcode = '22023';
  end if;
  update public.organizations
  set sla_hours = jsonb_build_object('critical', p_critical, 'high', p_high, 'medium', p_medium, 'low', p_low)
  where id = p_org;
end;
$$;

-- ─────────────────────────────────────────────────────────────────────────
-- Service requests
-- ─────────────────────────────────────────────────────────────────────────

-- v1's data also has Cleaning, IT Support and General; the form offers
-- Maintenance and Housekeeping.
create type public.request_kind as enum ('maintenance', 'housekeeping', 'cleaning', 'it_support', 'general');
create type public.request_status as enum ('open', 'in_progress', 'resolved', 'closed');

alter type public.notification_type add value if not exists 'request_raised';

create table public.service_requests (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations (id) on delete cascade,
  code             text not null default '',
  kind             public.request_kind not null default 'maintenance',
  title            text not null default '' check (length(title) <= 160),
  description      text not null check (length(trim(description)) between 1 and 2000),
  room_id          uuid not null,
  asset_id         uuid,
  priority         public.sla_priority not null default 'medium',
  priority_locked  boolean not null default false,
  sla_hours        integer not null default 24,
  due_at           timestamptz not null default now(),
  status           public.request_status not null default 'open',
  requested_by     uuid references public.profiles (id) on delete set null,
  requester_name   text not null default '',
  requester_email  text,
  requester_phone  text,
  requester_role   public.app_role,
  photo_paths      text[] not null default '{}' check (cardinality(photo_paths) <= 5),
  work_order_id    uuid,
  resolved_at      timestamptz,
  closed_at        timestamptz,
  closed_by        uuid references public.profiles (id) on delete set null,
  close_reason     text check (close_reason is null or length(close_reason) <= 300),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  unique (organization_id, id),
  unique (organization_id, code),
  check ((status = 'closed') = (closed_at is not null)),
  foreign key (organization_id, room_id) references public.rooms (organization_id, id) on delete restrict,
  foreign key (organization_id, asset_id) references public.assets (organization_id, id) on delete restrict,
  foreign key (organization_id, work_order_id)
    references public.work_orders (organization_id, id) on delete set null (work_order_id)
);

create index service_requests_status_idx on public.service_requests (organization_id, status, due_at);
create index service_requests_requested_by_idx on public.service_requests (requested_by, created_at desc);
create index service_requests_room_idx on public.service_requests (organization_id, room_id);
create index service_requests_asset_idx on public.service_requests (organization_id, asset_id);
create index service_requests_work_order_idx on public.service_requests (organization_id, work_order_id);
create index service_requests_closed_by_idx on public.service_requests (closed_by);

-- Which module a kind of request needs, and the kind of job it becomes.
create function private.request_module(k public.request_kind)
returns public.app_module
language sql
immutable
set search_path = ''
as $$
  select case when k in ('housekeeping', 'cleaning') then 'housekeeping'::public.app_module else 'maintenance'::public.app_module end;
$$;

create function private.request_before_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  m record;
  p record;
  a record;
  asset_priority public.sla_priority;
  sub_priority public.sla_priority;
  hours jsonb;
  n integer;
begin
  -- Who raised it comes from the session, never from the form (03 §5).
  select mm.roles into m from public.memberships mm
  where mm.organization_id = new.organization_id and mm.user_id = me;
  if me is null or not found then
    raise exception 'Sign in to raise a request.' using errcode = '42501';
  end if;
  select pr.full_name, pr.email, pr.phone into p from public.profiles pr where pr.id = me;
  new.requested_by := me;
  new.requester_name := coalesce(nullif(trim(p.full_name), ''), p.email, 'Unnamed');
  new.requester_email := p.email;
  new.requester_phone := p.phone;
  new.requester_role := case
    when 'admin' = any (m.roles) then 'admin'::public.app_role
    when m.roles = array['guest']::public.app_role[] then 'guest'::public.app_role
    else (select r from unnest(m.roles) r where r <> 'guest' limit 1)
  end;

  -- Rate limit (03 §5): guests 5 an hour, staff 30, Admins unlimited.
  if new.requester_role <> 'admin' then
    select count(*) into n from public.service_requests s
    where s.requested_by = me and s.organization_id = new.organization_id and s.created_at > now() - interval '1 hour';
    if new.requester_role = 'guest' and n >= 5 then
      raise exception 'You''ve raised 5 requests in the last hour. Try again later, or ask the facility team.' using errcode = '22023';
    elsif n >= 30 then
      raise exception 'You''ve raised 30 requests in the last hour. Try again later.' using errcode = '22023';
    end if;
  end if;

  new.code := private.make_number(new.organization_id, 'request', 'SR', true);
  new.status := 'open';
  new.work_order_id := null;
  new.resolved_at := null;
  new.closed_at := null;
  new.closed_by := null;
  new.close_reason := null;
  new.photo_paths := '{}';
  new.created_at := now();
  new.description := trim(new.description);
  new.title := coalesce(nullif(trim(new.title), ''), left(regexp_replace(new.description, '\s+', ' ', 'g'), 80));

  -- Equipment: only the chosen room's assets; for maintenance, required
  -- when the room has any (03 §5).
  if new.asset_id is not null then
    select x.room_id, x.status, x.sla_priority, sc.sla_priority as sub_priority into a
    from public.assets x join public.sub_categories sc on sc.id = x.sub_category_id
    where x.id = new.asset_id and x.organization_id = new.organization_id;
    if not found or a.room_id <> new.room_id then
      raise exception 'Choose equipment from the room you picked.' using errcode = '22023';
    end if;
    if a.status = 'retired' then
      raise exception 'That equipment is retired. Choose another, or tell the facility team.' using errcode = '22023';
    end if;
    asset_priority := a.sla_priority;
    sub_priority := a.sub_priority;
  elsif private.request_module(new.kind) = 'maintenance' and exists (
    select 1 from public.assets x
    where x.organization_id = new.organization_id and x.room_id = new.room_id and x.status <> 'retired'
  ) then
    raise exception 'Choose the equipment the request is about.' using errcode = '22023';
  end if;

  -- Priority locked to the asset's, else its sub-category's; otherwise the
  -- requester's choice (03 §2).
  new.priority_locked := asset_priority is not null or sub_priority is not null;
  new.priority := coalesce(asset_priority, sub_priority, new.priority, 'medium');

  -- Deadline = now + this client's hours for that priority, kept here.
  select o.sla_hours into hours from public.organizations o where o.id = new.organization_id;
  new.sla_hours := coalesce((hours ->> new.priority::text)::int, 24);
  new.due_at := now() + make_interval(hours => new.sla_hours);
  return new;
end;
$$;

-- Only the database moves a request along (its job, dismissal).
create function private.request_before_update()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- Links may be cleared by their foreign keys (person or job deleted).
  if pg_trigger_depth() > 1
     and (to_jsonb(new) - 'requested_by' - 'closed_by' - 'work_order_id' - 'updated_at')
       = (to_jsonb(old) - 'requested_by' - 'closed_by' - 'work_order_id' - 'updated_at') then
    return new;
  end if;
  if coalesce(current_setting('assetnxg.request_move', true), '') <> 'on' then
    raise exception 'Requests change only through their job or Dismiss.' using errcode = '42501';
  end if;
  return new;
end;
$$;

create trigger service_requests_before_insert before insert on public.service_requests
  for each row execute function private.request_before_insert();
create trigger service_requests_before_update before update on public.service_requests
  for each row execute function private.request_before_update();
create trigger service_requests_updated_at before update on public.service_requests
  for each row execute function private.set_updated_at();
create trigger service_requests_audit after insert or update or delete on public.service_requests
  for each row execute function private.audit_row();

-- Admins hear about every new request (02 "Notifications").
create function private.request_after_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  admin_id uuid;
begin
  for admin_id in
    select m.user_id from public.memberships m
    where m.organization_id = new.organization_id and 'admin' = any (m.roles)
      and not m.support_access and not private.user_is_support(m.user_id)
      and m.user_id is distinct from new.requested_by
  loop
    perform private.notify(
      new.organization_id, admin_id, 'request_raised',
      'New request: ' || new.title,
      new.requester_name || ' · ' || initcap(new.priority::text) || ' priority',
      'service_requests', new.id, new.code
    );
  end loop;
  return null;
end;
$$;

create trigger service_requests_after_insert after insert on public.service_requests
  for each row execute function private.request_after_insert();

-- ─────────────────────────────────────────────────────────────────────────
-- From request to job, and back
-- ─────────────────────────────────────────────────────────────────────────

create function public.request_to_job(
  p_org uuid,
  p_request uuid,
  p_assignee uuid default null,
  p_due date default null,
  p_instructions text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  r record;
  job_kind public.work_kind;
  job uuid;
begin
  if not private.has_role(p_org, 'admin') then
    raise exception 'Only Admins turn requests into jobs.' using errcode = '42501';
  end if;
  select * into r from public.service_requests s where s.id = p_request and s.organization_id = p_org for update;
  if not found then
    raise exception 'This request was removed. Refresh the page.' using errcode = '22023';
  end if;
  if r.status <> 'open' or r.work_order_id is not null then
    raise exception '% already has a job, or is closed.', r.code using errcode = '22023';
  end if;
  job_kind := case when private.request_module(r.kind) = 'housekeeping' then 'housekeeping' else 'corrective' end;
  if not private.org_has_module(p_org, private.work_module(job_kind)) then
    raise exception 'The % module is off for this organisation.', initcap(private.work_module(job_kind)::text) using errcode = '22023';
  end if;

  insert into public.work_orders (
    organization_id, kind, title, asset_id, room_id, priority, source, source_id, due_on, assigned_to, issue_logged, instructions
  ) values (
    p_org, job_kind, r.title, r.asset_id, r.room_id, r.priority, 'service_request', r.id,
    coalesce(p_due, (r.due_at at time zone private.org_time_zone(p_org))::date),
    p_assignee, r.description || ' (' || r.code || ', raised by ' || r.requester_name || ')', nullif(trim(p_instructions), '')
  )
  returning id into job;

  perform set_config('assetnxg.request_move', 'on', true);
  update public.service_requests set work_order_id = job,
    status = case when p_assignee is not null then 'in_progress'::public.request_status else status end
  where id = r.id;
  perform set_config('assetnxg.request_move', '', true);
  return job;
end;
$$;

-- The request follows its job: assigned → In Progress; completed →
-- Resolved (the requester is told); cancelled → Open again, ready for a new job.
create function private.request_follow_job()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  r record;
begin
  if new.source <> 'service_request' or new.source_id is null then
    return null;
  end if;
  select * into r from public.service_requests s
  where s.id = new.source_id and s.organization_id = new.organization_id and s.work_order_id = new.id;
  if not found or r.status = 'closed' then
    return null;
  end if;

  perform set_config('assetnxg.request_move', 'on', true);
  if new.status = 'completed' and r.status <> 'resolved' then
    update public.service_requests set status = 'resolved', resolved_at = now() where id = r.id;
    if r.requested_by is not null then
      perform private.notify(
        new.organization_id, r.requested_by, 'request_resolved',
        'Your request is resolved: ' || r.title,
        coalesce(new.solution, 'The job is complete.'),
        'service_requests', r.id, r.code
      );
    end if;
  elsif new.status = 'cancelled' then
    update public.service_requests set status = 'open', work_order_id = null where id = r.id;
  elsif new.assigned_to is not null and r.status = 'open' then
    update public.service_requests set status = 'in_progress' where id = r.id;
  end if;
  perform set_config('assetnxg.request_move', '', true);
  return null;
end;
$$;

create trigger work_orders_request_follow after insert or update on public.work_orders
  for each row execute function private.request_follow_job();

-- Dismiss: close without a job, with a reason the requester sees.
create function public.dismiss_request(p_org uuid, p_request uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  r record;
  why text := nullif(trim(p_reason), '');
begin
  if not private.has_role(p_org, 'admin') then
    raise exception 'Only Admins dismiss requests.' using errcode = '42501';
  end if;
  if why is null then
    raise exception 'Say why the request is closed. The requester will see it.' using errcode = '22023';
  end if;
  select * into r from public.service_requests s where s.id = p_request and s.organization_id = p_org for update;
  if not found then
    raise exception 'This request was removed. Refresh the page.' using errcode = '22023';
  end if;
  if r.status in ('resolved', 'closed') then
    raise exception '% is already %.', r.code, r.status using errcode = '22023';
  end if;
  if r.work_order_id is not null and exists (
    select 1 from public.work_orders w where w.id = r.work_order_id and w.status in ('scheduled', 'in_progress')
  ) then
    raise exception '% has a job open. Cancel the job first.', r.code using errcode = '22023';
  end if;

  perform set_config('assetnxg.request_move', 'on', true);
  update public.service_requests
  set status = 'closed', closed_at = now(), closed_by = auth.uid(), close_reason = left(why, 300)
  where id = r.id;
  perform set_config('assetnxg.request_move', '', true);

  if r.requested_by is not null and r.requested_by is distinct from auth.uid() then
    perform private.notify(
      p_org, r.requested_by, 'request_closed',
      'Your request was closed: ' || r.title, left(why, 300),
      'service_requests', r.id, r.code
    );
  end if;
end;
$$;

-- ─────────────────────────────────────────────────────────────────────────
-- Row-level security: Admins see all; requesters their own; the person
-- assigned to a request's job sees it. Anyone in the client (guests too)
-- may raise one. Only with the request's module on.
-- ─────────────────────────────────────────────────────────────────────────

alter table public.service_requests enable row level security;

create policy "read service requests" on public.service_requests for select to authenticated
  using (
    (
      organization_id in (select private.my_org_ids_with_role(array['admin']::public.app_role[]))
      or (requested_by = (select auth.uid()) and organization_id in (select private.my_org_ids()))
      or exists (
        select 1 from public.work_orders w
        where w.id = work_order_id and w.assigned_to = (select auth.uid())
      )
    )
    and private.org_has_module(organization_id, private.request_module(kind))
  );
create policy "members raise service requests" on public.service_requests for insert to authenticated
  with check (
    organization_id in (select private.my_org_ids())
    and private.org_has_module(organization_id, private.request_module(kind))
  );

revoke all on public.service_requests from anon;
revoke insert, update, delete on public.service_requests from authenticated;
grant insert (organization_id, kind, title, description, room_id, asset_id, priority) on public.service_requests to authenticated;

revoke execute on function
  private.request_before_insert(),
  private.request_before_update(),
  private.request_after_insert(),
  private.request_follow_job()
from public, anon, authenticated;
revoke execute on function public.set_sla_hours(uuid, integer, integer, integer, integer) from public, anon;
revoke execute on function public.request_to_job(uuid, uuid, uuid, date, text) from public, anon;
revoke execute on function public.dismiss_request(uuid, uuid, text) from public, anon;
grant execute on function public.set_sla_hours(uuid, integer, integer, integer, integer) to authenticated;
grant execute on function public.request_to_job(uuid, uuid, uuid, date, text) to authenticated;
grant execute on function public.dismiss_request(uuid, uuid, text) to authenticated;
