-- AssetNXG v2 · work orders: let the database clear links on closed jobs
-- When a checklist template or a person is deleted, their foreign keys set
-- template_id / assigned_to / created_by to null on old jobs. That automatic
-- update must pass even on Completed or Cancelled jobs (which otherwise
-- can't change), and even on a job under way. Only the database's own
-- link clean-up (a nested trigger, nothing else changed) is let through.

create or replace function private.work_order_link_cleanup(o public.work_orders, n public.work_orders)
returns boolean
language sql
volatile
set search_path = ''
as $$
  select pg_trigger_depth() > 1
    and (to_jsonb(n) - 'template_id' - 'assigned_to' - 'created_by') = (to_jsonb(o) - 'template_id' - 'assigned_to' - 'created_by')
    and (n.template_id is not distinct from o.template_id or n.template_id is null)
    and (n.assigned_to is not distinct from o.assigned_to or n.assigned_to is null)
    and (n.created_by is not distinct from o.created_by or n.created_by is null);
$$;

create or replace function private.work_order_before_write()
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
  if tg_op = 'UPDATE' and private.work_order_link_cleanup(old, new) then
    return new;
  end if;

  today := private.org_today(new.organization_id);

  if tg_op = 'INSERT' then
    new.created_by := auth.uid();
    new.created_at := now();
    if new.status <> 'scheduled' then
      raise exception 'A new job starts as Scheduled.' using errcode = '22023';
    end if;
    if new.template_id is not null then
      select c.kind, c.items, c.repeats, c.version into t
      from public.checklist_templates c
      where c.id = new.template_id and c.organization_id = new.organization_id;
      if not found or t.kind <> 'pm' then
        raise exception 'Choose a PM checklist of this organisation.' using errcode = '23503';
      end if;
      new.checklist := t.items;
      new.template_version := t.version;
      new.repeats := coalesce(new.repeats, t.repeats);
    elsif new.kind = 'housekeeping' then
      new.checklist := private.housekeeping_checklist();
    else
      new.checklist := '[]'::jsonb;
    end if;
  else
    if old.status in ('completed', 'cancelled') then
      raise exception 'This job is %; it can''t be changed.',
        case when old.status = 'completed' then 'completed' else 'cancelled' end
        using errcode = '22023';
    end if;
    new.organization_id := old.organization_id;
    new.kind := old.kind;
    new.code := old.code;
    new.source := old.source;
    new.source_id := old.source_id;
    new.template_id := old.template_id;
    new.template_version := old.template_version;
    new.repeats := old.repeats;
    new.checklist := old.checklist;
    new.created_by := old.created_by;
    new.created_at := old.created_at;
    new.started_at := old.started_at;
    new.completed_at := old.completed_at;
    new.cancelled_at := old.cancelled_at;
  end if;

  new.title := trim(new.title);
  new.issue_logged := nullif(trim(new.issue_logged), '');
  new.instructions := nullif(trim(new.instructions), '');
  new.diagnosis := nullif(trim(new.diagnosis), '');
  new.solution := nullif(trim(new.solution), '');
  new.technician_remarks := nullif(trim(new.technician_remarks), '');
  new.cancel_reason := nullif(trim(new.cancel_reason), '');

  if new.asset_id is not null then
    select x.room_id, x.status into a from public.assets x
    where x.id = new.asset_id and x.organization_id = new.organization_id;
    if not found then
      raise exception 'Choose an asset of this organisation.' using errcode = '23503';
    end if;
    if tg_op = 'INSERT' and a.status = 'retired' then
      raise exception 'This asset is retired; it takes no new jobs.' using errcode = '22023';
    end if;
    new.room_id := coalesce(new.room_id, a.room_id);
  end if;
  if new.kind = 'housekeeping' and new.room_id is null then
    raise exception 'Choose the room to clean.' using errcode = '22023';
  end if;
  if new.kind <> 'housekeeping' and new.asset_id is null and new.room_id is null then
    raise exception 'Choose the asset or the room the job is for.' using errcode = '22023';
  end if;

  if new.assigned_to is distinct from (case when tg_op = 'UPDATE' then old.assigned_to end) then
    if new.assigned_to is not null then
      if not private.is_staff_member(new.organization_id, new.assigned_to) then
        raise exception 'Assign it to a staff member of this organisation.' using errcode = '22023';
      end if;
      new.assigned_at := now();
    else
      if tg_op = 'UPDATE' and old.status = 'in_progress' then
        raise exception 'A job under way needs someone assigned. Reassign it instead.' using errcode = '22023';
      end if;
      new.assigned_at := null;
    end if;
  elsif tg_op = 'UPDATE' then
    new.assigned_at := old.assigned_at;
  end if;

  if new.code is null and new.assigned_to is not null then
    new.code := private.make_number(
      new.organization_id,
      'wo_' || new.kind::text,
      case new.kind when 'preventive' then 'WO-PM' when 'corrective' then 'WO-CR' else 'WO-HK' end,
      true
    );
  end if;

  if tg_op = 'UPDATE' and new.status <> old.status then
    if new.status = 'scheduled' then
      raise exception 'A job can''t go back to Scheduled.' using errcode = '22023';
    end if;

    if new.status in ('in_progress', 'completed') then
      if new.assigned_to is null then
        raise exception 'Assign someone first.' using errcode = '22023';
      end if;
      opens := private.can_start_from(new.due_on, new.repeats);
      if new.kind = 'preventive' and opens is not null and today < opens then
        raise exception 'This job can start from %.', to_char(opens, 'DD-MM-YYYY') using errcode = '22023';
      end if;
    end if;

    if new.status = 'in_progress' then
      new.started_at := now();
    elsif new.status = 'completed' then
      if new.kind = 'housekeeping' then
        new.solution := coalesce(new.solution, 'Room sanitised, mopped, dusted, waste cleared and supplies replenished.');
      end if;
      if new.kind = 'preventive' and new.completion_photo is null then
        raise exception 'Add the completion photo first.' using errcode = '22023';
      end if;
      if new.kind = 'corrective' and new.solution is null then
        raise exception 'Say what was done to fix it.' using errcode = '22023';
      end if;
      gap := private.checklist_gap(new.checklist, new.checklist_responses);
      if gap is not null then
        raise exception '%', gap using errcode = '22023';
      end if;
      new.started_at := coalesce(new.started_at, now());
      new.completed_at := now();
    elsif new.status = 'cancelled' then
      if new.cancel_reason is null then
        raise exception 'Say why the job is cancelled.' using errcode = '22023';
      end if;
      new.cancelled_at := now();
    end if;
  end if;

  if new.done_by = 'in_house' then
    new.vendor_id := null;
    new.vendor_ticket_no := null;
    new.vendor_tech_name := null;
    new.vendor_tech_phone := null;
    new.vendor_service_on := null;
    new.vendor_remarks := null;
    new.vendor_cost := null;
  end if;

  return new;
end;
$$;

revoke execute on function private.work_order_link_cleanup(public.work_orders, public.work_orders) from public, anon, authenticated;
