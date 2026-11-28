-- Procurement by type (owner, 28-11-2026), part 3: services.
--
-- A service request (painting, deep cleaning, a repair) has nothing to stock.
-- Once the vendor says the work is done, the Procurement Executive (or
-- Manager) asks the requester to check it. The requester answers "Work done"
-- (remarks, photos, a 1-5 rating) or "Not satisfactory" (a reason and
-- photos; the Executive gets the vendor to fix it and asks again). After a
-- "Work done" the Executive marks it received: the PO is closed and the
-- request completed. No inventory, no issuing.
--
-- Nothing is dropped or deleted.

create table public.service_checks (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  po_id uuid not null references public.purchase_orders (id) on delete cascade,
  requisition_id uuid not null references public.requisitions (id) on delete cascade,
  status text not null default 'waiting' check (status in ('waiting', 'done', 'not_satisfactory')),
  asked_at timestamptz not null default now(),
  asked_by uuid references public.profiles (id) on delete set null,
  answered_at timestamptz,
  answered_by uuid references public.profiles (id) on delete set null,
  remarks text check (remarks is null or length(remarks) <= 1000),
  rating smallint check (rating is null or rating between 1 and 5)
);
create index service_checks_po on public.service_checks (po_id, asked_at);
create index service_checks_req on public.service_checks (requisition_id);
create index service_checks_org_waiting on public.service_checks (organization_id) where status = 'waiting';
create index service_checks_asked_by on public.service_checks (asked_by);
create index service_checks_answered_by on public.service_checks (answered_by);
create unique index service_checks_one_waiting on public.service_checks (po_id) where status = 'waiting';

comment on table public.service_checks is
  'The requester checks a vendor''s finished service: done (rating) or not satisfactory (reason). Owner, 28-11-2026.';

alter table public.service_checks enable row level security;
create policy "people who see the requisition read its service checks" on public.service_checks for select to authenticated
  using (exists (select 1 from public.requisitions r where r.id = requisition_id
                 and private.can_see_requisition(r.organization_id, r.department_id, r.requester_id, r.id)));
revoke all on public.service_checks from anon;
revoke insert, update, delete, truncate, trigger, references on public.service_checks from authenticated;
grant select on public.service_checks to authenticated;

-- ── Photos of the finished work, from the requester ────────────────────────
-- They go on the PO (kind 'photo') while a check waits for this requester.
create function private.can_add_service_photo(p_path text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select split_part(p_path, '/', 2) = 'purchase_orders' and exists (
    select 1 from public.service_checks c join public.requisitions r on r.id = c.requisition_id
    where c.po_id::text = split_part(p_path, '/', 3) and c.organization_id::text = split_part(p_path, '/', 1)
      and c.status = 'waiting' and r.requester_id = (select auth.uid())
      and c.organization_id in (select private.my_staff_org_ids()));
$$;

create policy "requesters add photos of a service they are checking" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'procurement' and (select private.can_add_service_photo(name)));

-- Who can see a PO's photos: everyone who can see its requisition.
create function private.can_read_po_photo(p_org uuid, p_table text, p_id uuid, p_kind text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p_table = 'purchase_orders' and p_kind = 'photo' and exists (
    select 1 from public.purchase_orders p join public.requisitions r on r.id = p.requisition_id
    where p.id = p_id and p.organization_id = p_org
      and private.can_see_requisition(r.organization_id, r.department_id, r.requester_id, r.id));
$$;

create policy "people who see the requisition read its service photos" on public.procurement_files
  for select to authenticated
  using (entity_table = 'purchase_orders' and kind = 'photo' and (select private.can_read_po_photo(organization_id, entity_table, entity_id, kind)));

-- Storage reads: the vendors' quotation files (27-11) and these photos.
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
        or private.can_read_po_photo(f.organization_id, f.entity_table, f.entity_id, f.kind)));
$$;

-- Attach a file: the procurement roles as before; the requester a photo of
-- a service they are checking.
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
  if p_table not in ('quotations', 'purchase_orders', 'goods_receipts')
     or p_kind not in ('quotation', 'acknowledgement', 'delivery_note', 'manual', 'warranty', 'invoice', 'photo', 'other') then
    raise exception 'That file can''t be added here.' using errcode = '22023';
  end if;
  if p_kind = 'photo' and (p_table not in ('goods_receipts', 'purchase_orders') or coalesce(p_type, '') not like 'image/%') then
    raise exception 'Photos are added to a receipt or a service, as images.' using errcode = '22023';
  end if;
  v_found := (case p_table
      when 'quotations' then exists (select 1 from public.quotations x where x.id = p_id and x.organization_id = p_org)
      when 'purchase_orders' then exists (select 1 from public.purchase_orders x where x.id = p_id and x.organization_id = p_org)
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

-- ── The check ──────────────────────────────────────────────────────────────
-- The Executive (or Manager) asks the requester to check the work.
create function public.ask_service_check(p_org uuid, p_po uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  p public.purchase_orders;
  r public.requisitions;
  v_id uuid;
  v_where text;
begin
  if not private.handles_receipts(p_org) then
    raise exception 'Only the Procurement Executive (or Manager) asks for the check.' using errcode = '42501';
  end if;
  select * into p from public.purchase_orders where id = p_po and organization_id = p_org for update;
  if not found or p.status not in ('issued', 'acknowledged', 'part_received') then
    raise exception 'The work is checked once the purchase order has gone to the vendor.' using errcode = '22023';
  end if;
  select * into r from public.requisitions where id = p.requisition_id;
  if r.kind <> 'service' then
    raise exception 'Goods are received and issued, not checked.' using errcode = '22023';
  end if;
  if exists (select 1 from public.service_checks c where c.po_id = p_po and c.status = 'waiting') then
    raise exception 'The requester hasn''t answered the last check yet.' using errcode = '22023';
  end if;
  insert into public.service_checks (organization_id, po_id, requisition_id, asked_by)
  values (p_org, p_po, r.id, (select auth.uid()))
  returning id into v_id;
  select string_agg(distinct rm.name, ', ') into v_where
  from public.requisition_items i join public.rooms rm on rm.id = i.room_id where i.requisition_id = r.id;
  perform private.log_requisition_event(p_org, r.id, 'service_check_asked',
    'The requester was asked to check the work (' || p.code || ')', 'purchase_orders', p.id, null);
  perform private.notify(p_org, r.requester_id, 'procurement_task', 'Please check the work: ' || r.code,
    r.title || coalesce(' · ' || v_where, '') || ' · say if it is done properly', 'requisitions', r.id, r.code);
  return v_id;
end;
$$;

-- The requester answers: done (rating) or not satisfactory (reason).
create function public.answer_service_check(p_org uuid, p_check uuid, p_decision text, p_remarks text, p_rating integer)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  c public.service_checks;
  r public.requisitions;
  p public.purchase_orders;
  v_remarks text := nullif(left(trim(coalesce(p_remarks, '')), 1000), '');
begin
  select * into c from public.service_checks where id = p_check and organization_id = p_org for update;
  if not found then
    raise exception 'That check no longer exists. Refresh the page.' using errcode = '22023';
  end if;
  select * into r from public.requisitions where id = c.requisition_id;
  select * into p from public.purchase_orders where id = c.po_id;
  if r.requester_id is distinct from (select auth.uid()) then
    raise exception 'The person who asked for the work checks it.' using errcode = '42501';
  end if;
  if c.status <> 'waiting' then
    raise exception 'It has already been answered.' using errcode = '22023';
  end if;
  if p_decision not in ('done', 'not_satisfactory') then
    raise exception 'Say whether the work is done properly.' using errcode = '22023';
  end if;
  if p_decision = 'not_satisfactory' and v_remarks is null then
    raise exception 'Say what is wrong, so the vendor can fix it.' using errcode = '22023';
  end if;
  if p_rating is not null and p_rating not between 1 and 5 then
    raise exception 'Rate it from 1 to 5.' using errcode = '22023';
  end if;
  update public.service_checks
  set status = p_decision, answered_at = now(), answered_by = (select auth.uid()), remarks = v_remarks,
      rating = case when p_decision = 'done' then p_rating end
  where id = c.id;
  perform private.log_requisition_event(p_org, r.id, 'service_' || p_decision,
    case when p_decision = 'done'
         then 'The requester confirmed the work is done' || coalesce(' (rated ' || p_rating || ' of 5)', '')
         else 'The requester found the work not satisfactory' end ||
    coalesce(': “' || v_remarks || '”', ''), 'purchase_orders', p.id, null);
  perform private.notify_roles(p_org, array['procurement_executive', 'procurement_manager']::public.app_role[], r.requester_id,
    'procurement_task',
    case when p_decision = 'done' then 'Work checked, mark it received: ' else 'Not satisfactory: ' end || r.code,
    r.title || ' · ' || p.code || coalesce(' · “' || v_remarks || '”', ''), 'purchase_orders', p.id, p.code);
  return p_decision;
end;
$$;

-- After a "Work done", the Executive marks the service received: the PO is
-- closed and the request completed.
create function public.mark_service_received(p_org uuid, p_po uuid)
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
  update public.purchase_orders set status = 'closed' where id = p_po;
  update public.requisitions set status = 'completed', closed_at = now() where id = r.id and status = 'ordered';
  perform private.log_requisition_event(p_org, r.id, 'service_received',
    'Marked received: the service on ' || p.code || ' is complete', 'purchase_orders', p.id, p.total);
  perform private.notify(p_org, r.requester_id, 'procurement_update', 'Completed: ' || r.code,
    r.title || ' · the service is complete', 'requisitions', r.id, r.code);
  return (select status from public.requisitions where id = r.id);
end;
$$;

revoke execute on function
  private.can_add_service_photo(text),
  private.can_read_po_photo(uuid, text, uuid, text)
from public, anon, authenticated;
grant execute on function
  private.can_add_service_photo(text),
  private.can_read_po_photo(uuid, text, uuid, text)
to authenticated;
revoke execute on function
  public.ask_service_check(uuid, uuid),
  public.answer_service_check(uuid, uuid, text, text, integer),
  public.mark_service_received(uuid, uuid)
from public, anon;
grant execute on function
  public.ask_service_check(uuid, uuid),
  public.answer_service_check(uuid, uuid, text, text, integer),
  public.mark_service_received(uuid, uuid)
to authenticated;
