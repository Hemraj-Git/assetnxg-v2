-- Procurement (owner, 01-12-2026), part 3: everything on the PO is received
-- before the requisition completes. Run after 20261201110000.
--
-- When a PO goes to the vendor, each ticked item of its checklist (warranty
-- card, user manual, work completion report…) becomes a row to check. The
-- Executive (or Manager) marks each one received; only the Manager can waive
-- one, with a reason. A requisition can't complete while one is pending.
--
-- Changes to what is live:
--   * new table po_document_checks, filled for POs that are with the vendor
--     or received and whose requisition isn't completed;
--   * replaced: complete_if_issued, mark_service_received,
--     attach_procurement_file, procurement_file_event_trigger;
--   * check constraint procurement_files.entity_table replaced;
--   * a new trigger on purchase_orders.
-- Completed requisitions are untouched.

create table public.po_document_checks (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  po_id uuid not null references public.purchase_orders (id) on delete cascade,
  position smallint not null,
  heading text not null check (heading in ('delivery', 'invoice', 'service')),
  label text not null check (length(label) between 1 and 120),
  status text not null default 'pending' check (status in ('pending', 'received', 'waived')),
  note text check (note is null or length(note) <= 500),
  decided_by uuid references public.profiles (id) on delete set null,
  decided_at timestamptz,
  created_at timestamptz not null default now(),
  unique (po_id, position),
  check (status <> 'waived' or note is not null)
);
create index po_document_checks_org on public.po_document_checks (organization_id, status);
comment on table public.po_document_checks is 'What the vendor must provide on a PO, each received or waived before the requisition completes. Owner, 01-12-2026.';

create trigger po_document_checks_audit after insert or update or delete on public.po_document_checks
  for each row execute function private.audit_row();

create function private.make_document_checks(p_po uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.po_document_checks (organization_id, po_id, position, heading, label)
  select p.organization_id, p.id, e.ordinality, e.value ->> 'heading', left(trim(e.value ->> 'label'), 120)
  from public.purchase_orders p, jsonb_array_elements(p.checklist) with ordinality e
  where p.id = p_po and coalesce(e.value ->> 'heading', '') in ('delivery', 'invoice', 'service')
    and nullif(trim(coalesce(e.value ->> 'label', '')), '') is not null
  on conflict (po_id, position) do nothing;
$$;

create function private.po_sent_document_checks()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.status = 'issued' and old.status is distinct from 'issued' then
    perform private.make_document_checks(new.id);
  end if;
  return null;
end;
$$;
create trigger purchase_orders_document_checks after update of status on public.purchase_orders
  for each row execute function private.po_sent_document_checks();

select private.make_document_checks(p.id)
from public.purchase_orders p join public.requisitions r on r.id = p.requisition_id
where p.status in ('issued', 'acknowledged', 'part_received', 'received') and r.status = 'ordered';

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
  -- Everything the vendor had to provide is received or waived (owner, 01-12-2026).
  if exists (select 1 from public.po_document_checks d where d.po_id = p.id and d.status = 'pending') then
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
  v_missing text;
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
  select string_agg(d.label, ', ' order by d.position) into v_missing
  from public.po_document_checks d where d.po_id = p_po and d.status = 'pending';
  if v_missing is not null then
    raise exception 'Check these first: %.', v_missing using errcode = '22023';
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

-- Locks the PO and its check, and says when it can no longer change.
create function private.lock_document_check(p_org uuid, p_check uuid)
returns public.po_document_checks
language plpgsql
security definer
set search_path = ''
as $$
declare
  d public.po_document_checks;
  v_status public.requisition_status;
begin
  perform 1 from public.purchase_orders p join public.po_document_checks x on x.po_id = p.id
  where x.id = p_check and x.organization_id = p_org for update of p;
  select * into d from public.po_document_checks where id = p_check and organization_id = p_org for update;
  if not found then
    raise exception 'That item isn''t on the purchase order. Refresh the page.' using errcode = '22023';
  end if;
  select r.status into v_status from public.purchase_orders p join public.requisitions r on r.id = p.requisition_id where p.id = d.po_id;
  if v_status <> 'ordered' then
    raise exception 'The requisition is completed, so this can''t change now.' using errcode = '22023';
  end if;
  return d;
end;
$$;

-- Received, or (p_received false) put back to "not yet".
create function public.confirm_po_document(p_org uuid, p_check uuid, p_received boolean, p_note text)
returns public.requisition_status
language plpgsql
security definer
set search_path = ''
as $$
declare
  d public.po_document_checks;
  p public.purchase_orders;
  v_note text := nullif(left(trim(coalesce(p_note, '')), 500), '');
begin
  if not private.handles_receipts(p_org) then
    raise exception 'Only the Procurement Executive (or Manager) checks what the vendor provided.' using errcode = '42501';
  end if;
  d := private.lock_document_check(p_org, p_check);
  if d.status = 'waived' and not private.has_role(p_org, 'procurement_manager') then
    raise exception 'The Procurement Manager waived it, so only the Manager changes it.' using errcode = '42501';
  end if;
  if (p_received and d.status = 'received') or (not p_received and d.status = 'pending') then
    raise exception 'It is already marked so. Refresh the page.' using errcode = '22023';
  end if;
  update public.po_document_checks
  set status = case when p_received then 'received' else 'pending' end,
      note = case when p_received then v_note end,
      decided_by = case when p_received then (select auth.uid()) end,
      decided_at = case when p_received then now() end
  where id = p_check;
  select * into p from public.purchase_orders where id = d.po_id;
  perform private.log_requisition_event(p_org, p.requisition_id,
    case when p_received then 'document_received' else 'document_undone' end,
    case when p_received then 'Received from the vendor: ' else 'Put back to not received: ' end || d.label ||
    coalesce(': “' || v_note || '”', ''), 'purchase_orders', p.id, null);
  perform private.complete_if_issued(p.requisition_id);
  return (select r.status from public.requisitions r where r.id = p.requisition_id);
end;
$$;

create function public.waive_po_document(p_org uuid, p_check uuid, p_reason text)
returns public.requisition_status
language plpgsql
security definer
set search_path = ''
as $$
declare
  d public.po_document_checks;
  p public.purchase_orders;
  v_reason text := nullif(left(trim(coalesce(p_reason, '')), 500), '');
begin
  if not (private.has_role(p_org, 'procurement_manager') and private.org_has_module(p_org, 'procurement')) then
    raise exception 'Only the Procurement Manager waives a missing document.' using errcode = '42501';
  end if;
  d := private.lock_document_check(p_org, p_check);
  if d.status <> 'pending' then
    raise exception 'It is already received or waived. Refresh the page.' using errcode = '22023';
  end if;
  if v_reason is null then
    raise exception 'Say why it isn''t needed.' using errcode = '22023';
  end if;
  update public.po_document_checks
  set status = 'waived', note = v_reason, decided_by = (select auth.uid()), decided_at = now()
  where id = p_check;
  select * into p from public.purchase_orders where id = d.po_id;
  perform private.log_requisition_event(p_org, p.requisition_id, 'document_waived',
    'Not needed: ' || d.label || ': “' || v_reason || '”', 'purchase_orders', p.id, null);
  perform private.complete_if_issued(p.requisition_id);
  return (select r.status from public.requisitions r where r.id = p.requisition_id);
end;
$$;

-- A file on one of the checks (the warranty card itself, for example).
alter table public.procurement_files drop constraint procurement_files_entity_table_check;
alter table public.procurement_files add constraint procurement_files_entity_table_check
  check (entity_table in ('quotations', 'purchase_orders', 'goods_receipts', 'payment_requests', 'po_document_checks'));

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
  if p_table not in ('quotations', 'purchase_orders', 'goods_receipts', 'payment_requests', 'po_document_checks')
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
  if p_table = 'po_document_checks' and not private.handles_receipts(p_org) then
    raise exception 'Only the Procurement Executive (or Manager) checks what the vendor provided.' using errcode = '42501';
  end if;
  v_found := (case p_table
      when 'quotations' then exists (select 1 from public.quotations x where x.id = p_id and x.organization_id = p_org)
      when 'purchase_orders' then exists (select 1 from public.purchase_orders x where x.id = p_id and x.organization_id = p_org)
      when 'payment_requests' then exists (select 1 from public.payment_requests x where x.id = p_id and x.organization_id = p_org)
      when 'po_document_checks' then exists (select 1 from public.po_document_checks x where x.id = p_id and x.organization_id = p_org)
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
  v_ref uuid := new.entity_id;
  v_ref_table text := new.entity_table;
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
  elsif new.entity_table = 'po_document_checks' then
    select p.requisition_id, d.label || ' (' || p.code || ')', p.id, 'purchase_orders' into v_req, v_code, v_ref, v_ref_table
    from public.po_document_checks d join public.purchase_orders p on p.id = d.po_id where d.id = new.entity_id;
  end if;
  if v_req is null then return new; end if;
  perform private.log_requisition_event(new.organization_id, v_req, 'file_added',
    v_label || ' added to ' || coalesce(v_code, 'the record') || ': ' || new.file_name, v_ref_table, v_ref, null);
  return new;
end;
$$;

alter table public.po_document_checks enable row level security;
create policy "people who see the requisition read its document checks" on public.po_document_checks for select to authenticated
  using (exists (
    select 1 from public.purchase_orders p join public.requisitions r on r.id = p.requisition_id
    where p.id = po_document_checks.po_id and private.can_see_requisition(r.organization_id, r.department_id, r.requester_id, r.id)));
revoke all on public.po_document_checks from anon, authenticated;
grant select on public.po_document_checks to authenticated;

revoke execute on function private.make_document_checks(uuid), private.po_sent_document_checks(), private.lock_document_check(uuid, uuid)
  from public, anon, authenticated;
revoke execute on function public.confirm_po_document(uuid, uuid, boolean, text), public.waive_po_document(uuid, uuid, text) from public, anon;
grant execute on function public.confirm_po_document(uuid, uuid, boolean, text), public.waive_po_document(uuid, uuid, text) to authenticated;
