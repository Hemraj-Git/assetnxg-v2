-- AssetNXG v2 · PM schedules (Phase 3, Maintenance module)
-- Rules: 03 §2 (several schedules per asset, never the same template twice;
-- an Admin starts one for many assets at once, max 500; the first date
-- can't change afterwards and is at most 2 years ahead; "Not scheduled";
-- the database makes the next job when one is completed, from the date it
-- was actually done; never twice; retiring an asset cancels its jobs not
-- yet started and ends its schedules), 02 "Preventive" (result "N
-- scheduled, M skipped" with reasons).
--
-- - A schedule = asset + PM checklist template + first due date. Starting
--   it makes the first job (Scheduled, Pending Assignment). Completing a
--   scheduled job makes the next: due = day done (IST) + the interval,
--   same template (its current checklist), asset and priority.
-- - Inspection schedules join with inspections (kind 'inspection').
-- - Stopping a schedule (owner to confirm: not in v1) ends it and cancels
--   its job not yet started; work under way finishes but makes no next job.

create table public.schedules (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations (id) on delete cascade,
  asset_id         uuid not null,
  template_id      uuid,
  kind             public.checklist_kind not null default 'pm' check (kind = 'pm'),
  first_due_on     date not null,
  priority         public.sla_priority not null default 'medium',
  ended_at         timestamptz,
  end_reason       text check (end_reason is null or length(end_reason) <= 200),
  created_by       uuid references public.profiles (id) on delete set null,
  created_at       timestamptz not null default now(),
  unique (organization_id, id),
  check ((ended_at is null) = (end_reason is null)),
  foreign key (organization_id, asset_id) references public.assets (organization_id, id) on delete cascade,
  foreign key (organization_id, template_id)
    references public.checklist_templates (organization_id, id) on delete set null (template_id)
);

-- One running schedule per asset and template.
create unique index schedules_running_idx on public.schedules (asset_id, template_id) where ended_at is null;
create index schedules_template_idx on public.schedules (organization_id, template_id);
create index schedules_created_by_idx on public.schedules (created_by);

-- Ended schedules are history; only ending one changes it.
create function private.schedule_before_write()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.ended_at is not null then
    -- Links may be cleared by their foreign keys (template or person
    -- deleted); nothing else changes.
    if pg_trigger_depth() > 1
       and (to_jsonb(new) - 'template_id' - 'created_by') = (to_jsonb(old) - 'template_id' - 'created_by')
       and (new.template_id is not distinct from old.template_id or new.template_id is null)
       and (new.created_by is not distinct from old.created_by or new.created_by is null) then
      return new;
    end if;
    raise exception 'This schedule has ended.' using errcode = '22023';
  end if;
  return new;
end;
$$;

-- Starting is done by start_schedules() (a nested write), never by a direct insert.
create function private.schedule_guard_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if coalesce(current_setting('assetnxg.start_schedule', true), '') <> 'on' then
    raise exception 'Start schedules with "Start schedule".' using errcode = '42501';
  end if;
  new.created_by := auth.uid();
  new.created_at := now();
  new.ended_at := null;
  new.end_reason := null;
  return new;
end;
$$;

create trigger schedules_before_insert before insert on public.schedules
  for each row execute function private.schedule_guard_insert();
create trigger schedules_before_update before update on public.schedules
  for each row execute function private.schedule_before_write();
create trigger schedules_audit after insert or update or delete on public.schedules
  for each row execute function private.audit_row();

-- ─────────────────────────────────────────────────────────────────────────
-- Start a schedule for many assets at once. Runs as the caller (Admins of
-- this client, Maintenance on); returns one line per asset: scheduled, or
-- skipped with the reason.
-- ─────────────────────────────────────────────────────────────────────────

create function public.start_schedules(p_org uuid, p_template uuid, p_asset_ids uuid[], p_first_due date)
returns table (asset_id uuid, asset_code text, result text, job_id uuid)
language plpgsql
security invoker
set search_path = ''
as $
#variable_conflict use_column
declare
  t record;
  a record;
  s_id uuid;
  w_id uuid;
  today date := private.org_today(p_org);
begin
  if not private.has_role(p_org, 'admin') then
    raise exception 'Only Admins start schedules.' using errcode = '42501';
  end if;
  if cardinality(p_asset_ids) = 0 then
    raise exception 'Choose at least one asset.' using errcode = '22023';
  end if;
  if cardinality(p_asset_ids) > 500 then
    raise exception 'Start up to 500 assets at a time.' using errcode = '22023';
  end if;
  if p_first_due is null or p_first_due < today then
    raise exception 'The first job can''t be due before today.' using errcode = '22023';
  end if;
  if p_first_due > (today + interval '2 years')::date then
    raise exception 'The first job must be due within 2 years.' using errcode = '22023';
  end if;

  select c.id, c.title, c.repeats, c.kind into t
  from public.checklist_templates c
  where c.id = p_template and c.organization_id = p_org;
  if not found or t.kind <> 'pm' then
    raise exception 'Choose a PM checklist of this organisation.' using errcode = '23503';
  end if;

  for a in
    select x.id, x.code, x.status, coalesce(x.sla_priority, sc.sla_priority, 'medium') as priority,
           exists (
             select 1 from public.schedules s
             where s.asset_id = x.id and s.template_id = p_template and s.ended_at is null
           ) as running
    from public.assets x
    join public.sub_categories sc on sc.id = x.sub_category_id
    where x.organization_id = p_org and x.id = any (p_asset_ids)
    order by x.code
  loop
    asset_id := a.id;
    asset_code := a.code;
    job_id := null;
    if a.status = 'retired' then
      result := 'Skipped: the asset is retired.';
    elsif a.running then
      result := 'Skipped: already running this checklist.';
    else
      perform set_config('assetnxg.start_schedule', 'on', true);
      insert into public.schedules (organization_id, asset_id, template_id, first_due_on, priority)
      values (p_org, a.id, p_template, p_first_due, a.priority)
      returning id into s_id;
      perform set_config('assetnxg.start_schedule', '', true);

      insert into public.work_orders (organization_id, kind, title, asset_id, priority, source, source_id, template_id, due_on)
      values (p_org, 'preventive', t.title, a.id, a.priority, 'scheduled', s_id, p_template, p_first_due)
      returning id into w_id;
      job_id := w_id;
      result := 'Scheduled';
    end if;
    return next;
  end loop;
end;
$$;

-- Stop a schedule: end it and cancel its job not yet started.
create function public.stop_schedule(p_org uuid, p_schedule uuid, p_reason text)
returns integer
language plpgsql
security invoker
set search_path = ''
as $$
declare
  n integer;
  why text := nullif(trim(p_reason), '');
begin
  if why is null then
    raise exception 'Say why the schedule is stopped.' using errcode = '22023';
  end if;
  update public.schedules
  set ended_at = now(), end_reason = left(why, 200)
  where id = p_schedule and organization_id = p_org and ended_at is null;
  get diagnostics n = row_count;
  if n = 0 then
    return 0;
  end if;
  update public.work_orders
  set status = 'cancelled', cancel_reason = left('Schedule stopped: ' || why, 300)
  where organization_id = p_org and source = 'scheduled' and source_id = p_schedule and status = 'scheduled';
  return n;
end;
$$;

-- ─────────────────────────────────────────────────────────────────────────
-- Follow-ups and retirement (03 §2), whoever saves.
-- ─────────────────────────────────────────────────────────────────────────

-- A completed scheduled job makes the next one: due = day done + interval.
create function private.schedule_next_job()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  s record;
  done_on date;
  next_due date;
begin
  if new.kind <> 'preventive' or new.source <> 'scheduled' or new.source_id is null
     or new.status <> 'completed' or old.status = 'completed' or new.repeats is null then
    return null;
  end if;
  select x.* into s from public.schedules x
  where x.id = new.source_id and x.organization_id = new.organization_id;
  if not found or s.ended_at is not null or s.template_id is null then
    return null;
  end if;
  -- Never twice: a schedule has at most one open job.
  if exists (
    select 1 from public.work_orders w
    where w.organization_id = new.organization_id and w.source = 'scheduled' and w.source_id = s.id
      and w.status in ('scheduled', 'in_progress')
  ) then
    return null;
  end if;
  if exists (select 1 from public.assets a where a.id = new.asset_id and a.status = 'retired') then
    return null;
  end if;

  done_on := (new.completed_at at time zone private.org_time_zone(new.organization_id))::date;
  next_due := case new.repeats
    when 'weekly' then done_on + 7
    when 'monthly' then (done_on + interval '1 month')::date
    when 'quarterly' then (done_on + interval '3 months')::date
    when 'half_yearly' then (done_on + interval '6 months')::date
    else (done_on + interval '1 year')::date
  end;

  insert into public.work_orders (organization_id, kind, title, asset_id, priority, source, source_id, template_id, due_on)
  select new.organization_id, 'preventive', c.title, new.asset_id, s.priority, 'scheduled', s.id, s.template_id, next_due
  from public.checklist_templates c where c.id = s.template_id;
  return null;
end;
$$;

create trigger work_orders_schedule_next after update of status on public.work_orders
  for each row execute function private.schedule_next_job();

-- Retiring an asset: its jobs not yet started are cancelled and its
-- schedules end; work under way finishes but makes no next job.
create function private.asset_retired_schedules()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.status <> 'retired' or old.status = 'retired' then
    return null;
  end if;
  update public.schedules
  set ended_at = now(), end_reason = 'Asset retired'
  where organization_id = new.organization_id and asset_id = new.id and ended_at is null;
  update public.work_orders
  set status = 'cancelled', cancel_reason = 'Asset retired'
  where organization_id = new.organization_id and asset_id = new.id and kind = 'preventive' and status = 'scheduled';
  return null;
end;
$$;

create trigger assets_retired_schedules after update of status on public.assets
  for each row execute function private.asset_retired_schedules();

-- A template with a running schedule (or an open job) can't be deleted.
create or replace function private.template_before_delete()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  names text;
  n integer;
begin
  if not exists (select 1 from public.organizations o where o.id = old.organization_id) then
    return old;
  end if;
  select count(*), string_agg(s.name::text, ', ' order by s.name) into n, names
  from public.sub_categories s
  where s.organization_id = old.organization_id and s.template_ids @> array[old.id];
  if n > 0 then
    raise exception 'Used by % (%). Remove it there first.',
      case when n = 1 then '1 sub-category' else n || ' sub-categories' end, names
      using errcode = '23503';
  end if;
  select count(*) into n from public.schedules s
  where s.organization_id = old.organization_id and s.template_id = old.id and s.ended_at is null;
  if n > 0 then
    raise exception '% still % it. Stop them first.',
      case when n = 1 then '1 running schedule' else n || ' running schedules' end,
      case when n = 1 then 'uses' else 'use' end
      using errcode = '23503';
  end if;
  select count(*) into n from public.work_orders w
  where w.organization_id = old.organization_id and w.template_id = old.id
    and w.status in ('scheduled', 'in_progress');
  if n > 0 then
    raise exception '% still % it. Finish or cancel them first.',
      case when n = 1 then '1 open job' else n || ' open jobs' end,
      case when n = 1 then 'uses' else 'use' end
      using errcode = '23503';
  end if;
  return old;
end;
$$;

-- ─────────────────────────────────────────────────────────────────────────
-- Row-level security: staff read (the field app shows schedules); Admins
-- end them; only start_schedules() adds them. Maintenance module.
-- ─────────────────────────────────────────────────────────────────────────

alter table public.schedules enable row level security;

create policy "staff read schedules" on public.schedules for select to authenticated
  using (
    organization_id in (select private.my_staff_org_ids())
    and (select private.org_has_module(organization_id, 'maintenance'))
  );
create policy "admins start schedules" on public.schedules for insert to authenticated
  with check (
    organization_id in (select private.my_org_ids_with_role(array['admin']::public.app_role[]))
    and (select private.org_has_module(organization_id, 'maintenance'))
  );
create policy "admins end schedules" on public.schedules for update to authenticated
  using (
    organization_id in (select private.my_org_ids_with_role(array['admin']::public.app_role[]))
    and (select private.org_has_module(organization_id, 'maintenance'))
  )
  with check (
    organization_id in (select private.my_org_ids_with_role(array['admin']::public.app_role[]))
    and (select private.org_has_module(organization_id, 'maintenance'))
  );

revoke all on public.schedules from anon;
revoke insert, update, delete on public.schedules from authenticated;
grant insert (organization_id, asset_id, template_id, first_due_on, priority) on public.schedules to authenticated;
grant update (ended_at, end_reason) on public.schedules to authenticated;

revoke execute on function
  private.schedule_before_write(),
  private.schedule_guard_insert(),
  private.schedule_next_job(),
  private.asset_retired_schedules()
from public, anon, authenticated;
revoke execute on function public.start_schedules(uuid, uuid, uuid[], date) from public, anon;
revoke execute on function public.stop_schedule(uuid, uuid, text) from public, anon;
grant execute on function public.start_schedules(uuid, uuid, uuid[], date) to authenticated;
grant execute on function public.stop_schedule(uuid, uuid, text) to authenticated;
