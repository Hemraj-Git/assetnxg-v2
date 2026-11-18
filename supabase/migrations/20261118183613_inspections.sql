-- AssetNXG v2 · inspections (Phase 3, Inspections module)
-- Rules: 02 "Inspections"; 03 §1 (INSP-YYYY-####, IST year, by the
-- database), §2 (a completed inspection makes the next one; a failed
-- inspection makes a corrective job, unassigned, source "Failed inspection",
-- linked; the inspection keeps template_version; retiring an asset stops
-- its inspections not yet started), §3 ("Can start from"), §8 (Scheduled →
-- In Progress → Completed; result Pass / Fail / Not applicable; any staff
-- member can inspect; checkpoints Pass / Fail with "What is wrong" on Fail,
-- photo where required; compliance = passed ÷ completed).
--
-- - v1 deleted inspections not yet started when an asset was retired; v2
--   cancels them instead (status Cancelled with the reason), so the record
--   and its number stay.
-- - The result is worked out when the inspection is completed: Fail if any
--   checkpoint failed, Not applicable if every answered checkpoint was N/A,
--   otherwise Pass.
-- - Admins assign and can conduct an inspection from the desk; the field
--   app's flow (start / end photos, photos per checkpoint) comes through
--   functions with the field app. Photo-required checkpoints need a photo.
-- - Schedules: start_schedules() now also takes inspection checklists (it
--   makes the first inspection); completing one makes the next.

create type public.inspection_status as enum ('scheduled', 'in_progress', 'completed', 'cancelled');
create type public.inspection_result as enum ('pass', 'fail', 'not_applicable');

create table public.inspections (
  id                 uuid primary key default gen_random_uuid(),
  organization_id    uuid not null references public.organizations (id) on delete cascade,
  code               text not null default '',
  title              text not null check (length(trim(title)) between 1 and 160),
  asset_id           uuid,
  room_id            uuid,
  template_id        uuid,
  template_version   integer,
  repeats            public.repeat_interval,
  checklist          jsonb not null default '[]'::jsonb check (private.valid_checklist_items(checklist)),
  responses          jsonb not null default '{}'::jsonb check (jsonb_typeof(responses) = 'object'),
  source             public.work_source not null default 'routine' check (source in ('scheduled', 'routine')),
  source_id          uuid,
  due_on             date not null,
  assigned_to        uuid references public.profiles (id) on delete set null,
  assigned_at        timestamptz,
  instructions       text check (instructions is null or length(instructions) <= 2000),
  remarks            text check (remarks is null or length(remarks) <= 2000),
  status             public.inspection_status not null default 'scheduled',
  result             public.inspection_result,
  start_photo        text,
  end_photo          text,
  started_at         timestamptz,
  completed_at       timestamptz,
  cancelled_at       timestamptz,
  cancel_reason      text check (cancel_reason is null or length(cancel_reason) <= 300),
  corrective_job_id  uuid,
  created_by         uuid references public.profiles (id) on delete set null,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  unique (organization_id, id),
  unique (organization_id, code),
  check ((status = 'completed') = (completed_at is not null)),
  check ((status = 'completed') = (result is not null)),
  check ((status = 'cancelled') = (cancelled_at is not null)),
  check (asset_id is not null or room_id is not null),
  foreign key (organization_id, asset_id) references public.assets (organization_id, id) on delete restrict,
  foreign key (organization_id, room_id) references public.rooms (organization_id, id) on delete restrict,
  foreign key (organization_id, template_id)
    references public.checklist_templates (organization_id, id) on delete set null (template_id),
  foreign key (organization_id, corrective_job_id)
    references public.work_orders (organization_id, id) on delete set null (corrective_job_id)
);

create index inspections_status_idx on public.inspections (organization_id, status, due_on);
create index inspections_assigned_idx on public.inspections (assigned_to, status);
create index inspections_asset_idx on public.inspections (organization_id, asset_id);
create index inspections_room_idx on public.inspections (organization_id, room_id);
create index inspections_template_idx on public.inspections (organization_id, template_id);
create index inspections_source_idx on public.inspections (organization_id, source_id);
create index inspections_corrective_idx on public.inspections (organization_id, corrective_job_id);
create index inspections_created_by_idx on public.inspections (created_by);

-- What still stops an inspection from being completed, or null. A failed
-- checkpoint needs "What is wrong"; required ones an answer; photo ones a photo.
create function private.inspection_gap(items jsonb, responses jsonb)
returns text
language sql
immutable
set search_path = ''
as $$
  select msg from (
    select case
      when (e ->> 'mandatory')::boolean and coalesce(nullif(trim(responses -> (e ->> 'key') ->> 'value'), ''), '') = ''
        then 'Answer “' || (e ->> 'text') || '” first.'
      when responses -> (e ->> 'key') ->> 'value' = 'fail'
           and coalesce(nullif(trim(responses -> (e ->> 'key') ->> 'remarks'), ''), '') = ''
        then 'Say what is wrong for “' || (e ->> 'text') || '”.'
      when (e ->> 'photo_required')::boolean
           and coalesce(nullif(responses -> (e ->> 'key') ->> 'value', ''), 'na') <> 'na'
           and coalesce(nullif(responses -> (e ->> 'key') ->> 'photo', ''), '') = ''
        then 'Add the photo for “' || (e ->> 'text') || '” first.'
    end as msg
    from jsonb_array_elements(items) e
  ) gaps
  where msg is not null
  limit 1;
$$;

-- Fail if any checkpoint failed; N/A if every answer was N/A; else Pass.
create function private.inspection_outcome(items jsonb, responses jsonb)
returns public.inspection_result
language sql
immutable
set search_path = ''
as $$
  with answers as (
    select coalesce(responses -> (e ->> 'key') ->> 'value', '') as v
    from jsonb_array_elements(items) e
  )
  select case
    when exists (select 1 from answers where v = 'fail') then 'fail'::public.inspection_result
    when exists (select 1 from answers where v <> '') and not exists (select 1 from answers where v not in ('', 'na'))
      then 'not_applicable'::public.inspection_result
    else 'pass'::public.inspection_result
  end;
$$;

create function private.inspection_before_write()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  t record;
  a record;
  today date;
  opens date;
  gap text;
begin
  -- Links cleared by their foreign keys (template, person, job deleted),
  -- and the corrective job linked by the after-trigger below.
  if tg_op = 'UPDATE' and pg_trigger_depth() > 1
     and (to_jsonb(new) - 'template_id' - 'assigned_to' - 'created_by' - 'corrective_job_id' - 'updated_at')
       = (to_jsonb(old) - 'template_id' - 'assigned_to' - 'created_by' - 'corrective_job_id' - 'updated_at')
     and (new.template_id is not distinct from old.template_id or new.template_id is null)
     and (new.assigned_to is not distinct from old.assigned_to or new.assigned_to is null)
     and (new.created_by is not distinct from old.created_by or new.created_by is null)
     and (new.corrective_job_id is not distinct from old.corrective_job_id or new.corrective_job_id is null
          or coalesce(current_setting('assetnxg.inspection_link', true), '') = 'on') then
    return new;
  end if;

  today := private.org_today(new.organization_id);

  if tg_op = 'INSERT' then
    new.created_by := auth.uid();
    new.created_at := now();
    if new.status <> 'scheduled' then
      raise exception 'A new inspection starts as Scheduled.' using errcode = '22023';
    end if;
    select c.kind, c.items, c.repeats, c.version, c.title into t
    from public.checklist_templates c
    where c.id = new.template_id and c.organization_id = new.organization_id;
    if new.template_id is null or not found or t.kind <> 'inspection' then
      raise exception 'Choose an inspection checklist of this organisation.' using errcode = '23503';
    end if;
    new.checklist := t.items;
    new.template_version := t.version;
    new.repeats := case when new.source = 'scheduled' then t.repeats else null end;
    new.title := coalesce(nullif(trim(new.title), ''), t.title);
    new.code := private.make_number(new.organization_id, 'inspection', 'INSP', true);
    new.responses := '{}'::jsonb;
    new.result := null;
    new.corrective_job_id := null;
  else
    if old.status in ('completed', 'cancelled') then
      raise exception 'This inspection is %; it can''t be changed.',
        case when old.status = 'completed' then 'completed' else 'cancelled' end
        using errcode = '22023';
    end if;
    new.organization_id := old.organization_id;
    new.code := old.code;
    new.template_id := old.template_id;
    new.template_version := old.template_version;
    new.repeats := old.repeats;
    new.checklist := old.checklist;
    new.source := old.source;
    new.source_id := old.source_id;
    new.created_by := old.created_by;
    new.created_at := old.created_at;
    new.started_at := old.started_at;
    new.completed_at := old.completed_at;
    new.cancelled_at := old.cancelled_at;
    new.corrective_job_id := old.corrective_job_id;
    if new.status = old.status then
      new.result := old.result;
    end if;
  end if;

  new.title := trim(new.title);
  new.instructions := nullif(trim(new.instructions), '');
  new.remarks := nullif(trim(new.remarks), '');
  new.cancel_reason := nullif(trim(new.cancel_reason), '');

  if new.asset_id is not null then
    select x.room_id, x.status into a from public.assets x
    where x.id = new.asset_id and x.organization_id = new.organization_id;
    if not found then
      raise exception 'Choose an asset of this organisation.' using errcode = '23503';
    end if;
    if tg_op = 'INSERT' and a.status = 'retired' then
      raise exception 'This asset is retired; it takes no new inspections.' using errcode = '22023';
    end if;
    new.room_id := coalesce(new.room_id, a.room_id);
  end if;
  if new.asset_id is null and new.room_id is null then
    raise exception 'Choose the asset or the room to inspect.' using errcode = '22023';
  end if;

  -- Any staff member can inspect (03 §8).
  if new.assigned_to is distinct from (case when tg_op = 'UPDATE' then old.assigned_to end) then
    if new.assigned_to is not null then
      if not private.is_staff_member(new.organization_id, new.assigned_to) then
        raise exception 'Assign it to a staff member of this organisation.' using errcode = '22023';
      end if;
      new.assigned_at := now();
    else
      if tg_op = 'UPDATE' and old.status = 'in_progress' then
        raise exception 'An inspection under way needs someone assigned. Reassign it instead.' using errcode = '22023';
      end if;
      new.assigned_at := null;
    end if;
  elsif tg_op = 'UPDATE' then
    new.assigned_at := old.assigned_at;
  end if;

  if tg_op = 'UPDATE' and new.status <> old.status then
    if new.status = 'scheduled' then
      raise exception 'An inspection can''t go back to Scheduled.' using errcode = '22023';
    end if;
    if new.status in ('in_progress', 'completed') then
      if new.assigned_to is null then
        raise exception 'Assign someone first.' using errcode = '22023';
      end if;
      opens := private.can_start_from(new.due_on, new.repeats);
      if opens is not null and today < opens then
        raise exception 'This inspection can start from %.', to_char(opens, 'DD-MM-YYYY') using errcode = '22023';
      end if;
    end if;
    if new.status = 'in_progress' then
      new.started_at := now();
    elsif new.status = 'completed' then
      gap := private.inspection_gap(new.checklist, new.responses);
      if gap is not null then
        raise exception '%', gap using errcode = '22023';
      end if;
      new.result := private.inspection_outcome(new.checklist, new.responses);
      new.started_at := coalesce(new.started_at, now());
      new.completed_at := now();
    elsif new.status = 'cancelled' then
      if new.cancel_reason is null then
        raise exception 'Say why the inspection is cancelled.' using errcode = '22023';
      end if;
      new.cancelled_at := now();
    end if;
  end if;
  if new.status <> 'completed' then
    new.result := null;
  end if;

  return new;
end;
$$;

create trigger inspections_before_write before insert or update on public.inspections
  for each row execute function private.inspection_before_write();
create trigger inspections_updated_at before update on public.inspections
  for each row execute function private.set_updated_at();
create trigger inspections_audit after insert or update or delete on public.inspections
  for each row execute function private.audit_row();

-- After a save: tell the person newly assigned; on completion make the
-- corrective job (failed) and the next inspection (scheduled).
create function private.inspection_after_write()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  s record;
  done_on date;
  next_due date;
  job uuid;
  failures text;
  prio public.sla_priority;
begin
  if new.assigned_to is not null
     and (tg_op = 'INSERT' or new.assigned_to is distinct from old.assigned_to)
     and new.status in ('scheduled', 'in_progress')
     and new.assigned_to is distinct from auth.uid() then
    perform private.notify(
      new.organization_id, new.assigned_to, 'inspection_assigned',
      'Inspection assigned: ' || new.title,
      'Due ' || to_char(new.due_on, 'DD-MM-YYYY'),
      'inspections', new.id, new.code
    );
  end if;

  if tg_op <> 'UPDATE' or new.status <> 'completed' or old.status = 'completed' then
    return null;
  end if;

  -- Failed → a corrective job, unassigned, linked (03 §2).
  if new.result = 'fail' and new.corrective_job_id is null
     and private.org_has_module(new.organization_id, 'maintenance') then
    select string_agg('• ' || (e ->> 'text') || coalesce(': ' || nullif(trim(new.responses -> (e ->> 'key') ->> 'remarks'), ''), ''), E'\n')
    into failures
    from jsonb_array_elements(new.checklist) e
    where new.responses -> (e ->> 'key') ->> 'value' = 'fail';
    select coalesce(x.sla_priority, sc.sla_priority, 'high') into prio
    from public.assets x join public.sub_categories sc on sc.id = x.sub_category_id
    where x.id = new.asset_id;

    insert into public.work_orders (organization_id, kind, title, asset_id, room_id, priority, source, source_id, due_on, issue_logged)
    values (
      new.organization_id, 'corrective', left('Failed inspection: ' || new.title, 160), new.asset_id, new.room_id,
      coalesce(prio, 'high'), 'failed_inspection', new.id, private.org_today(new.organization_id),
      left('Found in ' || new.code || E':\n' || coalesce(failures, 'See the inspection.'), 2000)
    )
    returning id into job;
    perform set_config('assetnxg.inspection_link', 'on', true);
    update public.inspections set corrective_job_id = job where id = new.id;
    perform set_config('assetnxg.inspection_link', '', true);
  end if;

  -- Scheduled → the next inspection: due = day done + interval.
  if new.source = 'scheduled' and new.source_id is not null and new.repeats is not null then
    select x.* into s from public.schedules x
    where x.id = new.source_id and x.organization_id = new.organization_id;
    if found and s.ended_at is null and s.template_id is not null
       and not exists (
         select 1 from public.inspections i
         where i.organization_id = new.organization_id and i.source = 'scheduled' and i.source_id = s.id
           and i.status in ('scheduled', 'in_progress')
       )
       and not exists (select 1 from public.assets a where a.id = new.asset_id and a.status = 'retired') then
      done_on := (new.completed_at at time zone private.org_time_zone(new.organization_id))::date;
      next_due := case new.repeats
        when 'weekly' then done_on + 7
        when 'monthly' then (done_on + interval '1 month')::date
        when 'quarterly' then (done_on + interval '3 months')::date
        when 'half_yearly' then (done_on + interval '6 months')::date
        else (done_on + interval '1 year')::date
      end;
      insert into public.inspections (organization_id, title, asset_id, room_id, template_id, source, source_id, due_on)
      values (new.organization_id, '', new.asset_id, new.room_id, s.template_id, 'scheduled', s.id, next_due);
    end if;
  end if;
  return null;
end;
$$;

create trigger inspections_after_write after insert or update on public.inspections
  for each row execute function private.inspection_after_write();

-- ─────────────────────────────────────────────────────────────────────────
-- Schedules: inspection checklists too.
-- ─────────────────────────────────────────────────────────────────────────

create or replace function public.start_schedules(p_org uuid, p_template uuid, p_asset_ids uuid[], p_first_due date)
returns table (asset_id uuid, asset_code text, result text, job_id uuid)
language plpgsql
security invoker
set search_path = ''
as $$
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
  if not found then
    raise exception 'Choose a checklist of this organisation.' using errcode = '23503';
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
      insert into public.schedules (organization_id, asset_id, template_id, kind, first_due_on, priority)
      values (p_org, a.id, p_template, t.kind, p_first_due, a.priority)
      returning id into s_id;
      perform set_config('assetnxg.start_schedule', '', true);

      if t.kind = 'pm' then
        insert into public.work_orders (organization_id, kind, title, asset_id, priority, source, source_id, template_id, due_on)
        values (p_org, 'preventive', t.title, a.id, a.priority, 'scheduled', s_id, p_template, p_first_due)
        returning id into w_id;
      else
        insert into public.inspections (organization_id, title, asset_id, template_id, source, source_id, due_on)
        values (p_org, t.title, a.id, p_template, 'scheduled', s_id, p_first_due)
        returning id into w_id;
      end if;
      job_id := w_id;
      result := 'Scheduled';
    end if;
    return next;
  end loop;
end;
$$;

-- Schedules of either kind; each needs its checklist's module.
grant insert (kind) on public.schedules to authenticated;
alter policy "staff read schedules" on public.schedules
  using (
    organization_id in (select private.my_staff_org_ids())
    and private.org_has_module(organization_id, private.template_module(kind))
  );
alter policy "admins start schedules" on public.schedules
  with check (
    organization_id in (select private.my_org_ids_with_role(array['admin']::public.app_role[]))
    and private.org_has_module(organization_id, private.template_module(kind))
  );
alter policy "admins end schedules" on public.schedules
  using (
    organization_id in (select private.my_org_ids_with_role(array['admin']::public.app_role[]))
    and private.org_has_module(organization_id, private.template_module(kind))
  )
  with check (
    organization_id in (select private.my_org_ids_with_role(array['admin']::public.app_role[]))
    and private.org_has_module(organization_id, private.template_module(kind))
  );

-- Stopping cancels the schedule's PM job or inspection not yet started.
create or replace function public.stop_schedule(p_org uuid, p_schedule uuid, p_reason text)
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
  update public.inspections
  set status = 'cancelled', cancel_reason = left('Schedule stopped: ' || why, 300)
  where organization_id = p_org and source = 'scheduled' and source_id = p_schedule and status = 'scheduled';
  return n;
end;
$$;

-- Retiring an asset also stops its inspections not yet started.
create or replace function private.asset_retired_schedules()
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
  update public.inspections
  set status = 'cancelled', cancel_reason = 'Asset retired'
  where organization_id = new.organization_id and asset_id = new.id and status = 'scheduled';
  return null;
end;
$$;

-- Templates, assets and rooms used by inspections: plain reasons.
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
  select count(*) into n from (
    select 1 from public.work_orders w
    where w.organization_id = old.organization_id and w.template_id = old.id and w.status in ('scheduled', 'in_progress')
    union all
    select 1 from public.inspections i
    where i.organization_id = old.organization_id and i.template_id = old.id and i.status in ('scheduled', 'in_progress')
  ) open_items;
  if n > 0 then
    raise exception '% still % it. Finish or cancel them first.',
      case when n = 1 then '1 open job or inspection' else n || ' open jobs or inspections' end,
      case when n = 1 then 'uses' else 'use' end
      using errcode = '23503';
  end if;
  return old;
end;
$$;

create function private.inspection_refs_before_delete()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  n integer;
begin
  if not exists (select 1 from public.organizations o where o.id = old.organization_id) then
    return old;
  end if;
  if tg_table_name = 'assets' then
    select count(*) into n from public.inspections i where i.asset_id = old.id;
  else
    select count(*) into n from public.inspections i where i.room_id = old.id;
  end if;
  if n > 0 then
    raise exception 'This % has % on record, so it can''t be deleted.%',
      case when tg_table_name = 'assets' then 'asset' else 'room' end,
      case when n = 1 then '1 inspection' else n || ' inspections' end,
      case when tg_table_name = 'assets' then ' Retire it instead.' else '' end
      using errcode = '23503';
  end if;
  return old;
end;
$$;

create trigger assets_before_delete_inspections before delete on public.assets
  for each row execute function private.inspection_refs_before_delete();
create trigger rooms_before_delete_inspections before delete on public.rooms
  for each row execute function private.inspection_refs_before_delete();

-- ─────────────────────────────────────────────────────────────────────────
-- Row-level security: Admins run every inspection; the person assigned
-- sees their own. Inspections module. Nobody deletes (cancel instead).
-- ─────────────────────────────────────────────────────────────────────────

alter table public.inspections enable row level security;

create policy "admins and inspectors read inspections" on public.inspections for select to authenticated
  using (
    (
      organization_id in (select private.my_org_ids_with_role(array['admin']::public.app_role[]))
      or (assigned_to = (select auth.uid()) and organization_id in (select private.my_staff_org_ids()))
    )
    and (select private.org_has_module(organization_id, 'inspections'))
  );
create policy "admins add inspections" on public.inspections for insert to authenticated
  with check (
    organization_id in (select private.my_org_ids_with_role(array['admin']::public.app_role[]))
    and (select private.org_has_module(organization_id, 'inspections'))
  );
create policy "admins change inspections" on public.inspections for update to authenticated
  using (
    organization_id in (select private.my_org_ids_with_role(array['admin']::public.app_role[]))
    and (select private.org_has_module(organization_id, 'inspections'))
  )
  with check (
    organization_id in (select private.my_org_ids_with_role(array['admin']::public.app_role[]))
    and (select private.org_has_module(organization_id, 'inspections'))
  );

revoke all on public.inspections from anon;
revoke insert, update, delete on public.inspections from authenticated;
grant insert (organization_id, title, asset_id, room_id, template_id, source, source_id, due_on, assigned_to, instructions)
  on public.inspections to authenticated;
grant update (title, due_on, assigned_to, instructions, remarks, responses, status, cancel_reason)
  on public.inspections to authenticated;

revoke execute on function
  private.inspection_before_write(),
  private.inspection_after_write(),
  private.inspection_refs_before_delete()
from public, anon, authenticated;
