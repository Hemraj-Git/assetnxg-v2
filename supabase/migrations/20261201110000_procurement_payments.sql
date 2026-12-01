-- Procurement payments (owner, 01-12-2026), part 2: payment requests, their
-- approval, and the payments Accounts makes. Run after 20261201100000.
--
-- The Procurement Manager asks for a payment once its part is due; the Dean
-- and then the Director approve it ("Who approves what" → Payments, can be
-- changed); Accounts pays and records it, in one or more payments. Nothing
-- is deleted: a mistake is corrected by a reversal. The PO closes once the
-- requisition is completed and every part is paid.
--
-- Changes to what is live:
--   * new tables payment_requests, po_payments, payment_events,
--     vendor_bank_details;
--   * check constraints replaced to allow the stage "payment" and the record
--     "payment_requests": approvals (stage, entity_table), approval_steps
--     (stage), procurement_files (entity_table, kind);
--   * two approval steps (Dean, Director) added for every client that uses
--     procurement and has no payment step;
--   * vendors.bank_details is emptied into vendor_bank_details (every staff
--     member could read it) and can no longer be written. Saving a vendor on
--     older branches fails after this;
--   * replaced: approval_requester, approval_subject, approval_can_decide,
--     approval_stage_done, start_approval_stage, decide_approval,
--     approval_event_trigger, seed_procurement, complete_if_issued,
--     mark_service_received, cancel_purchase_order, attach_procurement_file,
--     procurement_file_event_trigger, can_read_procurement_path;
--   * a daily job, payment-reminders.

-- ── Tables ─────────────────────────────────────────────────────────────────
create table public.payment_requests (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  code text not null default '',
  po_id uuid not null references public.purchase_orders (id),
  part_id uuid not null references public.po_payment_parts (id),
  amount numeric(14, 2) not null check (amount > 0),
  remarks text check (remarks is null or length(remarks) <= 1000),
  invoice_no text check (invoice_no is null or length(invoice_no) <= 80),
  invoice_date date,
  status text not null default 'pending_approval'
    check (status in ('pending_approval', 'sent_back', 'approved', 'part_paid', 'paid', 'rejected', 'cancelled')),
  round integer not null default 1,
  requested_by uuid default auth.uid() references public.profiles (id) on delete set null,
  requested_at timestamptz not null default now(),
  approved_at timestamptz,
  closed_at timestamptz,
  closed_reason text check (closed_reason is null or length(closed_reason) <= 1000),
  reminded_on date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, code)
);
create index payment_requests_po on public.payment_requests (po_id);
create index payment_requests_part on public.payment_requests (part_id);

create table public.po_payments (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  payment_request_id uuid not null references public.payment_requests (id),
  kind text not null default 'payment' check (kind in ('payment', 'reversal')),
  reverses_id uuid unique references public.po_payments (id),
  paid_on date not null,
  mode text check (mode is null or mode in ('cash', 'neft_rtgs', 'upi', 'online_banking', 'cheque')),
  reference text check (reference is null or length(reference) <= 120),
  gross numeric(14, 2) not null check (gross > 0),
  tds numeric(14, 2) not null default 0 check (tds >= 0),
  net numeric(14, 2) generated always as (gross - tds) stored,
  remarks text check (remarks is null or length(remarks) <= 1000),
  recorded_by uuid default auth.uid() references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  check (tds <= gross),
  check ((kind = 'reversal') = (reverses_id is not null)),
  check (kind = 'reversal' or mode is not null)
);
create index po_payments_request on public.po_payments (payment_request_id);

-- The payments' own history: requesters and HODs read the requisition's
-- history, and they don't see payments.
create table public.payment_events (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  payment_request_id uuid not null references public.payment_requests (id) on delete cascade,
  at timestamptz not null default clock_timestamp(),
  actor_id uuid references public.profiles (id) on delete set null,
  kind text not null check (kind in ('requested', 'resubmitted', 'approved', 'sent_back', 'rejected', 'cancelled', 'paid', 'reversed', 'file_added')),
  summary text not null check (length(summary) between 1 and 600),
  amount numeric(14, 2)
);
create index payment_events_request on public.payment_events (payment_request_id, at);

comment on table public.payment_requests is 'PAY-…: the Procurement Manager asks for a part of a PO to be paid. Owner, 01-12-2026.';
comment on table public.po_payments is 'What Accounts paid, with TDS; corrected only by a reversal row. Owner, 01-12-2026.';
comment on table public.payment_events is 'Every step of a payment request. Not shown to requesters or HODs. Owner, 01-12-2026.';

create function private.payment_request_before_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.code := private.make_number(
    new.organization_id, 'payment_request',
    coalesce(nullif(trim((select s.number_prefixes ->> 'payment_request' from public.procurement_settings s
                          where s.organization_id = new.organization_id)), ''), 'PAY'),
    true);
  return new;
end;
$$;
create trigger payment_requests_before_insert before insert on public.payment_requests
  for each row execute function private.payment_request_before_insert();
create trigger payment_requests_updated_at before update on public.payment_requests
  for each row execute function private.set_updated_at();
create trigger payment_requests_audit after insert or update or delete on public.payment_requests
  for each row execute function private.audit_row();
create trigger po_payments_audit after insert or update or delete on public.po_payments
  for each row execute function private.audit_row();

create function private.log_payment_event(p_request uuid, p_kind text, p_summary text, p_amount numeric)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.payment_events (organization_id, payment_request_id, actor_id, kind, summary, amount)
  select pr.organization_id, pr.id, (select auth.uid()), p_kind, left(p_summary, 600), p_amount
  from public.payment_requests pr where pr.id = p_request;
$$;

-- ── Vendor bank details: only for those who see payments ───────────────────
create table public.vendor_bank_details (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  vendor_id uuid not null unique references public.vendors (id) on delete cascade,
  details text not null check (length(trim(details)) between 1 and 500),
  updated_at timestamptz not null default now()
);
create index vendor_bank_details_org on public.vendor_bank_details (organization_id);
create trigger vendor_bank_details_audit after insert or update or delete on public.vendor_bank_details
  for each row execute function private.audit_row();
insert into public.vendor_bank_details (organization_id, vendor_id, details)
select v.organization_id, v.id, trim(v.bank_details) from public.vendors v where nullif(trim(coalesce(v.bank_details, '')), '') is not null;
update public.vendors set bank_details = null where bank_details is not null;
revoke insert (bank_details), update (bank_details) on public.vendors from authenticated;
comment on column public.vendors.bank_details is 'Unused since 01-12-2026: kept in vendor_bank_details, which only the payment roles read.';
comment on table public.vendor_bank_details is 'A vendor''s bank details, read only by the payment roles and Admins. Owner, 01-12-2026.';

alter table public.vendor_bank_details enable row level security;
create policy "payment roles and Admins read vendor bank details" on public.vendor_bank_details for select to authenticated
  using (organization_id in (select private.my_payment_org_ids())
         or organization_id in (select private.my_org_ids_with_role(array['admin']::public.app_role[])));
revoke all on public.vendor_bank_details from anon, authenticated;
grant select on public.vendor_bank_details to authenticated;

-- Admins keep the vendor list, so they set them.
create function public.set_vendor_bank_details(p_org uuid, p_vendor uuid, p_details text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_details text := nullif(trim(coalesce(p_details, '')), '');
begin
  if not private.has_role(p_org, 'admin') then
    raise exception 'Only an Admin changes a vendor''s bank details.' using errcode = '42501';
  end if;
  if not exists (select 1 from public.vendors v where v.id = p_vendor and v.organization_id = p_org) then
    raise exception 'That vendor no longer exists.' using errcode = '22023';
  end if;
  if length(coalesce(v_details, '')) > 500 then
    raise exception 'Keep the bank details under 500 characters.' using errcode = '22023';
  end if;
  if v_details is null then
    delete from public.vendor_bank_details where vendor_id = p_vendor;
  else
    insert into public.vendor_bank_details (organization_id, vendor_id, details) values (p_org, p_vendor, v_details)
    on conflict (vendor_id) do update set details = excluded.details, updated_at = now()
    where public.vendor_bank_details.details is distinct from excluded.details;
  end if;
end;
$$;

-- ── What a part has, and when it falls due ─────────────────────────────────
-- Paid on a request: payments less reversals, before TDS is taken off.
create function private.payment_request_paid(p_request uuid)
returns numeric
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(sum(case when x.kind = 'payment' then x.gross else -x.gross end), 0)
  from public.po_payments x where x.payment_request_id = p_request;
$$;

create function private.payment_part_requested(p_part uuid)
returns numeric
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(sum(pr.amount), 0) from public.payment_requests pr
  where pr.part_id = p_part and pr.status not in ('rejected', 'cancelled');
$$;

create function private.payment_part_paid(p_part uuid)
returns numeric
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(sum(private.payment_request_paid(pr.id)), 0) from public.payment_requests pr where pr.part_id = p_part;
$$;

-- The day a part could first be asked for (the PO went out, it was
-- dispatched, delivered, all received or the work accepted, or its date), or
-- null while that hasn't happened. "N days after" is when it is to be paid by.
create function private.payment_part_event_on(p_part uuid)
returns date
language sql
stable
security definer
set search_path = ''
as $$
  select case t.due
    when 'advance' then (p.issued_at at time zone private.org_time_zone(p.organization_id))::date
    when 'on_dispatch' then (
      select (min(u.at) at time zone private.org_time_zone(p.organization_id))::date from public.po_vendor_updates u
      where u.po_id = p.id and u.kind in ('dispatched', 'partly_dispatched'))
    when 'on_delivery' then (
      select (min(g.signed_off_at) at time zone private.org_time_zone(p.organization_id))::date from public.goods_receipts g
      where g.po_id = p.id and g.status = 'signed')
    when 'after_receipt' then
      case when r.kind = 'service' then (
        select (c.answered_at at time zone private.org_time_zone(p.organization_id))::date from public.service_checks c
        where c.po_id = p.id and c.status = 'done'
          and not exists (select 1 from public.service_checks c2 where c2.po_id = p.id and c2.asked_at > c.asked_at)
        limit 1)
      when p.status in ('received', 'closed') then (
        select (max(g.signed_off_at) at time zone private.org_time_zone(p.organization_id))::date from public.goods_receipts g
        where g.po_id = p.id and g.status = 'signed')
      end
    when 'on_date' then case when t.due_date <= private.org_today(p.organization_id) then t.due_date end
  end
  from public.po_payment_parts t
  join public.purchase_orders p on p.id = t.po_id
  join public.requisitions r on r.id = p.requisition_id
  where t.id = p_part and p.issued_at is not null and p.status not in ('draft', 'pending_approval', 'approved', 'cancelled');
$$;

-- The schedule as the desk shows it, with what each part has.
create function public.po_payment_schedule(p_org uuid, p_po uuid)
returns table (part_id uuid, event_on date, pay_by date, requested numeric, paid numeric)
language sql
stable
security definer
set search_path = ''
as $$
  select t.id, e.on_day, coalesce(e.on_day + t.days_after, t.due_date),
         private.payment_part_requested(t.id), private.payment_part_paid(t.id)
  from public.po_payment_parts t
  cross join lateral (select private.payment_part_event_on(t.id) as on_day) e
  where t.po_id = p_po and t.organization_id = p_org and p_org in (select private.my_payment_org_ids())
  order by t.position;
$$;

-- ── Approvals: the stage "payment" ─────────────────────────────────────────
alter table public.approvals drop constraint approvals_entity_table_check;
alter table public.approvals add constraint approvals_entity_table_check
  check (entity_table in ('requisitions', 'purchase_orders', 'payment_requests'));
alter table public.approvals drop constraint approvals_stage_check;
alter table public.approvals add constraint approvals_stage_check
  check (stage in ('need', 'selection', 'spend', 'po', 'payment'));
alter table public.approval_steps drop constraint approval_steps_stage_check;
alter table public.approval_steps add constraint approval_steps_stage_check
  check (stage in ('need', 'spend', 'po', 'payment'));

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
    when 'payment_requests' then (select r.requester_id from public.payment_requests pr
                                  join public.purchase_orders p on p.id = pr.po_id
                                  join public.requisitions r on r.id = p.requisition_id where pr.id = p_id)
  end;
$$;

-- For a payment, "raised by" is the person who asked for it.
create or replace function private.approval_subject(p_table text, p_id uuid)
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
  where p_table = 'purchase_orders' and p.id = p_id
  union all
  select pr.code, p.code || ' · ' || coalesce(v.name, 'the vendor') || ' · ' || r.title, pr.requested_by, r.id
  from public.payment_requests pr
  join public.purchase_orders p on p.id = pr.po_id
  join public.requisitions r on r.id = p.requisition_id
  left join public.vendors v on v.id = p.vendor_id
  where p_table = 'payment_requests' and pr.id = p_id;
$$;

-- Anyone who has asked for this payment (in any round) can't approve it.
create function private.asked_for_payment(p_request uuid, p_user uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.payment_requests pr where pr.id = p_request and pr.requested_by = p_user)
      or exists (select 1 from public.payment_events e where e.payment_request_id = p_request
                 and e.kind in ('requested', 'resubmitted') and e.actor_id = p_user);
$$;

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
    and not (a.entity_table = 'payment_requests' and private.asked_for_payment(a.entity_id, p_user))
    and not (
      a.stage <> 'selection'
      and coalesce((select s.one_approval_per_person from public.procurement_settings s where s.organization_id = a.organization_id), true)
      and exists (
        select 1 from public.approvals x
        where x.entity_table = a.entity_table and x.entity_id = a.entity_id and x.round = a.round
          and x.id <> a.id and x.status = 'approved' and x.decided_by = p_user and x.stage <> 'selection')
    );
$$;

create or replace function private.approval_stage_done(p_org uuid, p_table text, p_id uuid, p_stage text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  r public.requisitions;
  p public.purchase_orders;
  pr public.payment_requests;
begin
  if p_table = 'payment_requests' then
    update public.payment_requests set status = 'approved', approved_at = now() where id = p_id returning * into pr;
    select * into p from public.purchase_orders where id = pr.po_id;
    if not exists (select 1 from public.approvals a where a.entity_table = 'payment_requests' and a.entity_id = p_id and a.round = pr.round) then
      perform private.log_payment_event(p_id, 'approved', 'Approved (no approval step set)', pr.amount);
    end if;
    perform private.notify_roles(p_org, array['accounts']::public.app_role[], null, 'procurement_task',
      'To pay: ' || pr.code, p.code || ' · ' || coalesce((select v.name from public.vendors v where v.id = p.vendor_id), 'the vendor') ||
      ' · ' || trim(to_char(pr.amount, 'FM99999999999990.00')), 'payment_requests', pr.id, pr.code);
    perform private.notify_roles(p_org, array['procurement_manager']::public.app_role[], null, 'procurement_update',
      'Payment approved: ' || pr.code, p.code || ' · with Accounts to pay', 'payment_requests', pr.id, pr.code);
    return;
  end if;
  if p_table = 'purchase_orders' then
    update public.purchase_orders set status = 'approved' where id = p_id returning * into p;
    select * into r from public.requisitions where id = p.requisition_id;
    perform private.notify_roles(p_org, array['procurement_manager', 'procurement_executive']::public.app_role[], null,
      'procurement_task', 'Approved by Accounts: ' || p.code, r.title || ' · send it to the vendor',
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
        'procurement_task', 'Urgent, select the vendor: ' || r.code, r.title, 'requisitions', r.id, r.code);
    else
      perform private.notify_roles(p_org, array['procurement_executive']::public.app_role[], r.requester_id,
        'procurement_task', 'To buy: ' || r.code, r.title || ' · collect quotations, then send them to the HOD',
        'requisitions', r.id, r.code);
    end if;
  elsif p_stage = 'spend' then
    update public.requisitions set status = 'approved' where id = p_id returning * into r;
    perform private.notify(p_org, r.requester_id, 'requisition_approved', 'Approved: ' || r.code,
      r.title || ' · the purchase order comes next', 'requisitions', r.id, r.code);
    perform private.notify_roles(p_org, array['procurement_manager']::public.app_role[], r.requester_id,
      'procurement_task', 'Generate the purchase order: ' || r.code, r.title, 'requisitions', r.id, r.code);
  end if;
end;
$$;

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
  if p_table = 'payment_requests' then
    select r2.* into r from public.payment_requests pr join public.purchase_orders p on p.id = pr.po_id
    join public.requisitions r2 on r2.id = p.requisition_id where pr.id = p_id;
    select pr.round into v_round from public.payment_requests pr where pr.id = p_id;
  elsif p_table = 'purchase_orders' then
    select r2.* into r from public.purchase_orders p join public.requisitions r2 on r2.id = p.requisition_id where p.id = p_id;
    select p.round into v_round from public.purchase_orders p where p.id = p_id;
  else
    select * into r from public.requisitions where id = p_id;
    v_round := r.round;
  end if;
  for s in
    select * from public.approval_steps st
    where st.organization_id = p_org and st.active and st.stage = p_stage
      and (p_stage in ('po', 'payment') or st.route = case when r.urgent then 'urgent' else 'standard' end)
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
  pr public.payment_requests;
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
  if a.entity_table = 'payment_requests' then
    select x.* into p from public.purchase_orders x join public.payment_requests y on y.po_id = x.id where y.id = a.entity_id for update of x;
    select * into pr from public.payment_requests where id = a.entity_id for update;
    select * into r from public.requisitions where id = p.requisition_id;
  elsif a.entity_table = 'purchase_orders' then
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
  if a.entity_table = 'payment_requests' and private.asked_for_payment(a.entity_id, v_me) then
    raise exception 'You asked for this payment, so someone else has to approve it.' using errcode = '42501';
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

  if a.entity_table = 'payment_requests' then
    if p_decision = 'reject' then
      update public.payment_requests set status = 'rejected', closed_at = now(), closed_reason = v_remarks where id = pr.id;
      perform private.notify_roles(p_org, array['procurement_manager']::public.app_role[], null,
        'approval_rejected', 'Payment rejected: ' || pr.code, private.person_name(v_me) || ': ' || v_remarks,
        'payment_requests', pr.id, pr.code);
    else
      update public.payment_requests set status = 'sent_back' where id = pr.id;
      perform private.notify_roles(p_org, array['procurement_manager']::public.app_role[], null,
        'approval_returned', 'Payment sent back: ' || pr.code, private.person_name(v_me) || ': ' || v_remarks,
        'payment_requests', pr.id, pr.code);
    end if;
  elsif a.entity_table = 'purchase_orders' then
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

-- A decision on a payment goes to the payments' own history.
create or replace function private.approval_event_trigger()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_req uuid;
  v_po text;
  v_what text;
begin
  if old.status <> 'pending' or new.status not in ('approved', 'sent_back', 'rejected') then
    return new;
  end if;
  if new.stage = 'selection' and new.status = 'approved' then
    return new;
  end if;
  if new.entity_table = 'payment_requests' then
    perform private.log_payment_event(new.entity_id, new.status,
      coalesce(private.person_name(new.decided_by), new.label) || ' (' || new.label || ') ' ||
      case new.status when 'approved' then 'approved it' when 'sent_back' then 'sent it back' else 'rejected it' end ||
      coalesce(': “' || nullif(trim(new.remarks), '') || '”', ''), new.amount);
    return new;
  end if;
  if new.entity_table = 'requisitions' then
    v_req := new.entity_id;
  else
    select p.requisition_id, p.code into v_req, v_po from public.purchase_orders p where p.id = new.entity_id;
  end if;
  if v_req is null then return new; end if;
  v_what := case new.stage when 'need' then 'the need' when 'spend' then 'the purchase' when 'po' then 'purchase order ' || coalesce(v_po, '') else 'it' end;
  perform private.log_requisition_event(new.organization_id, v_req, 'approval_' || new.status,
    coalesce(private.person_name(new.decided_by), new.label) || ' (' || new.label || ') ' ||
    case new.status
      when 'approved' then 'approved ' || v_what
      when 'sent_back' then case when new.stage = 'selection' then 'asked for more quotations' else 'sent ' || v_what || ' back' end
      else 'rejected ' || v_what end ||
    coalesce(': “' || nullif(trim(new.remarks), '') || '”', ''),
    'approvals', new.id, case when new.stage in ('spend', 'po') then new.amount end);
  return new;
end;
$$;

-- New clients get the payment steps; existing ones get them now.
create function private.seed_payment_steps(p_org uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if exists (select 1 from public.approval_steps s where s.organization_id = p_org and s.stage = 'payment') then return; end if;
  insert into public.approval_steps (organization_id, route, stage, position, label, approver_kind, roles, amount_from) values
    (p_org, 'standard', 'payment', 1, 'Dean', 'role', '{dean}', null),
    (p_org, 'standard', 'payment', 2, 'Director', 'role', '{director}', null);
end;
$$;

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
    perform private.seed_payment_steps(p_org);
  end if;
end;
$$;
select private.seed_payment_steps(s.organization_id) from public.procurement_settings s;

-- ── Closing a purchase order ───────────────────────────────────────────────
-- It closes once the requisition is completed and every part is paid. A PO
-- without a schedule (made before this) closes on completion, as before.
create function private.close_po_if_settled(p_po uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.purchase_orders p set status = 'closed'
  where p.id = p_po and p.status = 'received'
    and exists (select 1 from public.requisitions r where r.id = p.requisition_id and r.status = 'completed')
    and not exists (select 1 from public.po_payment_parts t where t.po_id = p.id and private.payment_part_paid(t.id) < t.amount);
end;
$$;

create or replace function private.complete_if_issued(p_req uuid)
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
  if exists (select 1 from public.goods_receipt_items gi join public.goods_receipts g on g.id = gi.receipt_id
             where g.po_id = p.id and g.status = 'signed' and gi.accepted_qty > 0 and gi.stocked_at is null) then
    return;
  end if;
  if exists (select 1 from public.requisition_items i where i.requisition_id = p_req
             and i.issued_qty < private.requisition_item_stocked(i.id)) then
    return;
  end if;
  update public.requisitions set status = 'completed', closed_at = now() where id = p_req and status = 'ordered';
  perform private.close_po_if_settled(p.id);
end;
$$;

create or replace function public.mark_service_received(p_org uuid, p_po uuid)
returns public.requisition_status
language plpgsql
security definer
set search_path = ''
as $$
declare
  p public.purchase_orders;
  r public.requisitions;
begin
  if not private.handles_receipts(p_org) then
    raise exception 'Only the Procurement Executive (or Manager) marks a service received.' using errcode = '42501';
  end if;
  select * into p from public.purchase_orders where id = p_po and organization_id = p_org for update;
  if not found or p.status not in ('issued', 'acknowledged', 'part_received') then
    raise exception 'It can''t be marked received now.' using errcode = '22023';
  end if;
  select * into r from public.requisitions where id = p.requisition_id for update;
  if r.kind <> 'service' then
    raise exception 'Goods are received with a delivery, not here.' using errcode = '22023';
  end if;
  if coalesce((select c.status from public.service_checks c where c.po_id = p_po order by c.asked_at desc limit 1), '') <> 'done' then
    raise exception 'The requester confirms the work is done first.' using errcode = '22023';
  end if;
  update public.po_items set received_quantity = quantity where po_id = p_po;
  update public.purchase_orders set status = 'received' where id = p_po;
  update public.requisitions set status = 'completed', closed_at = now() where id = r.id and status = 'ordered';
  perform private.close_po_if_settled(p_po);
  perform private.log_requisition_event(p_org, r.id, 'service_received',
    'Marked received: the service on ' || p.code || ' is complete', 'purchase_orders', p.id, p.total);
  perform private.notify(p_org, r.requester_id, 'procurement_update', 'Completed: ' || r.code,
    r.title || ' · the service is complete', 'requisitions', r.id, r.code);
  return (select status from public.requisitions where id = r.id);
end;
$$;

create or replace function public.cancel_purchase_order(p_org uuid, p_po uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  p public.purchase_orders;
  x public.payment_requests;
  v_reason text := nullif(trim(coalesce(p_reason, '')), '');
begin
  if not (private.has_role(p_org, 'procurement_manager') and private.org_has_module(p_org, 'procurement')) then
    raise exception 'Only the Procurement Manager cancels purchase orders.' using errcode = '42501';
  end if;
  select * into p from public.purchase_orders where id = p_po and organization_id = p_org for update;
  if not found or p.status not in ('draft', 'pending_approval', 'approved', 'issued', 'acknowledged') then
    raise exception 'It can''t be cancelled now.' using errcode = '22023';
  end if;
  if exists (select 1 from public.goods_receipts g where g.po_id = p_po and g.status = 'signed') then
    raise exception 'Goods have been received against it, so it can''t be cancelled.' using errcode = '22023';
  end if;
  if exists (select 1 from public.payment_requests pr where pr.po_id = p_po and private.payment_request_paid(pr.id) > 0) then
    raise exception 'Money has been paid on it, so it can''t be cancelled. Accounts can reverse a payment recorded by mistake.' using errcode = '22023';
  end if;
  if v_reason is null then
    raise exception 'Say why it is cancelled.' using errcode = '22023';
  end if;
  update public.goods_receipts set status = 'cancelled', cancelled_reason = 'The purchase order was cancelled'
  where po_id = p_po and status = 'draft';
  for x in select * from public.payment_requests pr
           where pr.po_id = p_po and pr.status in ('pending_approval', 'sent_back', 'approved', 'part_paid') for update loop
    update public.payment_requests set status = 'cancelled', closed_at = now(), closed_reason = 'The purchase order was cancelled' where id = x.id;
    update public.approvals set status = 'cancelled'
    where entity_table = 'payment_requests' and entity_id = x.id and status in ('waiting', 'pending');
    perform private.log_payment_event(x.id, 'cancelled', 'Cancelled with purchase order ' || p.code, x.amount);
  end loop;
  update public.approvals set status = 'cancelled'
  where entity_table = 'purchase_orders' and entity_id = p_po and status in ('waiting', 'pending');
  update public.purchase_orders set status = 'cancelled', cancelled_at = now(), cancelled_reason = v_reason where id = p_po;
  update public.requisitions set status = 'approved' where id = p.requisition_id and status = 'ordered';
end;
$$;

-- ── Asking for a payment ───────────────────────────────────────────────────
create function private.check_payment_amount(p_part public.po_payment_parts, p_amount numeric, p_besides uuid)
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_left numeric;
begin
  v_left := p_part.amount - private.payment_part_requested(p_part.id)
    + coalesce((select pr.amount from public.payment_requests pr where pr.id = p_besides and pr.status not in ('rejected', 'cancelled')), 0);
  if p_amount is null or p_amount <= 0 or p_amount <> round(p_amount, 2) then
    raise exception 'Enter the amount, up to 2 decimals.' using errcode = '22023';
  end if;
  if p_amount > v_left then
    raise exception 'Only % is left to ask for on “%”.', trim(to_char(greatest(v_left, 0), 'FM99999999999990.00')), p_part.label using errcode = '22023';
  end if;
end;
$$;

create function public.request_payment(
  p_org uuid, p_po uuid, p_part uuid, p_amount numeric, p_remarks text, p_invoice_no text, p_invoice_date date)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  p public.purchase_orders;
  t public.po_payment_parts;
  v_id uuid;
  v_code text;
begin
  if not (private.has_role(p_org, 'procurement_manager') and private.org_has_module(p_org, 'procurement')) then
    raise exception 'Only the Procurement Manager asks for a payment.' using errcode = '42501';
  end if;
  -- The PO row is locked while checking, so two requests can't both fit.
  select * into p from public.purchase_orders where id = p_po and organization_id = p_org for update;
  if not found or p.status not in ('issued', 'acknowledged', 'part_received', 'received') then
    raise exception 'A payment is asked for once the order has gone to the vendor, until it is closed.' using errcode = '22023';
  end if;
  select * into t from public.po_payment_parts where id = p_part and po_id = p_po;
  if not found then
    raise exception 'That part isn''t on this purchase order''s schedule. Refresh the page.' using errcode = '22023';
  end if;
  if private.payment_part_event_on(t.id) is null then
    raise exception '“%” isn''t due yet: %.', t.label, case t.due
      when 'on_dispatch' then 'the vendor hasn''t dispatched it'
      when 'on_delivery' then 'no delivery has been marked received'
      when 'after_receipt' then 'not everything has been received, or the work isn''t accepted'
      when 'on_date' then 'it is due on ' || to_char(t.due_date, 'DD-MM-YYYY')
      else 'the order hasn''t gone to the vendor' end using errcode = '22023';
  end if;
  perform private.check_payment_amount(t, p_amount, null);
  insert into public.payment_requests (organization_id, po_id, part_id, amount, remarks, invoice_no, invoice_date)
  values (p_org, p_po, p_part, p_amount, nullif(left(trim(coalesce(p_remarks, '')), 1000), ''),
          nullif(left(trim(coalesce(p_invoice_no, '')), 80), ''), p_invoice_date)
  returning id, code into v_id, v_code;
  perform private.log_payment_event(v_id, 'requested',
    'Asked for “' || t.label || '” of ' || p.code || coalesce(': “' || nullif(trim(p_remarks), '') || '”', ''), p_amount);
  perform private.start_approval_stage(p_org, 'payment_requests', v_id, 'payment', p_amount);
  return v_id;
end;
$$;

-- Sent back: the Procurement Manager changes it and sends it again.
create function public.resubmit_payment(
  p_org uuid, p_request uuid, p_amount numeric, p_remarks text, p_invoice_no text, p_invoice_date date)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  p public.purchase_orders;
  pr public.payment_requests;
  t public.po_payment_parts;
begin
  if not (private.has_role(p_org, 'procurement_manager') and private.org_has_module(p_org, 'procurement')) then
    raise exception 'Only the Procurement Manager sends a payment for approval.' using errcode = '42501';
  end if;
  select x.* into p from public.purchase_orders x join public.payment_requests y on y.po_id = x.id
  where y.id = p_request and y.organization_id = p_org for update of x;
  select * into pr from public.payment_requests where id = p_request and organization_id = p_org for update;
  if not found or pr.status <> 'sent_back' then
    raise exception 'Only a payment that was sent back can be changed.' using errcode = '22023';
  end if;
  if p.status not in ('issued', 'acknowledged', 'part_received', 'received') then
    raise exception 'The purchase order is closed or cancelled.' using errcode = '22023';
  end if;
  select * into t from public.po_payment_parts where id = pr.part_id;
  perform private.check_payment_amount(t, p_amount, pr.id);
  update public.payment_requests
  set amount = p_amount, remarks = nullif(left(trim(coalesce(p_remarks, '')), 1000), ''),
      invoice_no = nullif(left(trim(coalesce(p_invoice_no, '')), 80), ''), invoice_date = p_invoice_date,
      status = 'pending_approval', round = round + 1, requested_by = (select auth.uid()), requested_at = now()
  where id = p_request;
  perform private.log_payment_event(p_request, 'resubmitted',
    'Changed and sent again' || coalesce(': “' || nullif(trim(p_remarks), '') || '”', ''), p_amount);
  perform private.start_approval_stage(p_org, 'payment_requests', p_request, 'payment', p_amount);
end;
$$;

create function public.cancel_payment_request(p_org uuid, p_request uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  pr public.payment_requests;
  v_reason text := nullif(left(trim(coalesce(p_reason, '')), 300), '');
begin
  if not (private.has_role(p_org, 'procurement_manager') and private.org_has_module(p_org, 'procurement')) then
    raise exception 'Only the Procurement Manager cancels a payment request.' using errcode = '42501';
  end if;
  perform 1 from public.purchase_orders x join public.payment_requests y on y.po_id = x.id
  where y.id = p_request and y.organization_id = p_org for update of x;
  select * into pr from public.payment_requests where id = p_request and organization_id = p_org for update;
  if not found or pr.status not in ('pending_approval', 'sent_back', 'approved') or private.payment_request_paid(p_request) > 0 then
    raise exception 'It can''t be cancelled now.' using errcode = '22023';
  end if;
  if v_reason is null then
    raise exception 'Say why it is cancelled.' using errcode = '22023';
  end if;
  update public.approvals set status = 'cancelled'
  where entity_table = 'payment_requests' and entity_id = p_request and status in ('waiting', 'pending');
  update public.payment_requests set status = 'cancelled', closed_at = now(), closed_reason = v_reason where id = p_request;
  perform private.log_payment_event(p_request, 'cancelled', 'Cancelled: “' || v_reason || '”', pr.amount);
  if pr.status = 'approved' then
    perform private.notify_roles(p_org, array['accounts']::public.app_role[], null, 'procurement_update',
      'No longer to pay: ' || pr.code, v_reason, 'payment_requests', pr.id, pr.code);
  end if;
end;
$$;

-- ── Paying ─────────────────────────────────────────────────────────────────
-- Accounts, and not someone who asked for or approved this payment.
create function private.check_payer(p_org uuid, p_request uuid)
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_me uuid := (select auth.uid());
begin
  if not (private.has_role(p_org, 'accounts') and private.org_has_module(p_org, 'procurement')) then
    raise exception 'Only Accounts records payments.' using errcode = '42501';
  end if;
  if private.asked_for_payment(p_request, v_me) then
    raise exception 'You asked for this payment, so someone else in Accounts records it.' using errcode = '42501';
  end if;
  if exists (select 1 from public.approvals a where a.entity_table = 'payment_requests' and a.entity_id = p_request
             and a.status = 'approved' and a.decided_by = v_me) then
    raise exception 'You approved this payment, so someone else in Accounts records it.' using errcode = '42501';
  end if;
end;
$$;

create function private.refresh_payment_status(p_request uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_paid numeric := private.payment_request_paid(p_request);
begin
  update public.payment_requests
  set status = case when v_paid >= amount then 'paid' when v_paid > 0 then 'part_paid' else 'approved' end,
      closed_at = case when v_paid >= amount then now() end
  where id = p_request;
end;
$$;

create function public.record_payment(
  p_org uuid, p_request uuid, p_paid_on date, p_mode text, p_reference text, p_gross numeric, p_tds numeric, p_remarks text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  p public.purchase_orders;
  pr public.payment_requests;
  v_left numeric;
  v_ref text := nullif(left(trim(coalesce(p_reference, '')), 120), '');
begin
  perform private.check_payer(p_org, p_request);
  select x.* into p from public.purchase_orders x join public.payment_requests y on y.po_id = x.id
  where y.id = p_request and y.organization_id = p_org for update of x;
  select * into pr from public.payment_requests where id = p_request and organization_id = p_org for update;
  if not found or pr.status not in ('approved', 'part_paid') then
    raise exception 'Only an approved payment is paid.' using errcode = '22023';
  end if;
  if p_mode is null or p_mode not in ('cash', 'neft_rtgs', 'upi', 'online_banking', 'cheque') then
    raise exception 'Choose how it was paid.' using errcode = '22023';
  end if;
  if p_mode <> 'cash' and v_ref is null then
    raise exception 'Enter the reference, e.g. the UTR or cheque number.' using errcode = '22023';
  end if;
  if p_paid_on is null or p_paid_on > private.org_today(p_org) then
    raise exception 'Enter the day it was paid, not a future day.' using errcode = '22023';
  end if;
  if p_gross is null or p_gross <= 0 or p_gross <> round(p_gross, 2) then
    raise exception 'Enter the amount, up to 2 decimals.' using errcode = '22023';
  end if;
  if coalesce(p_tds, 0) < 0 or coalesce(p_tds, 0) > p_gross or coalesce(p_tds, 0) <> round(coalesce(p_tds, 0), 2) then
    raise exception 'The TDS is part of the amount, up to 2 decimals.' using errcode = '22023';
  end if;
  v_left := pr.amount - private.payment_request_paid(p_request);
  if p_gross > v_left then
    raise exception 'Only % is left to pay on %.', trim(to_char(v_left, 'FM99999999999990.00')), pr.code using errcode = '22023';
  end if;
  insert into public.po_payments (organization_id, payment_request_id, paid_on, mode, reference, gross, tds, remarks)
  values (p_org, p_request, p_paid_on, p_mode, v_ref, p_gross, coalesce(p_tds, 0), nullif(left(trim(coalesce(p_remarks, '')), 1000), ''));
  perform private.refresh_payment_status(p_request);
  select * into pr from public.payment_requests where id = p_request;
  perform private.log_payment_event(p_request, 'paid',
    case when pr.status = 'paid' then 'Paid' else 'Part paid' end || ' on ' || to_char(p_paid_on, 'DD-MM-YYYY') ||
    coalesce(' · ref ' || v_ref, '') || case when coalesce(p_tds, 0) > 0 then ' · TDS ' || trim(to_char(p_tds, 'FM99999999999990.00')) else '' end,
    p_gross);
  perform private.notify_roles(p_org, array['procurement_manager', 'procurement_executive']::public.app_role[], null, 'procurement_update',
    case when pr.status = 'paid' then 'Paid: ' else 'Part paid: ' end || pr.code,
    p.code || ' · ' || trim(to_char(p_gross, 'FM99999999999990.00')) || coalesce(' · ref ' || v_ref, ''), 'payment_requests', pr.id, pr.code);
  perform private.close_po_if_settled(p.id);
  return pr.status;
end;
$$;

create function public.reverse_payment(p_org uuid, p_payment uuid, p_reason text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  x public.po_payments;
  p public.purchase_orders;
  pr public.payment_requests;
  v_reason text := nullif(left(trim(coalesce(p_reason, '')), 500), '');
begin
  select * into x from public.po_payments where id = p_payment and organization_id = p_org;
  if not found then
    raise exception 'That payment no longer exists.' using errcode = '22023';
  end if;
  perform private.check_payer(p_org, x.payment_request_id);
  select y.* into p from public.purchase_orders y join public.payment_requests z on z.po_id = y.id
  where z.id = x.payment_request_id for update of y;
  select * into pr from public.payment_requests where id = x.payment_request_id for update;
  if x.kind <> 'payment' or exists (select 1 from public.po_payments r where r.reverses_id = p_payment) then
    raise exception 'It has already been reversed.' using errcode = '22023';
  end if;
  if p.status = 'cancelled' then
    raise exception 'The purchase order is cancelled.' using errcode = '22023';
  end if;
  if v_reason is null then
    raise exception 'Say why it is reversed.' using errcode = '22023';
  end if;
  insert into public.po_payments (organization_id, payment_request_id, kind, reverses_id, paid_on, gross, tds, remarks)
  values (p_org, pr.id, 'reversal', p_payment, private.org_today(p_org), x.gross, x.tds, v_reason);
  perform private.refresh_payment_status(pr.id);
  -- A closed PO has something to pay again.
  update public.purchase_orders set status = 'received' where id = p.id and status = 'closed';
  perform private.log_payment_event(pr.id, 'reversed',
    'Reversed the payment of ' || to_char(x.paid_on, 'DD-MM-YYYY') || coalesce(' (ref ' || x.reference || ')', '') || ': “' || v_reason || '”', x.gross);
  perform private.notify_roles(p_org, array['procurement_manager']::public.app_role[], null, 'procurement_update',
    'Payment reversed: ' || pr.code, p.code || ' · ' || v_reason, 'payment_requests', pr.id, pr.code);
  return (select status from public.payment_requests where id = pr.id);
end;
$$;

-- ── Files: the vendor's invoice or proforma, and the proof of payment ──────
alter table public.procurement_files drop constraint procurement_files_entity_table_check;
alter table public.procurement_files add constraint procurement_files_entity_table_check
  check (entity_table in ('quotations', 'purchase_orders', 'goods_receipts', 'payment_requests'));
alter table public.procurement_files drop constraint procurement_files_kind_check;
alter table public.procurement_files add constraint procurement_files_kind_check
  check (kind in ('quotation', 'acknowledgement', 'delivery_note', 'manual', 'warranty', 'invoice', 'photo', 'other', 'proforma', 'payment_proof'));

-- The payment roles and Admins; and whoever decides or decided it, when
-- "Who approves what" names another role.
create function private.can_see_payment(p_org uuid, p_request uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p_org in (select private.my_payment_org_ids())
    or (p_org in (select private.my_staff_org_ids()) and private.org_has_module(p_org, 'procurement') and exists (
      select 1 from public.approvals a
      where a.entity_table = 'payment_requests' and a.entity_id = p_request and a.organization_id = p_org
        and (a.decided_by = (select auth.uid()) or (a.status = 'pending' and private.approval_can_decide(a, (select auth.uid()))))));
$$;

create or replace function public.attach_procurement_file(
  p_org uuid, p_table text, p_id uuid, p_kind text, p_path text, p_name text, p_size integer, p_type text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
  v_found boolean;
  v_requester_photo boolean := p_table = 'purchase_orders' and p_kind = 'photo' and private.can_add_service_photo(p_path)
                               and split_part(p_path, '/', 3) = p_id::text;
begin
  if not (p_org in (select private.my_procurement_desk_org_ids())) and not v_requester_photo then
    raise exception 'Only the procurement roles add files here.' using errcode = '42501';
  end if;
  if p_table not in ('quotations', 'purchase_orders', 'goods_receipts', 'payment_requests')
     or p_kind not in ('quotation', 'acknowledgement', 'delivery_note', 'manual', 'warranty', 'invoice', 'photo', 'other', 'proforma', 'payment_proof')
     or (p_kind in ('proforma', 'payment_proof') and p_table <> 'payment_requests') then
    raise exception 'That file can''t be added here.' using errcode = '22023';
  end if;
  if p_kind = 'photo' and (p_table not in ('goods_receipts', 'purchase_orders') or coalesce(p_type, '') not like 'image/%') then
    raise exception 'Photos are added to a receipt or a service, as images.' using errcode = '22023';
  end if;
  if p_table = 'payment_requests' and not (private.has_role(p_org, 'procurement_manager') or private.has_role(p_org, 'accounts')) then
    raise exception 'The Procurement Manager and Accounts add files to a payment.' using errcode = '42501';
  end if;
  v_found := (case p_table
      when 'quotations' then exists (select 1 from public.quotations x where x.id = p_id and x.organization_id = p_org)
      when 'purchase_orders' then exists (select 1 from public.purchase_orders x where x.id = p_id and x.organization_id = p_org)
      when 'payment_requests' then exists (select 1 from public.payment_requests x where x.id = p_id and x.organization_id = p_org)
      else exists (select 1 from public.goods_receipts x where x.id = p_id and x.organization_id = p_org) end);
  if not v_found then
    raise exception 'That record no longer exists.' using errcode = '22023';
  end if;
  if split_part(p_path, '/', 2) <> p_table or split_part(p_path, '/', 3) <> p_id::text or not private.procurement_file_ok(p_org, p_path) then
    raise exception 'Upload the file again.' using errcode = '22023';
  end if;
  insert into public.procurement_files (organization_id, entity_table, entity_id, kind, path, file_name, size_bytes, content_type, uploaded_by)
  values (p_org, p_table, p_id, p_kind, p_path, left(trim(coalesce(nullif(p_name, ''), 'file')), 200), greatest(p_size, 1),
          coalesce(p_type, 'application/octet-stream'), (select auth.uid()))
  returning id into v_id;
  return v_id;
end;
$$;

create or replace function private.procurement_file_event_trigger()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_req uuid;
  v_code text;
  v_label text := case new.kind when 'photo' then 'Photo of the goods' when 'quotation' then 'Quotation file'
                  when 'acknowledgement' then 'Acknowledgement' when 'delivery_note' then 'Delivery note'
                  when 'manual' then 'Manual' when 'warranty' then 'Warranty card' when 'invoice' then 'Bill'
                  when 'proforma' then 'Proforma invoice' when 'payment_proof' then 'Proof of payment' else 'File' end;
begin
  if new.entity_table = 'payment_requests' then
    perform private.log_payment_event(new.entity_id, 'file_added', v_label || ' added: ' || new.file_name, null);
    return new;
  end if;
  if new.entity_table = 'quotations' then
    select x.requisition_id, x.code into v_req, v_code from public.quotations x where x.id = new.entity_id;
  elsif new.entity_table = 'purchase_orders' then
    select x.requisition_id, x.code into v_req, v_code from public.purchase_orders x where x.id = new.entity_id;
  elsif new.entity_table = 'goods_receipts' then
    select p.requisition_id, g.code into v_req, v_code
    from public.goods_receipts g join public.purchase_orders p on p.id = g.po_id where g.id = new.entity_id;
  end if;
  if v_req is null then return new; end if;
  perform private.log_requisition_event(new.organization_id, v_req, 'file_added',
    v_label || ' added to ' || coalesce(v_code, 'the record') || ': ' || new.file_name, new.entity_table, new.entity_id, null);
  return new;
end;
$$;

create or replace function private.can_read_procurement_path(p_path text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.procurement_files f
    where f.path = p_path and f.removed_at is null
      and ((f.entity_table = 'quotations' and private.can_read_quotation_file(f.organization_id, f.entity_table, f.entity_id))
        or private.can_read_po_photo(f.organization_id, f.entity_table, f.entity_id, f.kind)
        or (f.entity_table = 'payment_requests' and private.can_see_payment(f.organization_id, f.entity_id))));
$$;
create policy "people who see the payment read its files" on public.procurement_files for select to authenticated
  using (entity_table = 'payment_requests' and (select private.can_see_payment(organization_id, entity_id)));

-- ── Reminders ──────────────────────────────────────────────────────────────
create function private.remind_payments()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  x record;
  n integer := 0;
begin
  -- The Manager: a part that can be asked for and hasn't been, in full.
  for x in
    select t.id, t.label, p.id as po_id, p.organization_id, p.code, v.name as vendor, e.on_day + t.days_after as pay_by,
           t.amount - private.payment_part_requested(t.id) as left_over
    from public.po_payment_parts t
    join public.purchase_orders p on p.id = t.po_id and p.status in ('issued', 'acknowledged', 'part_received', 'received')
    join public.organizations o on o.id = p.organization_id and o.status = 'active'
    left join public.vendors v on v.id = p.vendor_id
    cross join lateral (select private.payment_part_event_on(t.id) as on_day) e
    where e.on_day is not null and t.amount > private.payment_part_requested(t.id)
      and (t.reminded_on is null or t.reminded_on < private.org_today(p.organization_id))
      and private.org_has_module(p.organization_id, 'procurement')
    for update of t skip locked
  loop
    perform private.notify_roles(x.organization_id, array['procurement_manager']::public.app_role[], null, 'procurement_task',
      'Payment to ask for: ' || x.code,
      coalesce(x.vendor, 'The vendor') || ' · ' || x.label || ' · ' || trim(to_char(x.left_over, 'FM99999999999990.00')) ||
      ' · pay by ' || to_char(x.pay_by, 'DD-MM-YYYY'), 'purchase_orders', x.po_id, x.code);
    update public.po_payment_parts set reminded_on = private.org_today(x.organization_id) where id = x.id;
    n := n + 1;
  end loop;
  -- Accounts: approved more than 2 days ago and not paid in full.
  for x in
    select pr.id, pr.code, pr.organization_id, p.code as po_code, pr.amount - private.payment_request_paid(pr.id) as left_over, pr.approved_at
    from public.payment_requests pr
    join public.purchase_orders p on p.id = pr.po_id
    join public.organizations o on o.id = pr.organization_id and o.status = 'active'
    where pr.status in ('approved', 'part_paid') and pr.approved_at < now() - interval '2 days'
      and (pr.reminded_on is null or pr.reminded_on < private.org_today(pr.organization_id))
      and private.org_has_module(pr.organization_id, 'procurement')
    for update of pr skip locked
  loop
    perform private.notify_roles(x.organization_id, array['accounts']::public.app_role[], null, 'procurement_task',
      'Still to pay: ' || x.code, x.po_code || ' · ' || trim(to_char(x.left_over, 'FM99999999999990.00')) || ' · approved ' ||
      to_char(x.approved_at at time zone private.org_time_zone(x.organization_id), 'DD-MM-YYYY'), 'payment_requests', x.id, x.code);
    update public.payment_requests set reminded_on = private.org_today(x.organization_id) where id = x.id;
    n := n + 1;
  end loop;
  return n;
end;
$$;
select cron.schedule('payment-reminders', '30 3 * * *', 'select private.remind_payments()');

-- ── Access ─────────────────────────────────────────────────────────────────
alter table public.payment_requests enable row level security;
alter table public.po_payments enable row level security;
alter table public.payment_events enable row level security;
create policy "people who see payments read payment requests" on public.payment_requests for select to authenticated
  using (organization_id in (select private.my_payment_org_ids()) or private.can_see_payment(organization_id, id));
create policy "people who see payments read payments made" on public.po_payments for select to authenticated
  using (organization_id in (select private.my_payment_org_ids()) or private.can_see_payment(organization_id, payment_request_id));
create policy "people who see payments read their history" on public.payment_events for select to authenticated
  using (organization_id in (select private.my_payment_org_ids()) or private.can_see_payment(organization_id, payment_request_id));
create policy "people who see payments read their approvals" on public.approvals for select to authenticated
  using (entity_table = 'payment_requests' and private.can_see_payment(organization_id, entity_id));
revoke all on public.payment_requests, public.po_payments, public.payment_events from anon, authenticated;
grant select on public.payment_requests, public.po_payments, public.payment_events to authenticated;

revoke execute on function
  private.payment_request_before_insert(), private.log_payment_event(uuid, text, text, numeric),
  private.payment_request_paid(uuid), private.payment_part_requested(uuid), private.payment_part_paid(uuid),
  private.payment_part_event_on(uuid), private.asked_for_payment(uuid, uuid), private.seed_payment_steps(uuid),
  private.close_po_if_settled(uuid), private.check_payment_amount(public.po_payment_parts, numeric, uuid),
  private.check_payer(uuid, uuid), private.refresh_payment_status(uuid), private.remind_payments()
  from public, anon, authenticated;
revoke execute on function private.can_see_payment(uuid, uuid) from public, anon;
grant execute on function private.can_see_payment(uuid, uuid) to authenticated;
revoke execute on function
  public.po_payment_schedule(uuid, uuid), public.set_vendor_bank_details(uuid, uuid, text),
  public.request_payment(uuid, uuid, uuid, numeric, text, text, date),
  public.resubmit_payment(uuid, uuid, numeric, text, text, date), public.cancel_payment_request(uuid, uuid, text),
  public.record_payment(uuid, uuid, date, text, text, numeric, numeric, text), public.reverse_payment(uuid, uuid, text)
  from public, anon;
grant execute on function
  public.po_payment_schedule(uuid, uuid), public.set_vendor_bank_details(uuid, uuid, text),
  public.request_payment(uuid, uuid, uuid, numeric, text, text, date),
  public.resubmit_payment(uuid, uuid, numeric, text, text, date), public.cancel_payment_request(uuid, uuid, text),
  public.record_payment(uuid, uuid, date, text, text, numeric, numeric, text), public.reverse_payment(uuid, uuid, text)
  to authenticated;
