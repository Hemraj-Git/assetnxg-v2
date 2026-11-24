-- Procurement, the new workflow (owner, 24-11-2026). It replaces the
-- SOMSQP-PRO-01 order of steps (06 §B, "Decision 24-11-2026").
--
--   1  Anyone with a department raises the requisition.
--   2  The HOD approves the need (stage "need").
--   3  Standard: the Procurement Executive collects quotations and sends
--      them to the HOD; the HOD selects one (stage "selection").
--      Urgent: no quotation round; the Procurement Manager selects the
--      vendor directly.
--   4  Stage "spend": standard PM → Dean → Director above ₹1,00,000;
--      urgent Dean → Director above ₹1,00,000. A send-back here goes to
--      the HOD to select again (urgent: to the PM).
--   5  The Procurement Manager generates the PO; Accounts approves it
--      (stage "po", on the purchase order); then it goes to the vendor.
--   6  The Procurement Executive receives against the PO; every accepted
--      item goes into the store's stock, then is issued to the requester.
--   Invoices and payments are no longer part of AssetNXG.
--
-- Amount bands now read "above X, up to and including Y", so "Director
-- above ₹1,00,000" leaves exactly ₹1,00,000 with the Dean.

-- ── Shapes ─────────────────────────────────────────────────────────────────
alter table public.approval_steps drop constraint approval_steps_stage_check;
alter table public.approval_steps add constraint approval_steps_stage_check check (stage in ('need', 'spend', 'po'));
alter table public.approvals drop constraint approvals_stage_check;
alter table public.approvals add constraint approvals_stage_check check (stage in ('need', 'selection', 'spend', 'po'));
alter table public.approvals drop constraint approvals_entity_table_check;
alter table public.approvals add constraint approvals_entity_table_check check (entity_table in ('requisitions', 'purchase_orders'));

alter table public.purchase_orders add column round integer not null default 0;
alter table public.requisition_items add column issued_qty numeric(12, 3) not null default 0 check (issued_qty >= 0);

-- The store counts whole units, and every item now goes into stock.
create function private.requisition_item_whole()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.quantity <> trunc(new.quantity) then
    raise exception 'Item %: enter a whole number. The store counts whole units.', new.line_no using errcode = '22023';
  end if;
  return new;
end;
$$;
create trigger requisition_items_whole before insert or update of quantity on public.requisition_items
  for each row execute function private.requisition_item_whole();

-- ── "Who approves what": the new template ─────────────────────────────────
-- The "po" stage is the same for both routes; it is stored as "standard".
create or replace function private.seed_procurement(p_org uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.procurement_settings (organization_id) values (p_org) on conflict do nothing;
  if not exists (select 1 from public.approval_steps where organization_id = p_org) then
    insert into public.approval_steps (organization_id, route, stage, position, label, approver_kind, roles, amount_from) values
      (p_org, 'standard', 'need', 1, 'Head of department', 'department_head', '{}', null),
      (p_org, 'standard', 'spend', 1, 'Procurement Manager approval', 'role', '{procurement_manager}', null),
      (p_org, 'standard', 'spend', 2, 'Dean', 'role', '{dean}', null),
      (p_org, 'standard', 'spend', 3, 'Director (above ₹1,00,000)', 'role', '{director}', 100000),
      (p_org, 'urgent', 'need', 1, 'Head of department', 'department_head', '{}', null),
      (p_org, 'urgent', 'spend', 1, 'Dean', 'role', '{dean}', null),
      (p_org, 'urgent', 'spend', 2, 'Director (above ₹1,00,000)', 'role', '{director}', 100000),
      (p_org, 'standard', 'po', 1, 'Accounts', 'role', '{accounts}', null);
  end if;
end;
$$;

-- Clients still on the old template (untouched since it was seeded) move
-- to the new one, in place.
do $$
declare
  o uuid;
begin
  for o in
    select s.organization_id from public.approval_steps s
    group by s.organization_id
    having count(*) = 5
       and count(*) filter (where s.label in ('Head of department', 'Procurement Manager review', 'Accounts',
                                              'Director (above the DoFA limit)', 'Dean or Director')) = 5
  loop
    update public.approval_steps set stage = 'spend', position = 1, label = 'Procurement Manager approval'
    where organization_id = o and route = 'standard' and stage = 'need' and label = 'Procurement Manager review';
    update public.approval_steps set stage = 'po', position = 1
    where organization_id = o and route = 'standard' and stage = 'spend' and label = 'Accounts';
    update public.approval_steps set position = 3, label = 'Director (above ₹1,00,000)', amount_from = 100000
    where organization_id = o and route = 'standard' and stage = 'spend' and label = 'Director (above the DoFA limit)';
    update public.approval_steps set label = 'Head of department', approver_kind = 'department_head', roles = '{}'
    where organization_id = o and route = 'urgent' and stage = 'need' and label = 'Dean or Director';
    insert into public.approval_steps (organization_id, route, stage, position, label, approver_kind, roles, amount_from) values
      (o, 'standard', 'spend', 2, 'Dean', 'role', '{dean}', null),
      (o, 'urgent', 'spend', 1, 'Dean', 'role', '{dean}', null),
      (o, 'urgent', 'spend', 2, 'Director (above ₹1,00,000)', 'role', '{director}', 100000);
  end loop;
end;
$$;

-- ── The approval engine, for requisitions and purchase orders ─────────────

-- Who raised the record an approval is for (a PO: its requisition's requester).
create or replace function private.approval_requester(p_table text, p_id uuid)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select case p_table
    when 'requisitions' then (select r.requester_id from public.requisitions r where r.id = p_id)
    when 'purchase_orders' then (select r.requester_id from public.purchase_orders p
                                 join public.requisitions r on r.id = p.requisition_id where p.id = p_id)
  end;
$$;

-- Number, title and requester for alerts.
create function private.approval_subject(p_table text, p_id uuid)
returns table (code text, title text, requester_id uuid, requisition_id uuid)
language sql
stable
security definer
set search_path = ''
as $$
  select r.code, r.title, r.requester_id, r.id from public.requisitions r
  where p_table = 'requisitions' and r.id = p_id
  union all
  select p.code, r.title, r.requester_id, r.id from public.purchase_orders p
  join public.requisitions r on r.id = p.requisition_id
  where p_table = 'purchase_orders' and p.id = p_id;
$$;

-- As before; the HOD's selection isn't an approval, so it doesn't count
-- towards "one approval per person".
create or replace function private.approval_can_decide(a public.approvals, p_user uuid)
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
      a.stage <> 'selection'
      and coalesce((select s.one_approval_per_person from public.procurement_settings s where s.organization_id = a.organization_id), true)
      and exists (
        select 1 from public.approvals x
        where x.entity_table = a.entity_table and x.entity_id = a.entity_id and x.round = a.round
          and x.id <> a.id and x.status = 'approved' and x.decided_by = p_user and x.stage <> 'selection')
    );
$$;

-- A step becomes the current one: tell whoever can decide it, or the
-- Admins when nobody can.
create or replace function private.approval_activate(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  a public.approvals;
  s record;
  v_user uuid;
  v_n integer := 0;
begin
  update public.approvals set status = 'pending', pending_since = now() where id = p_id returning * into a;
  select * into s from private.approval_subject(a.entity_table, a.entity_id);
  for v_user in select * from private.approval_deciders(a) loop
    perform private.notify(a.organization_id, v_user, 'approval_requested',
      case a.stage when 'selection' then 'Select a quotation: ' else 'Approval needed: ' end || s.code,
      s.title || ' · ' || a.label || ' · raised by ' || coalesce(private.person_name(s.requester_id), 'someone'),
      a.entity_table, a.entity_id, s.code);
    v_n := v_n + 1;
  end loop;
  if v_n = 0 then
    update public.approvals
    set route_note = concat_ws(' · ', route_note,
      'No one can decide this step yet: ' || case
        when a.assignee_id is not null then 'the approver is the requester or has approved an earlier step'
        else 'nobody else has the role ' || (select string_agg(private.role_label(x), ' or ') from unnest(a.roles) x) end)
    where id = p_id;
    for v_user in select * from private.org_admin_ids(a.organization_id) loop
      perform private.notify(a.organization_id, v_user, 'approval_requested',
        'Nobody can approve ' || s.code,
        a.label || ': give the role to someone, or change "Who approves what".',
        'approval_steps', null, s.code);
    end loop;
  end if;
end;
$$;

-- Tell everyone with one of these roles (staff, not the requester).
create function private.notify_roles(
  p_org uuid, p_roles public.app_role[], p_except uuid, p_type public.notification_type,
  p_title text, p_body text, p_table text, p_id uuid, p_code text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid;
begin
  for v_user in
    select m.user_id from public.memberships m
    where m.organization_id = p_org and m.roles && p_roles
      and private.is_staff_member(p_org, m.user_id) and m.user_id is distinct from p_except
  loop
    perform private.notify(p_org, v_user, p_type, p_title, p_body, p_table, p_id, p_code);
  end loop;
end;
$$;

-- A stage has no more steps.
create or replace function private.approval_stage_done(p_org uuid, p_table text, p_id uuid, p_stage text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  r public.requisitions;
  p public.purchase_orders;
begin
  if p_table = 'purchase_orders' then
    update public.purchase_orders set status = 'approved' where id = p_id returning * into p;
    select * into r from public.requisitions where id = p.requisition_id;
    perform private.notify_roles(p_org, array['procurement_manager', 'procurement_executive']::public.app_role[], null,
      'requisition_approved', 'Approved by Accounts: ' || p.code, r.title || ' · send it to the vendor',
      'purchase_orders', p.id, p.code);
    return;
  end if;
  if p_table <> 'requisitions' then return; end if;

  if p_stage = 'need' then
    update public.requisitions set status = 'need_approved', need_approved_at = now() where id = p_id returning * into r;
    perform private.notify(p_org, r.requester_id, 'requisition_approved', 'Approved by the HOD: ' || r.code,
      r.title || case when r.urgent then ' · the Procurement Manager selects the vendor'
                      else ' · now with procurement for quotations' end,
      'requisitions', r.id, r.code);
    if r.urgent then
      perform private.notify_roles(p_org, array['procurement_manager']::public.app_role[], r.requester_id,
        'requisition_approved', 'Urgent, select the vendor: ' || r.code, r.title, 'requisitions', r.id, r.code);
    else
      perform private.notify_roles(p_org, array['procurement_executive']::public.app_role[], r.requester_id,
        'requisition_approved', 'To buy: ' || r.code, r.title || ' · collect quotations, then send them to the HOD',
        'requisitions', r.id, r.code);
    end if;
  elsif p_stage = 'spend' then
    update public.requisitions set status = 'approved' where id = p_id returning * into r;
    perform private.notify(p_org, r.requester_id, 'requisition_approved', 'Approved: ' || r.code,
      r.title || ' · the purchase order comes next', 'requisitions', r.id, r.code);
    perform private.notify_roles(p_org, array['procurement_manager']::public.app_role[], r.requester_id,
      'requisition_approved', 'Generate the purchase order: ' || r.code, r.title, 'requisitions', r.id, r.code);
  end if;
end;
$$;

-- Take the snapshot of a stage's steps and start the first. Bands: above
-- amount_from, up to and including amount_to.
create or replace function private.start_approval_stage(p_org uuid, p_table text, p_id uuid, p_stage text, p_amount numeric)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  r public.requisitions;
  v_round integer;
  s public.approval_steps;
  ap record;
  v_first uuid;
  v_new uuid;
begin
  if p_table = 'purchase_orders' then
    select r2.* into r from public.purchase_orders p join public.requisitions r2 on r2.id = p.requisition_id where p.id = p_id;
    select p.round into v_round from public.purchase_orders p where p.id = p_id;
  else
    select * into r from public.requisitions where id = p_id;
    v_round := r.round;
  end if;
  for s in
    select * from public.approval_steps st
    where st.organization_id = p_org and st.active and st.stage = p_stage
      and (p_stage = 'po' or st.route = case when r.urgent then 'urgent' else 'standard' end)
      and (st.amount_from is null or p_amount > st.amount_from)
      and (st.amount_to is null or p_amount <= st.amount_to)
    order by st.position, st.created_at
  loop
    if s.approver_kind = 'department_head' then
      select * into ap from private.resolve_department_approver(p_org, r.department_id, r.requester_id);
      insert into public.approvals (organization_id, entity_table, entity_id, round, stage, position, label, approver_kind,
                                    roles, assignee_id, on_behalf_of, route_note, amount)
      values (p_org, p_table, p_id, v_round, p_stage, s.position, s.label, s.approver_kind,
              case when ap.approver_user_id is null then array[ap.approver_role] else '{}' end,
              ap.approver_user_id, ap.on_behalf_of, ap.note, p_amount)
      returning id into v_new;
    else
      insert into public.approvals (organization_id, entity_table, entity_id, round, stage, position, label, approver_kind,
                                    roles, route_note, amount)
      values (p_org, p_table, p_id, v_round, p_stage, s.position, s.label, s.approver_kind, s.roles,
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

-- The HOD's turn to select a quotation (standard route).
create function private.start_selection(p_org uuid, p_req uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  r public.requisitions;
  ap record;
  v_new uuid;
begin
  select * into r from public.requisitions where id = p_req;
  update public.approvals set status = 'cancelled'
  where entity_table = 'requisitions' and entity_id = p_req and stage = 'selection' and status in ('waiting', 'pending');
  select * into ap from private.resolve_department_approver(p_org, r.department_id, r.requester_id);
  insert into public.approvals (organization_id, entity_table, entity_id, round, stage, position, label, approver_kind,
                                roles, assignee_id, on_behalf_of, route_note, amount)
  values (p_org, 'requisitions', p_req, r.round, 'selection', 1, 'Select a quotation (Head of department)', 'department_head',
          case when ap.approver_user_id is null then array[ap.approver_role] else '{}' end,
          ap.approver_user_id, ap.on_behalf_of, ap.note, 0)
  returning id into v_new;
  update public.requisitions set status = 'selection_pending' where id = p_req;
  perform private.approval_activate(v_new);
end;
$$;

-- Approve, send back or reject one step.
--   need       send back → the requester edits and resends
--   selection  send back → the Executive collects more quotations
--   spend      send back → the HOD selects again (urgent: the PM)
--   po         approve or send back (the PM changes the draft); no reject
create or replace function public.decide_approval(p_org uuid, p_approval uuid, p_decision text, p_remarks text)
returns public.requisition_status
language plpgsql
security definer
set search_path = ''
as $$
declare
  a public.approvals;
  r public.requisitions;
  p public.purchase_orders;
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
  if a.entity_table = 'purchase_orders' then
    select * into p from public.purchase_orders where id = a.entity_id for update;
    select * into r from public.requisitions where id = p.requisition_id;
  else
    select * into r from public.requisitions where id = a.entity_id for update;
  end if;
  select * into a from public.approvals where id = p_approval for update;
  if a.status <> 'pending' then
    raise exception 'This step has already been decided.' using errcode = '22023';
  end if;
  if v_me is not distinct from r.requester_id then
    raise exception 'You raised this request, so someone else has to approve it.' using errcode = '42501';
  end if;
  if a.stage = 'selection' and p_decision = 'approve' then
    raise exception 'Select one of the quotations instead.' using errcode = '22023';
  end if;
  if a.stage = 'po' and p_decision = 'reject' then
    raise exception 'Approve the purchase order, or send it back to the Procurement Manager to change.' using errcode = '22023';
  end if;
  if not private.approval_can_decide(a, v_me) then
    if a.stage <> 'selection' and exists (
         select 1 from public.approvals x where x.entity_table = a.entity_table and x.entity_id = a.entity_id
           and x.round = a.round and x.status = 'approved' and x.decided_by = v_me and x.stage <> 'selection') then
      raise exception 'You approved an earlier step of this request, so someone else approves this one.' using errcode = '42501';
    end if;
    raise exception 'This step is for %.', coalesce(private.person_name(a.assignee_id),
      (select string_agg(private.role_label(x), ' or ') from unnest(a.roles) x)) using errcode = '42501';
  end if;
  if p_decision <> 'approve' and v_remarks is null then
    raise exception 'Say why, so they know what to change.' using errcode = '22023';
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
    return (select status from public.requisitions where id = r.id);
  end if;

  update public.approvals set status = 'cancelled'
  where entity_table = a.entity_table and entity_id = a.entity_id and status = 'waiting';

  if a.entity_table = 'purchase_orders' then
    update public.purchase_orders set status = 'draft' where id = p.id;
    perform private.notify_roles(p_org, array['procurement_manager']::public.app_role[], null,
      'approval_returned', 'Sent back: ' || p.code, private.person_name(v_me) || ': ' || v_remarks,
      'purchase_orders', p.id, p.code);
  elsif p_decision = 'reject' then
    update public.requisitions set status = 'rejected', closed_at = now(), closed_reason = v_remarks where id = r.id;
    perform private.notify(p_org, r.requester_id, 'approval_rejected', 'Rejected: ' || r.code,
      private.person_name(v_me) || ': ' || v_remarks, 'requisitions', r.id, r.code);
  elsif a.stage = 'selection' then
    update public.requisitions set status = 'need_approved' where id = r.id;
    perform private.notify_roles(p_org, array['procurement_executive', 'procurement_manager']::public.app_role[], r.requester_id,
      'approval_returned', 'More quotations wanted: ' || r.code, private.person_name(v_me) || ': ' || v_remarks,
      'requisitions', r.id, r.code);
  elsif a.stage = 'spend' then
    update public.requisitions set chosen_quotation_id = null, chosen_reason = null, chosen_by = null, chosen_at = null
    where id = r.id;
    if r.urgent then
      update public.requisitions set status = 'need_approved' where id = r.id;
      perform private.notify_roles(p_org, array['procurement_manager']::public.app_role[], r.requester_id,
        'approval_returned', 'Select the vendor again: ' || r.code, private.person_name(v_me) || ': ' || v_remarks,
        'requisitions', r.id, r.code);
    else
      perform private.start_selection(p_org, r.id);
    end if;
  else
    update public.requisitions set status = 'returned' where id = r.id;
    perform private.notify(p_org, r.requester_id, 'approval_returned', 'Sent back: ' || r.code,
      private.person_name(v_me) || ': ' || v_remarks, 'requisitions', r.id, r.code);
  end if;
  return (select status from public.requisitions where id = r.id);
end;
$$;

-- Daily: remind the people a step has waited on for N days (setting).
create or replace function private.remind_pending_approvals()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  a public.approvals;
  s record;
  v_user uuid;
  n integer := 0;
begin
  for a in
    select x.* from public.approvals x
    join public.procurement_settings st on st.organization_id = x.organization_id and st.approval_reminder_days > 0
    join public.organizations o on o.id = x.organization_id and o.status = 'active'
    where x.status = 'pending'
      and x.pending_since < now() - make_interval(days => st.approval_reminder_days)
      and (x.reminded_at is null or x.reminded_at < now() - make_interval(days => st.approval_reminder_days))
      and private.org_has_module(x.organization_id, 'procurement')
    for update of x skip locked
  loop
    select * into s from private.approval_subject(a.entity_table, a.entity_id);
    for v_user in select * from private.approval_deciders(a) loop
      perform private.notify(a.organization_id, v_user, 'approval_requested',
        'Still waiting for you: ' || s.code,
        s.title || ' · ' || a.label || ' · waiting since ' || to_char(a.pending_since at time zone
          (select o.time_zone from public.organizations o where o.id = a.organization_id), 'DD-MM-YYYY'),
        a.entity_table, a.entity_id, s.code);
    end loop;
    update public.approvals set reminded_at = now() where id = a.id;
    n := n + 1;
  end loop;
  return n;
end;
$$;

-- Withdraw (the requester), until the spend stage starts.
create or replace function public.cancel_requisition(p_org uuid, p_id uuid, p_reason text)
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
  if r.status not in ('draft', 'submitted', 'returned', 'need_approved', 'selection_pending') then
    raise exception 'It can''t be withdrawn now.' using errcode = '22023';
  end if;
  update public.approvals set status = 'cancelled'
  where entity_table = 'requisitions' and entity_id = p_id and status in ('waiting', 'pending');
  update public.requisitions
  set status = 'cancelled', closed_at = now(), closed_reason = nullif(trim(coalesce(p_reason, '')), '')
  where id = p_id;
end;
$$;

-- ── Quotations and selection ───────────────────────────────────────────────

-- Add or change a quotation. Standard: the Executive or Manager; urgent:
-- the Procurement Manager (who selects the vendor directly).
create or replace function public.save_quotation(
  p_org uuid, p_id uuid, p_requisition uuid, p_vendor uuid, p_vendor_ref text, p_quoted_on date, p_valid_until date,
  p_delivery_days integer, p_terms text, p_matches_spec boolean, p_notes text, p_lines jsonb)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  r public.requisitions;
  q public.quotations;
  v_id uuid;
  it record;
  ln jsonb;
  v_price numeric;
  v_tax numeric;
  v_line numeric;
  v_sub numeric := 0;
  v_taxes numeric := 0;
  v_old_amount numeric;
begin
  if not private.handles_quotations(p_org) then
    raise exception 'Only the Procurement Executive or Manager records quotations.' using errcode = '42501';
  end if;
  select * into r from public.requisitions where id = p_requisition and organization_id = p_org for update;
  if not found then
    raise exception 'That requisition no longer exists.' using errcode = '22023';
  end if;
  if r.urgent and not private.has_role(p_org, 'procurement_manager') then
    raise exception 'On an urgent request the Procurement Manager enters the vendor and prices.' using errcode = '42501';
  end if;
  if r.status not in ('need_approved', 'selection_pending', 'spend_pending', 'approved') then
    raise exception 'Quotations are collected once the HOD has approved the need.' using errcode = '22023';
  end if;
  if not exists (select 1 from public.vendors v where v.id = p_vendor and v.organization_id = p_org) then
    raise exception 'Choose a vendor from the Vendors list.' using errcode = '22023';
  end if;
  if p_valid_until is not null and p_quoted_on is not null and p_valid_until < p_quoted_on then
    raise exception '"Valid until" is before the quotation date.' using errcode = '22023';
  end if;
  if jsonb_typeof(p_lines) <> 'array' then
    raise exception 'Enter a price for each item.' using errcode = '22023';
  end if;

  if p_id is null then
    if exists (select 1 from public.quotations x where x.requisition_id = p_requisition and x.vendor_id = p_vendor and x.status = 'received') then
      raise exception 'There is already a quotation from this vendor. Change that one instead.' using errcode = '22023';
    end if;
    insert into public.quotations (organization_id, requisition_id, vendor_id, vendor_ref, quoted_on, valid_until, delivery_days, terms, matches_spec, notes)
    values (p_org, p_requisition, p_vendor, nullif(trim(coalesce(p_vendor_ref, '')), ''), p_quoted_on, p_valid_until, p_delivery_days,
            nullif(trim(coalesce(p_terms, '')), ''), coalesce(p_matches_spec, true), nullif(trim(coalesce(p_notes, '')), ''))
    returning id into v_id;
  else
    select * into q from public.quotations where id = p_id and organization_id = p_org and requisition_id = p_requisition for update;
    if not found or q.status <> 'received' then
      raise exception 'That quotation was withdrawn or removed. Refresh the page.' using errcode = '22023';
    end if;
    if q.vendor_id <> p_vendor and exists (select 1 from public.quotations x where x.requisition_id = p_requisition
                                            and x.vendor_id = p_vendor and x.status = 'received' and x.id <> p_id) then
      raise exception 'There is already a quotation from this vendor.' using errcode = '22023';
    end if;
    v_old_amount := private.spend_amount(p_id);
    update public.quotations
    set vendor_id = p_vendor, vendor_ref = nullif(trim(coalesce(p_vendor_ref, '')), ''), quoted_on = p_quoted_on,
        valid_until = p_valid_until, delivery_days = p_delivery_days, terms = nullif(trim(coalesce(p_terms, '')), ''),
        matches_spec = coalesce(p_matches_spec, true), notes = nullif(trim(coalesce(p_notes, '')), '')
    where id = p_id;
    v_id := p_id;
  end if;

  for it in select i.* from public.requisition_items i where i.requisition_id = p_requisition order by i.line_no loop
    ln := null;
    select e into ln from jsonb_array_elements(p_lines) e where e ->> 'requisition_item_id' = it.id::text limit 1;
    if ln is null or coalesce(ln ->> 'unit_price', '') !~ '^\d{1,12}(\.\d{1,2})?$' then
      raise exception 'Item %: enter the price per unit.', it.line_no using errcode = '22023';
    end if;
    if coalesce(nullif(ln ->> 'tax_percent', ''), '0') !~ '^\d{1,3}(\.\d{1,2})?$' or coalesce(nullif(ln ->> 'tax_percent', ''), '0')::numeric > 100 then
      raise exception 'Item %: tax is a percentage from 0 to 100.', it.line_no using errcode = '22023';
    end if;
    v_price := (ln ->> 'unit_price')::numeric;
    v_tax := coalesce(nullif(ln ->> 'tax_percent', ''), '0')::numeric;
    v_line := round(v_price * it.quantity, 2);
    insert into public.quotation_items (organization_id, quotation_id, requisition_item_id, unit_price, tax_percent, quantity, line_total)
    values (p_org, v_id, it.id, v_price, v_tax, it.quantity, v_line)
    on conflict (quotation_id, requisition_item_id)
      do update set unit_price = excluded.unit_price, tax_percent = excluded.tax_percent,
                    quantity = excluded.quantity, line_total = excluded.line_total;
    v_sub := v_sub + v_line;
    v_taxes := v_taxes + round(v_line * v_tax / 100, 2);
  end loop;
  update public.quotations set subtotal = v_sub, tax = v_taxes, total = v_sub + v_taxes where id = v_id;

  -- The chosen quotation's amount changed: the spend is approved again.
  if r.chosen_quotation_id = v_id and private.spend_amount(v_id) is distinct from v_old_amount then
    perform private.restart_spend(p_org, p_requisition);
  end if;
  return v_id;
end;
$$;

-- The Executive sends the quotations to the HOD to select one.
create function public.send_quotations_to_hod(p_org uuid, p_req uuid)
returns public.requisition_status
language plpgsql
security definer
set search_path = ''
as $$
declare
  r public.requisitions;
  v_min integer;
  v_count integer;
begin
  if not private.handles_quotations(p_org) then
    raise exception 'Only the Procurement Executive or Manager sends quotations to the HOD.' using errcode = '42501';
  end if;
  select * into r from public.requisitions where id = p_req and organization_id = p_org for update;
  if not found then
    raise exception 'That requisition no longer exists.' using errcode = '22023';
  end if;
  if r.urgent then
    raise exception 'An urgent request has no quotation round: the Procurement Manager selects the vendor.' using errcode = '22023';
  end if;
  if r.status <> 'need_approved' then
    raise exception 'Quotations go to the HOD after the need is approved, before one is selected.' using errcode = '22023';
  end if;
  v_min := coalesce((select s.min_quotes from public.procurement_settings s where s.organization_id = p_org), 2);
  select count(*) into v_count from public.quotations x where x.requisition_id = r.id and x.status = 'received';
  if v_count < v_min then
    raise exception 'Collect at least % quotations first (% so far).', v_min, v_count using errcode = '22023';
  end if;
  perform private.start_selection(p_org, r.id);
  return (select status from public.requisitions where id = r.id);
end;
$$;

-- Select the quotation to buy from: the HOD (standard), or the Procurement
-- Manager directly (urgent). The spend stage starts for its amount.
create or replace function public.choose_quotation(p_org uuid, p_quote uuid, p_reason text)
returns public.requisition_status
language plpgsql
security definer
set search_path = ''
as $$
declare
  q public.quotations;
  r public.requisitions;
  a public.approvals;
  v_me uuid := (select auth.uid());
  v_min integer;
  v_count integer;
  v_reason text := nullif(trim(coalesce(p_reason, '')), '');
begin
  select * into q from public.quotations where id = p_quote and organization_id = p_org;
  if not found or q.status <> 'received' or not private.org_has_module(p_org, 'procurement') then
    raise exception 'That quotation was withdrawn. Refresh the page.' using errcode = '22023';
  end if;
  select * into r from public.requisitions where id = q.requisition_id for update;
  if v_reason is null then
    raise exception 'Say why this one, e.g. "lowest price that meets the specification".' using errcode = '22023';
  end if;
  if length(v_reason) > 500 then
    raise exception 'Keep the reason under 500 characters.' using errcode = '22023';
  end if;

  if r.urgent then
    if not private.has_role(p_org, 'procurement_manager') then
      raise exception 'On an urgent request the Procurement Manager selects the vendor.' using errcode = '42501';
    end if;
    if v_me is not distinct from r.requester_id then
      raise exception 'You raised this request, so another Procurement Manager selects the vendor.' using errcode = '42501';
    end if;
    if r.status not in ('need_approved', 'spend_pending', 'approved') then
      raise exception 'The vendor is selected once the HOD has approved the need.' using errcode = '22023';
    end if;
    if r.chosen_quotation_id = p_quote then
      raise exception 'This is already the selected vendor.' using errcode = '22023';
    end if;
  else
    if r.status <> 'selection_pending' then
      raise exception 'The HOD selects a quotation once the Procurement Executive sends them.' using errcode = '22023';
    end if;
    select * into a from public.approvals
    where entity_table = 'requisitions' and entity_id = r.id and stage = 'selection' and status = 'pending'
    order by created_at desc limit 1
    for update;
    if not found or not private.approval_can_decide(a, v_me) then
      raise exception 'The Head of department (%) selects the quotation.',
        coalesce(private.person_name(a.assignee_id), 'of the requester''s department') using errcode = '42501';
    end if;
    v_min := coalesce((select s.min_quotes from public.procurement_settings s where s.organization_id = p_org), 2);
    select count(*) into v_count from public.quotations x where x.requisition_id = r.id and x.status = 'received';
    if v_count < v_min then
      raise exception 'At least % quotations are needed (% so far).', v_min, v_count using errcode = '22023';
    end if;
    update public.approvals set status = 'approved', decided_by = v_me, decided_at = now(), remarks = v_reason where id = a.id;
  end if;

  update public.requisitions
  set chosen_quotation_id = p_quote, chosen_reason = v_reason, chosen_by = v_me, chosen_at = now()
  where id = r.id;
  perform private.restart_spend(p_org, r.id);
  return (select status from public.requisitions where id = r.id);
end;
$$;

-- ── Purchase orders ────────────────────────────────────────────────────────

-- The Procurement Manager generates the PO (a draft) from the approved requisition.
create or replace function public.create_purchase_order(p_org uuid, p_requisition uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  r public.requisitions;
  q public.quotations;
  s public.procurement_settings;
  v_id uuid;
begin
  if not (private.has_role(p_org, 'procurement_manager') and private.org_has_module(p_org, 'procurement')) then
    raise exception 'Only the Procurement Manager generates purchase orders.' using errcode = '42501';
  end if;
  select * into r from public.requisitions where id = p_requisition and organization_id = p_org for update;
  if not found then
    raise exception 'That requisition no longer exists.' using errcode = '22023';
  end if;
  if r.status <> 'approved' or r.chosen_quotation_id is null then
    raise exception 'A purchase order is generated once every approval is in.' using errcode = '22023';
  end if;
  if exists (select 1 from public.purchase_orders p where p.requisition_id = r.id and p.status <> 'cancelled') then
    raise exception 'There is already a purchase order for this requisition.' using errcode = '22023';
  end if;
  select * into q from public.quotations where id = r.chosen_quotation_id;
  select * into s from public.procurement_settings where organization_id = p_org;

  insert into public.purchase_orders (organization_id, requisition_id, quotation_id, vendor_id, deliver_by, delivery_address, terms, subtotal, tax, total)
  values (p_org, r.id, q.id, q.vendor_id,
          coalesce(r.needed_by, case when q.delivery_days is not null then private.org_today(p_org) + q.delivery_days end),
          s.po_delivery_address, s.po_terms, q.subtotal, q.tax, q.total)
  returning id into v_id;

  insert into public.po_items (organization_id, po_id, requisition_item_id, line_no, description, specs, quantity, unit, unit_price, tax_percent, line_total)
  select p_org, v_id, i.id, i.line_no, i.description, i.specs, qi.quantity, i.unit, qi.unit_price, qi.tax_percent, qi.line_total
  from public.quotation_items qi
  join public.requisition_items i on i.id = qi.requisition_item_id
  where qi.quotation_id = q.id
  order by i.line_no;
  return v_id;
end;
$$;

create or replace function public.update_purchase_order(p_org uuid, p_po uuid, p_deliver_by date, p_address text, p_terms text, p_notes text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  p public.purchase_orders;
begin
  if not (private.has_role(p_org, 'procurement_manager') and private.org_has_module(p_org, 'procurement')) then
    raise exception 'Only the Procurement Manager changes purchase orders.' using errcode = '42501';
  end if;
  select * into p from public.purchase_orders where id = p_po and organization_id = p_org for update;
  if not found or p.status <> 'draft' then
    raise exception 'Only a draft purchase order can be changed.' using errcode = '22023';
  end if;
  if p_deliver_by is not null and p_deliver_by < private.org_today(p_org) then
    raise exception 'The delivery date has passed.' using errcode = '22023';
  end if;
  update public.purchase_orders
  set deliver_by = p_deliver_by,
      delivery_address = nullif(trim(coalesce(p_address, '')), ''),
      terms = nullif(trim(coalesce(p_terms, '')), ''),
      notes = nullif(trim(coalesce(p_notes, '')), '')
  where id = p_po;
end;
$$;

-- The PM sends the draft to Accounts ("po" stage at the PO total).
create function public.submit_purchase_order(p_org uuid, p_po uuid)
returns public.po_status
language plpgsql
security definer
set search_path = ''
as $$
declare
  p public.purchase_orders;
begin
  if not (private.has_role(p_org, 'procurement_manager') and private.org_has_module(p_org, 'procurement')) then
    raise exception 'Only the Procurement Manager sends a purchase order to Accounts.' using errcode = '42501';
  end if;
  select * into p from public.purchase_orders where id = p_po and organization_id = p_org for update;
  if not found or p.status <> 'draft' then
    raise exception 'Only a draft purchase order goes to Accounts.' using errcode = '22023';
  end if;
  update public.purchase_orders set status = 'pending_approval', round = round + 1 where id = p_po;
  perform private.start_approval_stage(p_org, 'purchase_orders', p_po, 'po', p.total);
  return (select status from public.purchase_orders where id = p_po);
end;
$$;

-- Send it to the vendor (after Accounts): the requisition is ordered.
create or replace function public.issue_purchase_order(p_org uuid, p_po uuid, p_sent_to text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  p public.purchase_orders;
  r public.requisitions;
  v_vendor text;
  v_user uuid;
  v_sent text := nullif(trim(coalesce(p_sent_to, '')), '');
begin
  if not private.handles_quotations(p_org) then
    raise exception 'Only the Procurement Manager or Executive sends purchase orders.' using errcode = '42501';
  end if;
  select * into p from public.purchase_orders where id = p_po and organization_id = p_org for update;
  if not found then
    raise exception 'That purchase order no longer exists.' using errcode = '22023';
  end if;
  if p.status in ('draft', 'pending_approval') then
    raise exception 'Accounts approves it before it goes to the vendor.' using errcode = '22023';
  end if;
  if p.status <> 'approved' then
    raise exception 'It has already been sent.' using errcode = '22023';
  end if;
  if v_sent is null then
    raise exception 'Say who it was sent to, e.g. the vendor''s email.' using errcode = '22023';
  end if;
  select * into r from public.requisitions where id = p.requisition_id for update;
  if r.status <> 'approved' then
    raise exception 'The requisition is no longer approved.' using errcode = '22023';
  end if;
  update public.purchase_orders set status = 'issued', issued_at = now(), issued_by = (select auth.uid()), sent_to = v_sent where id = p_po;
  update public.requisitions set status = 'ordered' where id = r.id;
  select v.name into v_vendor from public.vendors v where v.id = p.vendor_id;

  perform private.notify(p_org, r.requester_id, 'po_issued', 'Ordered: ' || r.code,
    r.title || ' · ' || p.code || ' sent to ' || coalesce(v_vendor, 'the vendor'), 'requisitions', r.id, r.code);
  for v_user in
    select distinct u from unnest((select s.po_copy_user_ids from public.procurement_settings s where s.organization_id = p_org)) u
    where private.is_staff_member(p_org, u) and u is distinct from r.requester_id
  loop
    perform private.notify(p_org, v_user, 'po_issued', 'Purchase order issued: ' || p.code,
      coalesce(v_vendor, 'A vendor') || ' · ' || r.title, 'purchase_orders', p.id, p.code);
  end loop;
end;
$$;

-- Cancel it (nothing received yet): the requisition is approved again.
create or replace function public.cancel_purchase_order(p_org uuid, p_po uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  p public.purchase_orders;
  v_reason text := nullif(trim(coalesce(p_reason, '')), '');
begin
  if not (private.has_role(p_org, 'procurement_manager') and private.org_has_module(p_org, 'procurement')) then
    raise exception 'Only the Procurement Manager cancels purchase orders.' using errcode = '42501';
  end if;
  select * into p from public.purchase_orders where id = p_po and organization_id = p_org for update;
  if not found or p.status not in ('draft', 'pending_approval', 'approved', 'issued', 'acknowledged') then
    raise exception 'It can''t be cancelled now.' using errcode = '22023';
  end if;
  if exists (select 1 from public.po_items i where i.po_id = p_po and i.received_quantity > 0) then
    raise exception 'Goods have been received against it, so it can''t be cancelled.' using errcode = '22023';
  end if;
  if v_reason is null then
    raise exception 'Say why it is cancelled.' using errcode = '22023';
  end if;
  update public.approvals set status = 'cancelled'
  where entity_table = 'purchase_orders' and entity_id = p_po and status in ('waiting', 'pending');
  update public.purchase_orders set status = 'cancelled', cancelled_at = now(), cancelled_reason = v_reason where id = p_po;
  update public.requisitions set status = 'approved' where id = p.requisition_id and status = 'ordered';
end;
$$;

-- ── Receiving: the Executive only; every accepted item into stock ──────────
drop function public.check_goods_receipt(uuid, uuid, text, boolean, text);
alter table public.goods_receipts
  drop column requester_checked_at, drop column requester_checked_by, drop column requester_ok, drop column requester_remarks,
  drop column security_checked_at, drop column security_checked_by, drop column security_ok, drop column security_remarks;

-- The store item each line goes into: an existing one, or a new one made at sign-off.
alter table public.goods_receipt_items
  add column spare_id uuid references public.spares (id) on delete set null,
  add column new_item_name text check (length(new_item_name) <= 120),
  add column new_item_sub_category_id uuid references public.sub_categories (id) on delete set null;

create or replace function private.handles_receipts(p_org uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p_org in (select private.my_org_ids_with_role(array['procurement_executive', 'procurement_manager']::public.app_role[]))
    and private.org_has_module(p_org, 'procurement');
$$;

-- Record (or change) a draft receipt. Lines are keyed by the PO line:
-- {po_item_id, received, accepted, rejected, condition, is_equipment,
--  warranty_until, spare_id | new_item: {name, sub_category_id}}.
create or replace function public.save_goods_receipt(
  p_org uuid, p_id uuid, p_po uuid, p_received_on date, p_delivery_note_no text, p_notes text, p_lines jsonb)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  p public.purchase_orders;
  g public.goods_receipts;
  v_id uuid;
  it record;
  ln jsonb;
  v_rec numeric;
  v_acc numeric;
  v_rej numeric;
  v_any boolean := false;
  v_warranty date;
  v_spare uuid;
  v_new_name text;
  v_new_sub uuid;
  num text := '^\d{1,9}$';
begin
  if not private.handles_receipts(p_org) then
    raise exception 'Only the Procurement Executive (or Manager) records receipts.' using errcode = '42501';
  end if;
  select * into p from public.purchase_orders where id = p_po and organization_id = p_org for update;
  if not found or p.status not in ('issued', 'acknowledged', 'part_received') then
    raise exception 'Goods are received against a purchase order sent to the vendor.' using errcode = '22023';
  end if;
  if p_received_on is null or p_received_on > private.org_today(p_org) then
    raise exception 'Enter the date the goods arrived (not in the future).' using errcode = '22023';
  end if;
  if length(trim(coalesce(p_delivery_note_no, ''))) = 0 then
    raise exception 'Enter the delivery note (challan) number.' using errcode = '22023';
  end if;
  if jsonb_typeof(p_lines) <> 'array' then
    raise exception 'Enter what was received.' using errcode = '22023';
  end if;

  if p_id is null then
    insert into public.goods_receipts (organization_id, po_id, received_on, delivery_note_no, notes)
    values (p_org, p_po, p_received_on, trim(p_delivery_note_no), nullif(trim(coalesce(p_notes, '')), ''))
    returning id into v_id;
  else
    select * into g from public.goods_receipts where id = p_id and organization_id = p_org and po_id = p_po for update;
    if not found or g.status <> 'draft' then
      raise exception 'Only a draft receipt can be changed.' using errcode = '22023';
    end if;
    update public.goods_receipts
    set received_on = p_received_on, delivery_note_no = trim(p_delivery_note_no), notes = nullif(trim(coalesce(p_notes, '')), '')
    where id = p_id;
    v_id := p_id;
  end if;

  for it in select pi.* from public.po_items pi where pi.po_id = p_po order by pi.line_no loop
    ln := null;
    select e into ln from jsonb_array_elements(p_lines) e where e ->> 'po_item_id' = it.id::text limit 1;
    if ln is null then
      v_rec := 0; v_acc := 0; v_rej := 0;
    else
      if coalesce(nullif(ln ->> 'received', ''), '0') !~ num or coalesce(nullif(ln ->> 'accepted', ''), '0') !~ num
         or coalesce(nullif(ln ->> 'rejected', ''), '0') !~ num then
        raise exception 'Line %: quantities are whole numbers.', it.line_no using errcode = '22023';
      end if;
      v_rec := coalesce(nullif(ln ->> 'received', ''), '0')::numeric;
      v_acc := coalesce(nullif(ln ->> 'accepted', ''), '0')::numeric;
      v_rej := coalesce(nullif(ln ->> 'rejected', ''), '0')::numeric;
    end if;
    if v_acc + v_rej <> v_rec then
      raise exception 'Line %: accepted and rejected must add up to what was received.', it.line_no using errcode = '22023';
    end if;
    if v_rec > it.quantity - it.received_quantity then
      raise exception 'Line %: more than is still due (% of %).', it.line_no, it.quantity - it.received_quantity, it.quantity using errcode = '22023';
    end if;
    if v_rej > 0 and length(trim(coalesce(ln ->> 'condition', ''))) = 0 then
      raise exception 'Line %: say why some were rejected.', it.line_no using errcode = '22023';
    end if;
    v_warranty := null;
    if ln is not null and nullif(ln ->> 'warranty_until', '') is not null then
      if (ln ->> 'warranty_until') !~ '^\d{4}-\d{2}-\d{2}$' then
        raise exception 'Line %: the warranty date is not a date.', it.line_no using errcode = '22023';
      end if;
      v_warranty := (ln ->> 'warranty_until')::date;
      if v_warranty < p_received_on then
        raise exception 'Line %: the warranty ends before the goods arrived.', it.line_no using errcode = '22023';
      end if;
    end if;
    -- The store item.
    v_spare := null; v_new_name := null; v_new_sub := null;
    if ln is not null and nullif(ln ->> 'spare_id', '') is not null then
      select s.id into v_spare from public.spares s where s.organization_id = p_org and s.id::text = ln ->> 'spare_id';
      if v_spare is null then
        raise exception 'Line %: that store item isn''t in this organisation''s list.', it.line_no using errcode = '22023';
      end if;
    elsif ln is not null and jsonb_typeof(ln -> 'new_item') = 'object' then
      v_new_name := nullif(left(trim(coalesce(ln -> 'new_item' ->> 'name', '')), 120), '');
      select s.id into v_new_sub from public.sub_categories s
      where s.organization_id = p_org and s.id::text = ln -> 'new_item' ->> 'sub_category_id';
      if v_new_sub is null then
        raise exception 'Line %: choose the sub-category for the new store item.', it.line_no using errcode = '22023';
      end if;
      v_new_name := coalesce(v_new_name, left(it.description, 120));
    end if;
    if v_rec > 0 then v_any := true; end if;
    insert into public.goods_receipt_items (organization_id, receipt_id, po_item_id, received_qty, accepted_qty, rejected_qty, condition,
                                            is_equipment, warranty_until, spare_id, new_item_name, new_item_sub_category_id)
    values (p_org, v_id, it.id, v_rec, v_acc, v_rej, nullif(trim(coalesce(ln ->> 'condition', '')), ''),
            coalesce((ln ->> 'is_equipment')::boolean, false), v_warranty, v_spare, v_new_name, v_new_sub)
    on conflict (receipt_id, po_item_id) do update
      set received_qty = excluded.received_qty, accepted_qty = excluded.accepted_qty, rejected_qty = excluded.rejected_qty,
          condition = excluded.condition, is_equipment = excluded.is_equipment, warranty_until = excluded.warranty_until,
          spare_id = excluded.spare_id, new_item_name = excluded.new_item_name, new_item_sub_category_id = excluded.new_item_sub_category_id;
  end loop;
  if not v_any then
    raise exception 'Enter what was received on at least one line.' using errcode = '22023';
  end if;
  return v_id;
end;
$$;

-- Accepted, but not yet issued, per requisition line (signed receipts only).
create function private.requisition_item_accepted(p_item uuid)
returns numeric
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(sum(gi.accepted_qty), 0)
  from public.goods_receipt_items gi
  join public.goods_receipts g on g.id = gi.receipt_id and g.status = 'signed'
  join public.po_items pi on pi.id = gi.po_item_id
  join public.purchase_orders p on p.id = pi.po_id and p.status <> 'cancelled'
  where pi.requisition_item_id = p_item;
$$;

-- Everything received is issued: the requisition is completed, the PO closed.
create function private.complete_if_issued(p_req uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  p public.purchase_orders;
begin
  select * into p from public.purchase_orders where requisition_id = p_req and status <> 'cancelled';
  if not found or p.status <> 'received' then return; end if;
  if exists (select 1 from public.requisition_items i where i.requisition_id = p_req
             and i.issued_qty < private.requisition_item_accepted(i.id)) then
    return;
  end if;
  update public.purchase_orders set status = 'closed' where id = p.id;
  update public.requisitions set status = 'completed', closed_at = now() where id = p_req and status = 'ordered';
end;
$$;

-- The Executive signs it off: quantities against the PO, accepted items into stock.
create or replace function public.sign_off_goods_receipt(p_org uuid, p_id uuid)
returns public.po_status
language plpgsql
security definer
set search_path = ''
as $$
declare
  g public.goods_receipts;
  p public.purchase_orders;
  r public.requisitions;
  it record;
  v_spare uuid;
  v_status public.po_status;
  v_user uuid;
begin
  if not private.handles_receipts(p_org) then
    raise exception 'Only the Procurement Executive (or Manager) signs off a receipt.' using errcode = '42501';
  end if;
  if not private.org_has_module(p_org, 'spares') then
    raise exception 'Switch on the Spares module first: received goods go into the store''s stock.' using errcode = '22023';
  end if;
  select * into g from public.goods_receipts where id = p_id and organization_id = p_org for update;
  if not found or g.status <> 'draft' then
    raise exception 'It has already been signed off or cancelled.' using errcode = '22023';
  end if;
  select * into p from public.purchase_orders where id = g.po_id for update;
  select * into r from public.requisitions where id = p.requisition_id;
  if exists (select 1 from public.goods_receipt_items gi join public.po_items pi on pi.id = gi.po_item_id
             where gi.receipt_id = p_id and gi.received_qty > pi.quantity - pi.received_quantity) then
    raise exception 'Some of it was received on another receipt meanwhile. Change the quantities.' using errcode = '22023';
  end if;

  update public.goods_receipts set status = 'signed', signed_off_at = now(), signed_off_by = (select auth.uid()) where id = p_id;
  update public.po_items pi set received_quantity = pi.received_quantity + gi.received_qty
  from public.goods_receipt_items gi where gi.receipt_id = p_id and gi.po_item_id = pi.id;
  v_status := case when exists (select 1 from public.po_items pi where pi.po_id = p.id and pi.received_quantity < pi.quantity)
                   then 'part_received' else 'received' end;
  update public.purchase_orders set status = v_status where id = p.id;

  for it in
    select gi.*, pi.description, pi.line_no, pi.unit_price, pi.requisition_item_id, ri.spare_id as item_spare
    from public.goods_receipt_items gi
    join public.po_items pi on pi.id = gi.po_item_id
    left join public.requisition_items ri on ri.id = pi.requisition_item_id
    where gi.receipt_id = p_id and gi.accepted_qty > 0
    order by pi.line_no
  loop
    v_spare := coalesce(it.spare_id, it.item_spare);
    if v_spare is null and it.new_item_sub_category_id is not null then
      insert into public.spares (organization_id, name, sub_category_id, quantity, unit_cost, vendor_id, purchase_date)
      values (p_org, coalesce(it.new_item_name, left(it.description, 120)), it.new_item_sub_category_id, 0,
              it.unit_price, p.vendor_id, g.received_on)
      returning id into v_spare;
    end if;
    if v_spare is null then
      raise exception 'Line %: choose the store item it goes into, or add it as a new one.', it.line_no using errcode = '22023';
    end if;
    update public.goods_receipt_items set spare_id = v_spare where id = it.id;
    update public.requisition_items set spare_id = v_spare where id = it.requisition_item_id and spare_id is null;
    insert into public.stock_movements (organization_id, spare_id, change, reason, note)
    values (p_org, v_spare, it.accepted_qty::integer, 'received', left(g.code || ' · ' || p.code || ' · ' || r.code, 200));
    if it.is_equipment then
      for v_user in select * from private.org_admin_ids(p_org) loop
        perform private.notify(p_org, v_user, 'asset_to_register', 'Register as an asset: ' || it.description,
          trim(to_char(it.accepted_qty, 'FM999999990')) || ' received on ' || g.code || ' (' || p.code || ')',
          'goods_receipt_items', it.id, g.code);
      end loop;
    end if;
  end loop;

  perform private.notify(p_org, r.requester_id, 'goods_received', 'Received: ' || r.code,
    r.title || ' · ' || g.code || ' · it will be issued to you' ||
    case when v_status = 'part_received' then ' · the rest is still due' else '' end,
    'requisitions', r.id, r.code);
  perform private.complete_if_issued(r.id);
  return v_status;
end;
$$;

-- ── Issuing to the requester ───────────────────────────────────────────────
create table public.requisition_issues (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  code text not null default '',
  requisition_id uuid not null references public.requisitions (id),
  note text check (length(note) <= 500),
  issued_by uuid references public.profiles (id) on delete set null default auth.uid(),
  issued_at timestamptz not null default now(),
  unique (organization_id, code)
);
create index requisition_issues_req on public.requisition_issues (requisition_id);
create index requisition_issues_by on public.requisition_issues (issued_by);

create table public.requisition_issue_items (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  issue_id uuid not null references public.requisition_issues (id) on delete cascade,
  requisition_item_id uuid not null references public.requisition_items (id),
  spare_id uuid references public.spares (id) on delete set null,
  quantity integer not null check (quantity > 0),
  unique (issue_id, requisition_item_id)
);
create index requisition_issue_items_item on public.requisition_issue_items (requisition_item_id);
create index requisition_issue_items_spare on public.requisition_issue_items (spare_id);
create index requisition_issue_items_org on public.requisition_issue_items (organization_id);
create index requisition_issues_org on public.requisition_issues (organization_id);

create function private.requisition_issue_before_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.code := private.make_number(
    new.organization_id, 'requisition_issue',
    coalesce(nullif(trim((select s.number_prefixes ->> 'issue' from public.procurement_settings s
                          where s.organization_id = new.organization_id)), ''), 'ISS'),
    true);
  return new;
end;
$$;
create trigger requisition_issues_before_insert before insert on public.requisition_issues
  for each row execute function private.requisition_issue_before_insert();
create trigger requisition_issues_audit after insert or update or delete on public.requisition_issues
  for each row execute function private.audit_row();
create trigger requisition_issue_items_audit after insert or update or delete on public.requisition_issue_items
  for each row execute function private.audit_row();

-- Issue received goods to the requester: out of stock, against the requisition.
-- Lines: [{requisition_item_id, quantity}].
create function public.issue_to_requester(p_org uuid, p_req uuid, p_lines jsonb, p_note text)
returns public.requisition_status
language plpgsql
security definer
set search_path = ''
as $$
declare
  r public.requisitions;
  it record;
  l public.requisition_items;
  v_issue uuid;
  v_code text;
  v_qty integer;
  v_left numeric;
  v_given text := '';
  v_note text := nullif(left(trim(coalesce(p_note, '')), 500), '');
begin
  if not private.handles_receipts(p_org) then
    raise exception 'Only the Procurement Executive (or Manager) issues goods.' using errcode = '42501';
  end if;
  if not private.org_has_module(p_org, 'spares') then
    raise exception 'Switch on the Spares module first: goods are issued from the store''s stock.' using errcode = '22023';
  end if;
  select * into r from public.requisitions where id = p_req and organization_id = p_org for update;
  if not found then
    raise exception 'That requisition no longer exists.' using errcode = '22023';
  end if;
  if r.status <> 'ordered' then
    raise exception 'Goods are issued once they have been received.' using errcode = '22023';
  end if;
  if jsonb_typeof(p_lines) is distinct from 'array' then
    raise exception 'Enter how many you are giving.' using errcode = '22023';
  end if;

  for it in select e.value from jsonb_array_elements(p_lines) e loop
    select * into l from public.requisition_items i where i.requisition_id = p_req and i.id::text = it.value ->> 'requisition_item_id' for update;
    if not found then
      raise exception 'That line isn''t on this request. Refresh the page.' using errcode = '22023';
    end if;
    if coalesce(nullif(it.value ->> 'quantity', ''), '0') !~ '^\d{1,6}$' then
      raise exception 'Item % (%): enter how many, as a whole number.', l.line_no, l.description using errcode = '22023';
    end if;
    v_qty := coalesce(nullif(it.value ->> 'quantity', ''), '0')::integer;
    continue when v_qty = 0;
    v_left := private.requisition_item_accepted(l.id) - l.issued_qty;
    if v_qty > v_left then
      raise exception 'Item % (%): only % received and not yet issued.', l.line_no, l.description, v_left using errcode = '22023';
    end if;
    if l.spare_id is null then
      raise exception 'Item % (%): it isn''t in the store yet.', l.line_no, l.description using errcode = '22023';
    end if;
    if v_issue is null then
      insert into public.requisition_issues (organization_id, requisition_id, note) values (p_org, p_req, v_note)
      returning id, code into v_issue, v_code;
    end if;
    begin
      insert into public.stock_movements (organization_id, spare_id, change, reason, note)
      values (p_org, l.spare_id, -v_qty, 'issued',
              left(v_code || ' · ' || r.code || ' · ' || coalesce(private.person_name(r.requester_id), 'requester'), 200));
    exception when invalid_parameter_value then
      raise exception 'Item % (%): %', l.line_no, l.description, sqlerrm using errcode = '22023';
    end;
    insert into public.requisition_issue_items (organization_id, issue_id, requisition_item_id, spare_id, quantity)
    values (p_org, v_issue, l.id, l.spare_id, v_qty);
    update public.requisition_items set issued_qty = issued_qty + v_qty where id = l.id;
    v_given := v_given || case when v_given = '' then '' else ', ' end || v_qty || ' × ' || l.description;
  end loop;
  if v_issue is null then
    raise exception 'Enter how many you are giving on at least one line.' using errcode = '22023';
  end if;

  perform private.notify(p_org, r.requester_id, 'material_issued', 'Ready to collect: ' || r.code,
    left(v_given, 300), 'requisitions', r.id, r.code);
  perform private.complete_if_issued(r.id);
  return (select status from public.requisitions where id = p_req);
end;
$$;

-- ── Invoices and payments leave AssetNXG (owner, 24-11-2026) ──────────────
do $$
declare
  f regprocedure;
begin
  for f in
    select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where (n.nspname = 'public' and p.proname in ('save_invoice', 'record_invoice_shortcoming', 'accept_invoice_mismatch',
                                                   'forward_invoice', 'record_payment', 'cancel_invoice'))
       or (n.nspname = 'private' and p.proname in ('invoice_mismatches', 'invoice_before_insert'))
  loop
    execute 'drop function ' || f::text || ' cascade';
  end loop;
end;
$$;
drop table public.payments;
drop table public.invoice_items;
drop table public.invoices;

-- ── RLS and grants ─────────────────────────────────────────────────────────
drop policy "people involved read approvals" on public.approvals;
create policy "people involved read approvals" on public.approvals for select to authenticated
  using (
    (entity_table = 'requisitions' and exists (
       select 1 from public.requisitions r where r.id = entity_id
         and private.can_see_requisition(r.organization_id, r.department_id, r.requester_id, r.id)))
    or (entity_table = 'purchase_orders' and exists (
       select 1 from public.purchase_orders p join public.requisitions r on r.id = p.requisition_id
       where p.id = entity_id and private.can_see_requisition(r.organization_id, r.department_id, r.requester_id, r.id))));

alter table public.requisition_issues enable row level security;
alter table public.requisition_issue_items enable row level security;
create policy "people involved read issues" on public.requisition_issues for select to authenticated
  using (exists (select 1 from public.requisitions r where r.id = requisition_id
                 and private.can_see_requisition(r.organization_id, r.department_id, r.requester_id, r.id)));
create policy "people involved read issue lines" on public.requisition_issue_items for select to authenticated
  using (exists (select 1 from public.requisition_issues i join public.requisitions r on r.id = i.requisition_id
                 where i.id = issue_id and private.can_see_requisition(r.organization_id, r.department_id, r.requester_id, r.id)));
revoke all on public.requisition_issues, public.requisition_issue_items from anon;
revoke insert, update, delete, truncate, trigger, references on public.requisition_issues, public.requisition_issue_items from authenticated;

revoke execute on function
  private.requisition_item_whole(),
  private.approval_subject(text, uuid),
  private.notify_roles(uuid, public.app_role[], uuid, public.notification_type, text, text, text, uuid, text),
  private.start_selection(uuid, uuid),
  private.requisition_item_accepted(uuid),
  private.complete_if_issued(uuid),
  private.requisition_issue_before_insert()
from public, anon, authenticated;
revoke execute on function
  public.send_quotations_to_hod(uuid, uuid),
  public.submit_purchase_order(uuid, uuid),
  public.issue_to_requester(uuid, uuid, jsonb, text)
from public, anon;
grant execute on function
  public.send_quotations_to_hod(uuid, uuid),
  public.submit_purchase_order(uuid, uuid),
  public.issue_to_requester(uuid, uuid, jsonb, text)
to authenticated;
