-- Procurement by type (owner, 28-11-2026), part 4: vendor updates.
--
-- Between "sent to the vendor" and receiving, the Procurement Executive (or
-- Manager) records what the vendor says: confirmed the order, dispatched,
-- partly dispatched, delayed, a new delivery date, work started / done (a
-- service), or a note. A new date becomes the PO's expected date, which the
-- overdue reminder follows. "Confirmed" records the acknowledgement. The
-- requester is told about the updates that matter to them; each is in the
-- history.
--
-- Nothing is dropped or deleted.

alter table public.purchase_orders add column expected_on date;
comment on column public.purchase_orders.expected_on is 'The latest delivery / completion date the vendor gave (deliver_by stays as ordered).';

create table public.po_vendor_updates (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  po_id uuid not null references public.purchase_orders (id) on delete cascade,
  at timestamptz not null default now(),
  kind text not null check (kind in ('confirmed', 'dispatched', 'partly_dispatched', 'delayed', 'new_date', 'work_started', 'work_done', 'note')),
  note text check (note is null or length(note) <= 1000),
  new_date date,
  ref text check (ref is null or length(ref) <= 120),
  created_by uuid references public.profiles (id) on delete set null
);
create index po_vendor_updates_po on public.po_vendor_updates (po_id, at);
create index po_vendor_updates_org on public.po_vendor_updates (organization_id, at desc);
create index po_vendor_updates_created_by on public.po_vendor_updates (created_by);

comment on table public.po_vendor_updates is 'What the vendor said between the PO going out and the goods / work arriving. Owner, 28-11-2026.';

alter table public.po_vendor_updates enable row level security;
create policy "people who see the requisition read its vendor updates" on public.po_vendor_updates for select to authenticated
  using (exists (select 1 from public.purchase_orders p join public.requisitions r on r.id = p.requisition_id
                 where p.id = po_id and private.can_see_requisition(r.organization_id, r.department_id, r.requester_id, r.id)));
revoke all on public.po_vendor_updates from anon;
revoke insert, update, delete, truncate, trigger, references on public.po_vendor_updates from authenticated;
grant select on public.po_vendor_updates to authenticated;

create function public.add_vendor_update(p_org uuid, p_po uuid, p_kind text, p_note text, p_new_date date, p_ref text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  p public.purchase_orders;
  r public.requisitions;
  v_id uuid;
  v_note text := nullif(left(trim(coalesce(p_note, '')), 1000), '');
  v_ref text := nullif(left(trim(coalesce(p_ref, '')), 120), '');
  v_label text;
  v_today date := private.org_today(p_org);
begin
  if not private.handles_receipts(p_org) then
    raise exception 'Only the Procurement Executive (or Manager) records vendor updates.' using errcode = '42501';
  end if;
  select * into p from public.purchase_orders where id = p_po and organization_id = p_org for update;
  if not found or p.status not in ('issued', 'acknowledged', 'part_received') then
    raise exception 'Updates are recorded while the order is with the vendor.' using errcode = '22023';
  end if;
  select * into r from public.requisitions where id = p.requisition_id;
  if p_kind not in ('confirmed', 'dispatched', 'partly_dispatched', 'delayed', 'new_date', 'work_started', 'work_done', 'note') then
    raise exception 'Choose what the vendor said.' using errcode = '22023';
  end if;
  if p_kind in ('work_started', 'work_done') and r.kind <> 'service' then
    raise exception 'Work started / done is for a service.' using errcode = '22023';
  end if;
  if p_kind = 'new_date' and p_new_date is null then
    raise exception 'Enter the new date the vendor gave.' using errcode = '22023';
  end if;
  if p_new_date is not null and p_new_date < v_today then
    raise exception 'The new date can''t be in the past.' using errcode = '22023';
  end if;
  if p_kind = 'note' and v_note is null then
    raise exception 'Write the note.' using errcode = '22023';
  end if;

  insert into public.po_vendor_updates (organization_id, po_id, kind, note, new_date, ref, created_by)
  values (p_org, p_po, p_kind, v_note, p_new_date, v_ref, (select auth.uid()))
  returning id into v_id;

  if p_kind = 'confirmed' and p.status = 'issued' then
    update public.purchase_orders
    set status = 'acknowledged', acknowledged_on = v_today, acknowledgement_ref = v_ref, acknowledgement_recorded_by = (select auth.uid())
    where id = p_po;
  end if;
  if p_new_date is not null then
    update public.purchase_orders set expected_on = p_new_date, delivery_reminded_on = null where id = p_po;
  end if;

  v_label := case p_kind
    when 'confirmed' then 'The vendor confirmed the order'
    when 'dispatched' then 'The vendor dispatched it'
    when 'partly_dispatched' then 'The vendor dispatched part of it'
    when 'delayed' then 'The vendor says it is delayed'
    when 'new_date' then 'The vendor gave a new date'
    when 'work_started' then 'The vendor started the work'
    when 'work_done' then 'The vendor says the work is done'
    else 'Note from the vendor' end;
  perform private.log_requisition_event(p_org, r.id, 'vendor_' || p_kind,
    v_label || ' (' || p.code || ')' ||
    coalesce(' · expected ' || to_char(p_new_date, 'DD-MM-YYYY'), '') ||
    coalesce(' · ref ' || v_ref, '') || coalesce(': “' || v_note || '”', ''), 'purchase_orders', p.id, null);
  if p_kind in ('dispatched', 'partly_dispatched', 'delayed', 'new_date', 'work_done') then
    perform private.notify(p_org, r.requester_id, 'procurement_update', v_label || ': ' || r.code,
      r.title || coalesce(' · expected ' || to_char(p_new_date, 'DD-MM-YYYY'), '') || coalesce(' · ' || v_note, ''),
      'requisitions', r.id, r.code);
  end if;
  return v_id;
end;
$$;

-- The overdue reminder follows the latest date the vendor gave.
create or replace function private.remind_overdue_deliveries()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  p record;
  n integer := 0;
begin
  for p in
    select x.id, x.organization_id, x.code, coalesce(x.expected_on, x.deliver_by) as due, v.name as vendor, r.title,
           (select count(*) from public.po_items i where i.po_id = x.id and i.received_quantity < i.quantity) as lines_due
    from public.purchase_orders x
    join public.organizations o on o.id = x.organization_id and o.status = 'active'
    join public.requisitions r on r.id = x.requisition_id
    left join public.vendors v on v.id = x.vendor_id
    where x.status in ('issued', 'acknowledged', 'part_received')
      and coalesce(x.expected_on, x.deliver_by) is not null and coalesce(x.expected_on, x.deliver_by) < private.org_today(x.organization_id)
      and (x.delivery_reminded_on is null or x.delivery_reminded_on < private.org_today(x.organization_id))
      and private.org_has_module(x.organization_id, 'procurement')
    for update of x skip locked
  loop
    perform private.notify_roles(p.organization_id, array['procurement_executive', 'procurement_manager']::public.app_role[], null,
      'procurement_task', 'Delivery overdue: ' || p.code,
      coalesce(p.vendor, 'The vendor') || ' · was due ' || to_char(p.due, 'DD-MM-YYYY') || ' · ' ||
      p.lines_due || case when p.lines_due = 1 then ' item' else ' items' end || ' still due · ' || p.title,
      'purchase_orders', p.id, p.code);
    update public.purchase_orders set delivery_reminded_on = private.org_today(p.organization_id) where id = p.id;
    n := n + 1;
  end loop;
  return n;
end;
$$;

revoke execute on function public.add_vendor_update(uuid, uuid, text, text, date, text) from public, anon;
grant execute on function public.add_vendor_update(uuid, uuid, text, text, date, text) to authenticated;
