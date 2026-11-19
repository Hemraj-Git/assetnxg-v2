-- Procurement, slice 1 (06 §B 5.1, 5.5): settings, "Who approves what",
-- requisitions and the approval engine (the need stage; quotes and the
-- spend stage come in a later slice).
--
-- Approvals are a snapshot taken when a stage starts, so changing "Who
-- approves what" never changes a request in flight. Steps run one after
-- another. The requester never approves their own request, and (setting,
-- on by default) nobody approves two steps of the same request.

create type public.requisition_status as enum (
  'draft', 'submitted', 'returned', 'need_approved', 'spend_pending', 'approved', 'rejected', 'cancelled'
);

-- ── Plain names for roles (alerts and route notes) ─────────────────────────
create function private.role_label(p_role public.app_role)
returns text
language sql
immutable
set search_path = ''
as $$
  select case p_role
    when 'admin' then 'Admin'
    when 'faculty' then 'Faculty'
    when 'technician' then 'Technician'
    when 'housekeeping' then 'Housekeeping'
    when 'guest' then 'Guest'
    when 'procurement_manager' then 'Procurement Manager'
    when 'procurement_executive' then 'Procurement Executive'
    when 'hod' then 'Head of department'
    when 'accounts' then 'Accounts'
    when 'director' then 'Director / Principal'
    when 'security_supervisor' then 'Building Security Supervisor'
    when 'store_incharge' then 'Store In-charge'
    when 'dean' then 'Dean'
    when 'quality_manager' then 'Quality Manager'
  end;
$$;

-- ── Settings ───────────────────────────────────────────────────────────────
create table public.procurement_settings (
  id uuid not null default gen_random_uuid() unique,
  organization_id uuid primary key references public.organizations (id) on delete cascade,
  min_quotes integer not null default 2 check (min_quotes between 1 and 10),
  amount_includes_tax boolean not null default true,
  one_approval_per_person boolean not null default true,
  approval_reminder_days integer not null default 2 check (approval_reminder_days between 0 and 30),
  po_copy_user_ids uuid[] not null default '{}',
  number_prefixes jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

-- ── "Who approves what" ────────────────────────────────────────────────────
create table public.approval_steps (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  route text not null check (route in ('standard', 'urgent')),
  stage text not null check (stage in ('need', 'spend')),
  position integer not null check (position between 1 and 20),
  label text not null check (length(trim(label)) between 1 and 80),
  approver_kind text not null check (approver_kind in ('department_head', 'role')),
  roles public.app_role[] not null default '{}',
  amount_from numeric(14, 2) check (amount_from >= 0),
  amount_to numeric(14, 2) check (amount_to > 0),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint approval_steps_band check (amount_from is null or amount_to is null or amount_from < amount_to),
  constraint approval_steps_roles check ((approver_kind = 'role') = (cardinality(roles) > 0)),
  constraint approval_steps_role_list check (not (roles && array['admin', 'guest', 'hod']::public.app_role[]))
);
create index approval_steps_org on public.approval_steps (organization_id, route, stage, position);

-- The SoMS template (06 §B): until the DoFA values arrive, the Director
-- step has no lower limit (over-approve, never under-approve).
create function private.seed_procurement(p_org uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.procurement_settings (organization_id) values (p_org) on conflict do nothing;
  if not exists (select 1 from public.approval_steps where organization_id = p_org) then
    insert into public.approval_steps (organization_id, route, stage, position, label, approver_kind, roles) values
      (p_org, 'standard', 'need', 1, 'Head of department', 'department_head', '{}'),
      (p_org, 'standard', 'need', 2, 'Procurement Manager review', 'role', '{procurement_manager}'),
      (p_org, 'standard', 'spend', 1, 'Accounts', 'role', '{accounts}'),
      (p_org, 'standard', 'spend', 2, 'Director (above the DoFA limit)', 'role', '{director}'),
      (p_org, 'urgent', 'need', 1, 'Dean or Director', 'role', '{dean,director}');
  end if;
end;
$$;

create function private.organization_module_seed()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.module = 'procurement' and new.enabled then
    perform private.seed_procurement(new.organization_id);
  end if;
  return null;
end;
$$;
create trigger organization_modules_seed_procurement after insert or update of enabled on public.organization_modules
  for each row execute function private.organization_module_seed();

select private.seed_procurement(organization_id) from public.organization_modules where module = 'procurement' and enabled;

-- ── Requisitions (FL1) ─────────────────────────────────────────────────────
create table public.requisitions (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  code text not null default '',
  department_id uuid not null references public.departments (id),
  requester_id uuid references public.profiles (id) on delete set null default auth.uid(),
  title text not null check (length(trim(title)) between 1 and 160),
  justification text check (length(justification) <= 2000),
  needed_by date,
  urgent boolean not null default false,
  status public.requisition_status not null default 'draft',
  estimated_total numeric(14, 2) not null default 0,
  source text not null default 'manual' check (source in ('manual', 'low_stock', 'work_order', 'material_request')),
  source_id uuid,
  round integer not null default 0,
  submitted_at timestamptz,
  need_approved_at timestamptz,
  closed_at timestamptz,
  closed_reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, code)
);
create index requisitions_org_status on public.requisitions (organization_id, status);
create index requisitions_requester on public.requisitions (requester_id);

create table public.requisition_items (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  requisition_id uuid not null references public.requisitions (id) on delete cascade,
  line_no integer not null,
  description text not null check (length(trim(description)) between 1 and 300),
  specs text check (length(specs) <= 1000),
  quantity numeric(12, 3) not null check (quantity > 0),
  unit text not null default 'nos' check (length(trim(unit)) between 1 and 20),
  est_unit_cost numeric(14, 2) not null default 0 check (est_unit_cost >= 0),
  spare_id uuid references public.spares (id) on delete set null,
  created_at timestamptz not null default now()
);
create index requisition_items_req on public.requisition_items (requisition_id, line_no);

create function private.requisition_before_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.code := private.make_number(
    new.organization_id, 'requisition',
    coalesce(nullif(trim((select s.number_prefixes ->> 'requisition' from public.procurement_settings s
                          where s.organization_id = new.organization_id)), ''), 'REQ'),
    true);
  return new;
end;
$$;
create trigger requisitions_before_insert before insert on public.requisitions
  for each row execute function private.requisition_before_insert();
create trigger requisitions_updated_at before update on public.requisitions
  for each row execute function private.set_updated_at();

-- ── Approvals (snapshot rows) ──────────────────────────────────────────────
create table public.approvals (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  entity_table text not null check (entity_table in ('requisitions')),
  entity_id uuid not null,
  round integer not null,
  stage text not null check (stage in ('need', 'spend')),
  position integer not null,
  label text not null,
  approver_kind text not null check (approver_kind in ('department_head', 'role')),
  roles public.app_role[] not null default '{}',
  assignee_id uuid references public.profiles (id) on delete set null,
  on_behalf_of uuid references public.profiles (id) on delete set null,
  route_note text,
  amount numeric(14, 2) not null default 0,
  status text not null default 'waiting' check (status in ('waiting', 'pending', 'approved', 'sent_back', 'rejected', 'cancelled')),
  pending_since timestamptz,
  reminded_at timestamptz,
  decided_by uuid references public.profiles (id) on delete set null,
  decided_at timestamptz,
  remarks text check (length(remarks) <= 1000),
  created_at timestamptz not null default now()
);
create index approvals_entity on public.approvals (entity_table, entity_id, round, stage, position);
create index approvals_pending on public.approvals (organization_id, status) where status = 'pending';

-- Who raised the record an approval is for.
create function private.approval_requester(p_table text, p_id uuid)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select case p_table when 'requisitions' then (select r.requester_id from public.requisitions r where r.id = p_id) end;
$$;

-- Can this person decide this step? The assignee, their stand-in today, or
-- (for a role step) anyone with the role; never the requester; and, by
-- default, not someone who approved another step of the same request.
create function private.approval_can_decide(a public.approvals, p_user uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p_user is not null
    and private.is_staff_member(a.organization_id, p_user)
    and (
      a.assignee_id = p_user
      or (a.assignee_id is null and exists (
            select 1 from public.memberships m
            where m.organization_id = a.organization_id and m.user_id = p_user and m.roles && a.roles))
      or (a.assignee_id is not null and exists (
            select 1 from public.approval_delegations d
            where d.organization_id = a.organization_id and d.from_user_id = a.assignee_id and d.to_user_id = p_user
              and private.org_today(a.organization_id) between d.starts_on and d.ends_on))
    )
    and p_user is distinct from private.approval_requester(a.entity_table, a.entity_id)
    and not (
      coalesce((select s.one_approval_per_person from public.procurement_settings s where s.organization_id = a.organization_id), true)
      and exists (
        select 1 from public.approvals x
        where x.entity_table = a.entity_table and x.entity_id = a.entity_id and x.round = a.round
          and x.id <> a.id and x.status = 'approved' and x.decided_by = p_user)
    );
$$;

-- Everyone who could decide this step now.
create function private.approval_deciders(a public.approvals)
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select distinct s.u from (
    select a.assignee_id as u
    union all
    select d.to_user_id from public.approval_delegations d
    where a.assignee_id is not null and d.organization_id = a.organization_id and d.from_user_id = a.assignee_id
      and private.org_today(a.organization_id) between d.starts_on and d.ends_on
    union all
    select m.user_id from public.memberships m
    where a.assignee_id is null and m.organization_id = a.organization_id and m.roles && a.roles
  ) s
  where s.u is not null and private.approval_can_decide(a, s.u);
$$;

-- Does this person head the department or one above it?
create function private.heads_department_or_above(p_org uuid, p_dept uuid, p_user uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  with recursive up as (
    select d.id, d.parent_id, d.head_user_id, 0 as depth from public.departments d where d.id = p_dept and d.organization_id = p_org
    union all
    select d.id, d.parent_id, d.head_user_id, up.depth + 1
    from public.departments d join up on d.id = up.parent_id
    where up.depth < 50
  )
  select p_user is not null and exists (select 1 from up where up.head_user_id = p_user);
$$;

-- Who sees a requisition (06 §B): the requester; heads of its department
-- and every one above; the procurement roles; anyone who can decide or has
-- decided a step on it.
create function private.can_see_requisition(p_org uuid, p_dept uuid, p_requester uuid, p_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p_org in (select private.my_staff_org_ids())
    and private.org_has_module(p_org, 'procurement')
    and (
      p_requester = (select auth.uid())
      or p_org in (select private.my_org_ids_with_role(array[
           'procurement_manager', 'procurement_executive', 'accounts', 'director', 'dean', 'quality_manager']::public.app_role[]))
      or private.heads_department_or_above(p_org, p_dept, (select auth.uid()))
      or exists (
        select 1 from public.approvals a
        where a.entity_table = 'requisitions' and a.entity_id = p_id
          and (a.decided_by = (select auth.uid()) or (a.status = 'pending' and private.approval_can_decide(a, (select auth.uid())))))
    );
$$;

-- A step becomes the current one: tell whoever can decide it, or the
-- Admins when nobody can.
create function private.approval_activate(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  a public.approvals;
  r public.requisitions;
  v_user uuid;
  v_n integer := 0;
begin
  update public.approvals set status = 'pending', pending_since = now() where id = p_id returning * into a;
  select * into r from public.requisitions where id = a.entity_id;
  for v_user in select * from private.approval_deciders(a) loop
    perform private.notify(a.organization_id, v_user, 'approval_requested',
      'Approval needed: ' || r.code,
      r.title || ' · ' || a.label || ' · raised by ' || coalesce(private.person_name(r.requester_id), 'someone'),
      'requisitions', r.id, r.code);
    v_n := v_n + 1;
  end loop;
  if v_n = 0 then
    update public.approvals
    set route_note = concat_ws(' · ', route_note,
      'No one can approve this step yet: ' || case
        when a.assignee_id is not null then 'the approver is the requester or has approved an earlier step'
        else 'nobody else has the role ' || (select string_agg(private.role_label(x), ' or ') from unnest(a.roles) x) end)
    where id = p_id;
    -- Admins don't see requisitions (06 §B); the alert opens "Who approves what".
    for v_user in select * from private.org_admin_ids(a.organization_id) loop
      perform private.notify(a.organization_id, v_user, 'approval_requested',
        'Nobody can approve ' || r.code,
        a.label || ': give the role to someone, or change "Who approves what".',
        'approval_steps', null, r.code);
    end loop;
  end if;
end;
$$;

-- A stage has no more steps.
create function private.approval_stage_done(p_org uuid, p_table text, p_id uuid, p_stage text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  r public.requisitions;
  v_user uuid;
begin
  if p_table <> 'requisitions' then return; end if;
  if p_stage = 'need' then
    update public.requisitions set status = 'need_approved', need_approved_at = now() where id = p_id returning * into r;
    perform private.notify(p_org, r.requester_id, 'requisition_approved',
      'Approved: ' || r.code, r.title || ' · now with procurement for quotations', 'requisitions', r.id, r.code);
    for v_user in
      select m.user_id from public.memberships m
      where m.organization_id = p_org and 'procurement_executive' = any (m.roles)
        and private.is_staff_member(p_org, m.user_id) and m.user_id is distinct from r.requester_id
    loop
      perform private.notify(p_org, v_user, 'requisition_approved',
        'To buy: ' || r.code, r.title || ' · collect quotations', 'requisitions', r.id, r.code);
    end loop;
  else
    update public.requisitions set status = 'approved' where id = p_id returning * into r;
    perform private.notify(p_org, r.requester_id, 'requisition_approved',
      'Spend approved: ' || r.code, r.title || ' · a purchase order can be raised', 'requisitions', r.id, r.code);
  end if;
end;
$$;

-- Take the snapshot of a stage's steps and start the first.
create function private.start_approval_stage(p_org uuid, p_table text, p_id uuid, p_stage text, p_amount numeric)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  r public.requisitions;
  s public.approval_steps;
  ap record;
  v_first uuid;
  v_new uuid;
begin
  select * into r from public.requisitions where id = p_id;
  for s in
    select * from public.approval_steps st
    where st.organization_id = p_org and st.active and st.stage = p_stage
      and st.route = case when r.urgent then 'urgent' else 'standard' end
      and (st.amount_from is null or p_amount >= st.amount_from)
      and (st.amount_to is null or p_amount < st.amount_to)
    order by st.position, st.created_at
  loop
    if s.approver_kind = 'department_head' then
      select * into ap from private.resolve_department_approver(p_org, r.department_id, r.requester_id);
      insert into public.approvals (organization_id, entity_table, entity_id, round, stage, position, label, approver_kind,
                                    roles, assignee_id, on_behalf_of, route_note, amount)
      values (p_org, p_table, p_id, r.round, p_stage, s.position, s.label, s.approver_kind,
              case when ap.approver_user_id is null then array[ap.approver_role] else '{}' end,
              ap.approver_user_id, ap.on_behalf_of, ap.note, p_amount)
      returning id into v_new;
    else
      insert into public.approvals (organization_id, entity_table, entity_id, round, stage, position, label, approver_kind,
                                    roles, route_note, amount)
      values (p_org, p_table, p_id, r.round, p_stage, s.position, s.label, s.approver_kind, s.roles,
              'Anyone who is ' || (select string_agg(private.role_label(x), ' or ') from unnest(s.roles) x), p_amount)
      returning id into v_new;
    end if;
    v_first := coalesce(v_first, v_new);
  end loop;
  if v_first is null then
    perform private.approval_stage_done(p_org, p_table, p_id, p_stage);
  else
    perform private.approval_activate(v_first);
  end if;
end;
$$;

-- ── What people call ───────────────────────────────────────────────────────

-- Send it for approval (the need stage).
create function public.submit_requisition(p_org uuid, p_id uuid)
returns public.requisition_status
language plpgsql
security definer
set search_path = ''
as $$
declare
  r public.requisitions;
begin
  select * into r from public.requisitions where id = p_id and organization_id = p_org for update;
  if not found or r.requester_id is distinct from (select auth.uid()) or not private.org_has_module(p_org, 'procurement') then
    raise exception 'Only the person who raised it can send it.' using errcode = '42501';
  end if;
  if r.status not in ('draft', 'returned') then
    raise exception 'It has already been sent.' using errcode = '22023';
  end if;
  if not exists (select 1 from public.requisition_items i where i.requisition_id = p_id) then
    raise exception 'Add at least one item.' using errcode = '22023';
  end if;
  update public.requisitions set status = 'submitted', round = round + 1, submitted_at = now() where id = p_id;
  perform private.start_approval_stage(p_org, 'requisitions', p_id, 'need', r.estimated_total);
  return (select status from public.requisitions where id = p_id);
end;
$$;

-- Withdraw it (the requester), before the spend is approved.
create function public.cancel_requisition(p_org uuid, p_id uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  r public.requisitions;
begin
  select * into r from public.requisitions where id = p_id and organization_id = p_org for update;
  if not found or r.requester_id is distinct from (select auth.uid()) or not private.org_has_module(p_org, 'procurement') then
    raise exception 'Only the person who raised it can withdraw it.' using errcode = '42501';
  end if;
  if r.status not in ('draft', 'submitted', 'returned', 'need_approved') then
    raise exception 'It can''t be withdrawn now.' using errcode = '22023';
  end if;
  update public.approvals set status = 'cancelled'
  where entity_table = 'requisitions' and entity_id = p_id and status in ('waiting', 'pending');
  update public.requisitions
  set status = 'cancelled', closed_at = now(), closed_reason = nullif(trim(coalesce(p_reason, '')), '')
  where id = p_id;
end;
$$;

-- Approve, send back (to edit and resend) or reject one step.
create function public.decide_approval(p_org uuid, p_approval uuid, p_decision text, p_remarks text)
returns public.requisition_status
language plpgsql
security definer
set search_path = ''
as $$
declare
  a public.approvals;
  r public.requisitions;
  v_me uuid := (select auth.uid());
  v_next uuid;
  v_remarks text := nullif(trim(coalesce(p_remarks, '')), '');
begin
  if p_decision not in ('approve', 'send_back', 'reject') then
    raise exception 'Choose approve, send back or reject.' using errcode = '22023';
  end if;
  select * into a from public.approvals where id = p_approval and organization_id = p_org;
  if not found or not private.org_has_module(p_org, 'procurement') then
    raise exception 'This approval no longer exists.' using errcode = '42501';
  end if;
  select * into r from public.requisitions where id = a.entity_id for update;
  select * into a from public.approvals where id = p_approval for update;
  if a.status <> 'pending' then
    raise exception 'This step has already been decided.' using errcode = '22023';
  end if;
  if v_me is not distinct from r.requester_id then
    raise exception 'You raised this request, so someone else has to approve it.' using errcode = '42501';
  end if;
  if not private.approval_can_decide(a, v_me) then
    if exists (select 1 from public.approvals x where x.entity_table = a.entity_table and x.entity_id = a.entity_id
               and x.round = a.round and x.status = 'approved' and x.decided_by = v_me) then
      raise exception 'You approved an earlier step of this request, so someone else approves this one.' using errcode = '42501';
    end if;
    raise exception 'This step is for %.', coalesce(private.person_name(a.assignee_id),
      (select string_agg(private.role_label(x), ' or ') from unnest(a.roles) x)) using errcode = '42501';
  end if;
  if p_decision <> 'approve' and v_remarks is null then
    raise exception 'Say why, so the requester knows what to change.' using errcode = '22023';
  end if;
  if length(coalesce(v_remarks, '')) > 1000 then
    raise exception 'Keep the remarks under 1,000 characters.' using errcode = '22023';
  end if;

  update public.approvals
  set status = case p_decision when 'approve' then 'approved' when 'send_back' then 'sent_back' else 'rejected' end,
      decided_by = v_me, decided_at = now(), remarks = v_remarks
  where id = p_approval;

  if p_decision = 'approve' then
    select x.id into v_next from public.approvals x
    where x.entity_table = a.entity_table and x.entity_id = a.entity_id and x.round = a.round
      and x.stage = a.stage and x.status = 'waiting'
    order by x.position, x.created_at limit 1;
    if v_next is not null then
      perform private.approval_activate(v_next);
    else
      perform private.approval_stage_done(p_org, a.entity_table, a.entity_id, a.stage);
    end if;
  else
    update public.approvals set status = 'cancelled'
    where entity_table = a.entity_table and entity_id = a.entity_id and status = 'waiting';
    if p_decision = 'send_back' then
      update public.requisitions set status = 'returned' where id = r.id;
      perform private.notify(p_org, r.requester_id, 'approval_returned', 'Sent back: ' || r.code,
        private.person_name(v_me) || ': ' || v_remarks, 'requisitions', r.id, r.code);
    else
      update public.requisitions set status = 'rejected', closed_at = now(), closed_reason = v_remarks where id = r.id;
      perform private.notify(p_org, r.requester_id, 'approval_rejected', 'Rejected: ' || r.code,
        private.person_name(v_me) || ': ' || v_remarks, 'requisitions', r.id, r.code);
    end if;
  end if;
  return (select status from public.requisitions where id = r.id);
end;
$$;

-- Daily: remind the people a step has waited on for N days (setting).
create function private.remind_pending_approvals()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  a public.approvals;
  r public.requisitions;
  v_user uuid;
  n integer := 0;
begin
  for a in
    select x.* from public.approvals x
    join public.procurement_settings s on s.organization_id = x.organization_id and s.approval_reminder_days > 0
    join public.organizations o on o.id = x.organization_id and o.status = 'active'
    where x.status = 'pending'
      and x.pending_since < now() - make_interval(days => s.approval_reminder_days)
      and (x.reminded_at is null or x.reminded_at < now() - make_interval(days => s.approval_reminder_days))
      and private.org_has_module(x.organization_id, 'procurement')
    for update of x skip locked
  loop
    select * into r from public.requisitions where id = a.entity_id;
    for v_user in select * from private.approval_deciders(a) loop
      perform private.notify(a.organization_id, v_user, 'approval_requested',
        'Still waiting for approval: ' || r.code,
        r.title || ' · ' || a.label || ' · waiting since ' || to_char(a.pending_since at time zone
          (select o.time_zone from public.organizations o where o.id = a.organization_id), 'DD-MM-YYYY'),
        'requisitions', r.id, r.code);
    end loop;
    update public.approvals set reminded_at = now() where id = a.id;
    n := n + 1;
  end loop;
  return n;
end;
$$;

-- ── Audit, RLS, grants ─────────────────────────────────────────────────────
create trigger procurement_settings_updated_at before update on public.procurement_settings
  for each row execute function private.set_updated_at();
create trigger approval_steps_updated_at before update on public.approval_steps
  for each row execute function private.set_updated_at();
create trigger procurement_settings_audit after insert or update or delete on public.procurement_settings
  for each row execute function private.audit_row();
create trigger approval_steps_audit after insert or update or delete on public.approval_steps
  for each row execute function private.audit_row();
create trigger requisitions_audit after insert or update or delete on public.requisitions
  for each row execute function private.audit_row();
create trigger requisition_items_audit after insert or update or delete on public.requisition_items
  for each row execute function private.audit_row();
create trigger approvals_audit after insert or update or delete on public.approvals
  for each row execute function private.audit_row();

alter table public.procurement_settings enable row level security;
alter table public.approval_steps enable row level security;
alter table public.requisitions enable row level security;
alter table public.requisition_items enable row level security;
alter table public.approvals enable row level security;

create policy "staff read procurement settings" on public.procurement_settings for select to authenticated
  using (organization_id in (select private.my_staff_org_ids()) and (select private.org_has_module(organization_id, 'procurement')));
create policy "admins change procurement settings" on public.procurement_settings for update to authenticated
  using (organization_id in (select private.my_org_ids_with_role(array['admin']::public.app_role[])) and (select private.org_has_module(organization_id, 'procurement')))
  with check (organization_id in (select private.my_org_ids_with_role(array['admin']::public.app_role[])) and (select private.org_has_module(organization_id, 'procurement')));

create policy "staff read who approves what" on public.approval_steps for select to authenticated
  using (organization_id in (select private.my_staff_org_ids()) and (select private.org_has_module(organization_id, 'procurement')));
create policy "admins add steps" on public.approval_steps for insert to authenticated
  with check (organization_id in (select private.my_org_ids_with_role(array['admin']::public.app_role[])) and (select private.org_has_module(organization_id, 'procurement')));
create policy "admins change steps" on public.approval_steps for update to authenticated
  using (organization_id in (select private.my_org_ids_with_role(array['admin']::public.app_role[])) and (select private.org_has_module(organization_id, 'procurement')))
  with check (organization_id in (select private.my_org_ids_with_role(array['admin']::public.app_role[])) and (select private.org_has_module(organization_id, 'procurement')));
create policy "admins remove steps" on public.approval_steps for delete to authenticated
  using (organization_id in (select private.my_org_ids_with_role(array['admin']::public.app_role[])) and (select private.org_has_module(organization_id, 'procurement')));

create policy "people involved read requisitions" on public.requisitions for select to authenticated
  using (private.can_see_requisition(organization_id, department_id, requester_id, id));
create policy "people involved read requisition items" on public.requisition_items for select to authenticated
  using (exists (select 1 from public.requisitions r where r.id = requisition_id
                 and private.can_see_requisition(r.organization_id, r.department_id, r.requester_id, r.id)));
create policy "people involved read approvals" on public.approvals for select to authenticated
  using (entity_table = 'requisitions' and exists (select 1 from public.requisitions r where r.id = entity_id
                 and private.can_see_requisition(r.organization_id, r.department_id, r.requester_id, r.id)));

revoke all on public.procurement_settings, public.approval_steps, public.requisitions, public.requisition_items, public.approvals from anon;
revoke insert, update, delete, truncate, trigger, references on public.procurement_settings from authenticated;
grant update (min_quotes, amount_includes_tax, one_approval_per_person, approval_reminder_days, po_copy_user_ids, number_prefixes)
  on public.procurement_settings to authenticated;
revoke truncate, trigger, references on public.approval_steps from authenticated;
revoke insert, update, delete, truncate, trigger, references on public.requisitions, public.requisition_items, public.approvals from authenticated;

revoke execute on function
  private.seed_procurement(uuid),
  private.organization_module_seed(),
  private.requisition_before_insert(),
  private.approval_activate(uuid),
  private.approval_stage_done(uuid, text, uuid, text),
  private.start_approval_stage(uuid, text, uuid, text, numeric),
  private.remind_pending_approvals()
from public, anon, authenticated;
revoke execute on function
  public.submit_requisition(uuid, uuid),
  public.cancel_requisition(uuid, uuid, text),
  public.decide_approval(uuid, uuid, text, text)
from public, anon;
grant execute on function
  public.submit_requisition(uuid, uuid),
  public.cancel_requisition(uuid, uuid, text),
  public.decide_approval(uuid, uuid, text, text)
to authenticated;

-- 08:30 IST.
select cron.schedule('approval-reminders', '0 3 * * *', 'select private.remind_pending_approvals()');
