-- Procurement: receiving, inventory, history (owner, 27-11-2026).
--
-- 1. The Procurement Executive (or Manager) can add a vendor while entering
--    a quotation, and a category / sub-category while adding goods to the
--    inventory (Admins still keep the full lists).
-- 2. Receiving is two steps: record the delivery against the PO (with
--    optional photos) and mark it received; then add the accepted goods to
--    the inventory (Spares & inventory) under a category and sub-category.
--    Only what is in the inventory can be issued to the requester.
-- 3. Store requests and Stock counts are removed (owner: "we don't need the
--    extra store"); their tables were empty.
-- 4. Every step is recorded on the requisition (requisition_events), for
--    everyone who can see it.
--
-- Drops tables and columns: run it in the SQL editor (the MCP declines it).

-- ── 1. Vendors and categories from the procurement desk ───────────────────
create or replace function private.handles_procurement_lists(p_org uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p_org in (select private.my_org_ids_with_role(array['procurement_executive', 'procurement_manager', 'admin']::public.app_role[]))
    and private.org_has_module(p_org, 'procurement');
$$;

create function public.procurement_add_vendor(p_org uuid, p_name text, p_contact text, p_phone text, p_email text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
  v_name text := trim(coalesce(p_name, ''));
begin
  if not private.handles_procurement_lists(p_org) then
    raise exception 'Only the Procurement Executive, Manager or an Admin adds vendors here.' using errcode = '42501';
  end if;
  if length(v_name) not between 1 and 120 then
    raise exception 'Enter the vendor''s name.' using errcode = '22023';
  end if;
  if nullif(trim(coalesce(p_phone, '')), '') is not null and trim(p_phone) !~ '^[+0-9 ()-]{3,20}$' then
    raise exception 'Enter the phone number with digits, spaces and + ( ) - only.' using errcode = '22023';
  end if;
  if nullif(trim(coalesce(p_email, '')), '') is not null and trim(p_email) !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    raise exception 'Enter a valid email address.' using errcode = '22023';
  end if;
  if exists (select 1 from public.vendors v where v.organization_id = p_org and lower(v.name) = lower(v_name)) then
    raise exception '% is already in the list. Choose it there.', v_name using errcode = '23505';
  end if;
  insert into public.vendors (organization_id, name, contact_person, phone, email)
  values (p_org, v_name, left(nullif(trim(coalesce(p_contact, '')), ''), 120), nullif(trim(coalesce(p_phone, '')), ''),
          nullif(trim(coalesce(p_email, '')), ''))
  returning id into v_id;
  return v_id;
end;
$$;

create function public.procurement_add_category(p_org uuid, p_name text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
  v_name text := regexp_replace(trim(coalesce(p_name, '')), '\s+', ' ', 'g');
begin
  if not private.handles_procurement_lists(p_org) then
    raise exception 'Only the Procurement Executive, Manager or an Admin adds categories here.' using errcode = '42501';
  end if;
  if length(v_name) not between 1 and 60 then
    raise exception 'Enter the category''s name (up to 60 characters).' using errcode = '22023';
  end if;
  if exists (select 1 from public.categories c where c.organization_id = p_org and c.name = v_name::extensions.citext) then
    raise exception '% is already a category. Choose it there.', v_name using errcode = '23505';
  end if;
  insert into public.categories (organization_id, name) values (p_org, v_name) returning id into v_id;
  return v_id;
end;
$$;

create function public.procurement_add_sub_category(p_org uuid, p_category uuid, p_name text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
  v_name text := regexp_replace(trim(coalesce(p_name, '')), '\s+', ' ', 'g');
begin
  if not private.handles_procurement_lists(p_org) then
    raise exception 'Only the Procurement Executive, Manager or an Admin adds sub-categories here.' using errcode = '42501';
  end if;
  if not exists (select 1 from public.categories c where c.id = p_category and c.organization_id = p_org) then
    raise exception 'Choose the category first.' using errcode = '22023';
  end if;
  if length(v_name) not between 1 and 60 then
    raise exception 'Enter the sub-category''s name (up to 60 characters).' using errcode = '22023';
  end if;
  if exists (select 1 from public.sub_categories s where s.organization_id = p_org and s.category_id = p_category
             and s.name = v_name::extensions.citext) then
    raise exception '% is already in this category. Choose it there.', v_name using errcode = '23505';
  end if;
  insert into public.sub_categories (organization_id, category_id, name) values (p_org, p_category, v_name) returning id into v_id;
  return v_id;
end;
$$;

-- ── 2. Receiving ────────────────────────────────────────────────────────────
-- Photos of the goods as evidence.
alter table public.procurement_files drop constraint procurement_files_kind_check;
alter table public.procurement_files add constraint procurement_files_kind_check
  check (kind in ('quotation', 'acknowledgement', 'delivery_note', 'manual', 'warranty', 'invoice', 'photo', 'other'));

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
begin
  if not (p_org in (select private.my_procurement_desk_org_ids())) then
    raise exception 'Only the procurement roles add files here.' using errcode = '42501';
  end if;
  if p_table not in ('quotations', 'purchase_orders', 'goods_receipts')
     or p_kind not in ('quotation', 'acknowledgement', 'delivery_note', 'manual', 'warranty', 'invoice', 'photo', 'other') then
    raise exception 'That file can''t be added here.' using errcode = '22023';
  end if;
  if p_kind = 'photo' and (p_table <> 'goods_receipts' or coalesce(p_type, '') not like 'image/%') then
    raise exception 'Photos of the goods are added to a receipt, as images.' using errcode = '22023';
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
  insert into public.procurement_files (organization_id, entity_table, entity_id, kind, path, file_name, size_bytes, content_type)
  values (p_org, p_table, p_id, p_kind, p_path, left(trim(coalesce(nullif(p_name, ''), 'file')), 200), greatest(p_size, 1), coalesce(p_type, 'application/octet-stream'))
  returning id into v_id;
  return v_id;
end;
$$;

-- Adding to the inventory is its own step now.
alter table public.goods_receipt_items
  drop column new_item_name,
  drop column new_item_sub_category_id,
  add column stocked_at timestamptz,
  add column stocked_by uuid references public.profiles (id) on delete set null;
create index goods_receipt_items_spare on public.goods_receipt_items (spare_id);
create index goods_receipt_items_stocked_by on public.goods_receipt_items (stocked_by);

-- Record (or change) a draft receipt. Lines are keyed by the PO line:
-- {po_item_id, received, accepted, rejected, condition, is_equipment, warranty_until}.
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
      raise exception 'Only a receipt not yet marked received can be changed.' using errcode = '22023';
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
    if v_rec > 0 then v_any := true; end if;
    insert into public.goods_receipt_items (organization_id, receipt_id, po_item_id, received_qty, accepted_qty, rejected_qty, condition,
                                            is_equipment, warranty_until)
    values (p_org, v_id, it.id, v_rec, v_acc, v_rej, nullif(trim(coalesce(ln ->> 'condition', '')), ''),
            coalesce((ln ->> 'is_equipment')::boolean, false), v_warranty)
    on conflict (receipt_id, po_item_id) do update
      set received_qty = excluded.received_qty, accepted_qty = excluded.accepted_qty, rejected_qty = excluded.rejected_qty,
          condition = excluded.condition, is_equipment = excluded.is_equipment, warranty_until = excluded.warranty_until;
  end loop;
  if not v_any then
    raise exception 'Enter what was received on at least one line.' using errcode = '22023';
  end if;
  return v_id;
end;
$$;

-- Accepted on receipts added to the inventory, per requisition line: what
-- can be issued (marked received but not yet in the inventory doesn't count).
create function private.requisition_item_stocked(p_item uuid)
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
  where pi.requisition_item_id = p_item and gi.stocked_at is not null;
$$;

-- Everything received is in the inventory and issued: the requisition is
-- completed and the PO closed.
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
  update public.purchase_orders set status = 'closed' where id = p.id;
  update public.requisitions set status = 'completed', closed_at = now() where id = p_req and status = 'ordered';
end;
$$;

-- Mark a recorded delivery as received: the PO's quantities and status; the
-- requester and (for equipment) the Admins are told. Nothing goes into the
-- inventory yet: that is the next step.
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
  v_status public.po_status;
  v_user uuid;
begin
  if not private.handles_receipts(p_org) then
    raise exception 'Only the Procurement Executive (or Manager) marks goods received.' using errcode = '42501';
  end if;
  select * into g from public.goods_receipts where id = p_id and organization_id = p_org for update;
  if not found or g.status <> 'draft' then
    raise exception 'It has already been marked received or cancelled.' using errcode = '22023';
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
    select gi.*, pi.description from public.goods_receipt_items gi join public.po_items pi on pi.id = gi.po_item_id
    where gi.receipt_id = p_id and gi.accepted_qty > 0 and gi.is_equipment
  loop
    for v_user in select * from private.org_admin_ids(p_org) loop
      perform private.notify(p_org, v_user, 'asset_to_register', 'Register as an asset: ' || it.description,
        trim(to_char(it.accepted_qty, 'FM999999990')) || ' received on ' || g.code || ' (' || p.code || ')',
        'goods_receipt_items', it.id, g.code);
    end loop;
  end loop;

  perform private.notify(p_org, r.requester_id, 'goods_received', 'Received: ' || r.code,
    r.title || ' · ' || g.code || ' · it will be issued to you' ||
    case when v_status = 'part_received' then ' · the rest is still due' else '' end,
    'requisitions', r.id, r.code);
  return v_status;
end;
$$;

-- Add the accepted goods of a received delivery to the inventory (Spares &
-- inventory). Lines: [{receipt_item_id, spare_id} | {receipt_item_id,
-- new_item: {name, sub_category_id}}]. Each line once.
create function public.add_receipt_to_inventory(p_org uuid, p_receipt uuid, p_lines jsonb)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  g public.goods_receipts;
  p public.purchase_orders;
  r public.requisitions;
  ln jsonb;
  it record;
  v_spare uuid;
  v_sub uuid;
  v_name text;
  v_done integer := 0;
  v_spare_label text;
begin
  if not private.handles_receipts(p_org) then
    raise exception 'Only the Procurement Executive (or Manager) adds goods to the inventory.' using errcode = '42501';
  end if;
  if not private.org_has_module(p_org, 'spares') then
    raise exception 'Switch on Spares & inventory first: received goods go into the inventory.' using errcode = '22023';
  end if;
  select * into g from public.goods_receipts where id = p_receipt and organization_id = p_org for update;
  if not found or g.status <> 'signed' then
    raise exception 'Mark the goods received first.' using errcode = '22023';
  end if;
  select * into p from public.purchase_orders where id = g.po_id;
  select * into r from public.requisitions where id = p.requisition_id;
  if jsonb_typeof(p_lines) is distinct from 'array' or jsonb_array_length(p_lines) = 0 then
    raise exception 'Choose where each item goes in the inventory.' using errcode = '22023';
  end if;

  for ln in select e from jsonb_array_elements(p_lines) e loop
    select gi.*, pi.description, pi.line_no, pi.unit, pi.unit_price, pi.requisition_item_id
      into it
    from public.goods_receipt_items gi join public.po_items pi on pi.id = gi.po_item_id
    where gi.receipt_id = p_receipt and gi.id::text = ln ->> 'receipt_item_id'
    for update of gi;
    if not found then
      raise exception 'That line isn''t on this receipt. Refresh the page.' using errcode = '22023';
    end if;
    if it.accepted_qty <= 0 then
      raise exception 'Line % (%): nothing was accepted.', it.line_no, it.description using errcode = '22023';
    end if;
    if it.stocked_at is not null then
      raise exception 'Line % (%): it is already in the inventory.', it.line_no, it.description using errcode = '22023';
    end if;

    v_spare := null;
    if nullif(ln ->> 'spare_id', '') is not null then
      select s.id into v_spare from public.spares s where s.organization_id = p_org and s.id::text = ln ->> 'spare_id';
      if v_spare is null then
        raise exception 'Line % (%): that inventory item isn''t in this organisation''s list.', it.line_no, it.description using errcode = '22023';
      end if;
    elsif jsonb_typeof(ln -> 'new_item') = 'object' then
      select s.id into v_sub from public.sub_categories s
      where s.organization_id = p_org and s.id::text = ln -> 'new_item' ->> 'sub_category_id';
      if v_sub is null then
        raise exception 'Line % (%): choose the category and sub-category.', it.line_no, it.description using errcode = '22023';
      end if;
      v_name := coalesce(nullif(left(trim(coalesce(ln -> 'new_item' ->> 'name', '')), 120), ''), left(it.description, 120));
      insert into public.spares (organization_id, name, sub_category_id, quantity, unit_cost, vendor_id, purchase_date)
      values (p_org, v_name, v_sub, 0, it.unit_price, p.vendor_id, least(g.received_on, private.org_today(p_org)))
      returning id into v_spare;
    else
      raise exception 'Line % (%): choose the inventory item, or add a new one.', it.line_no, it.description using errcode = '22023';
    end if;

    insert into public.stock_movements (organization_id, spare_id, change, reason, note)
    values (p_org, v_spare, it.accepted_qty::integer, 'received', left(g.code || ' · ' || p.code || ' · ' || r.code, 200));
    update public.goods_receipt_items set spare_id = v_spare, stocked_at = now(), stocked_by = (select auth.uid()) where id = it.id;
    update public.requisition_items set spare_id = v_spare where id = it.requisition_item_id and spare_id is null;

    select s.name || ' (' || s.code || ')' into v_spare_label from public.spares s where s.id = v_spare;
    perform private.log_requisition_event(p_org, r.id, 'stocked',
      'Added to the inventory: ' || trim(to_char(it.accepted_qty, 'FM999999990')) || ' ' || coalesce(it.unit, '') || ' ' ||
      it.description || ' as ' || v_spare_label, 'goods_receipts', g.id, null);
    v_done := v_done + 1;
  end loop;

  perform private.complete_if_issued(r.id);
  return v_done;
end;
$$;

-- ── 3. Store requests and Stock counts removed ─────────────────────────────
do $$
begin
  perform cron.unschedule(jobid) from cron.job where jobname = 'stock-count-reminders';
end;
$$;

do $$
declare
  f regprocedure;
begin
  for f in
    select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where (n.nspname = 'public' and p.proname in ('raise_material_request', 'issue_material_request', 'close_material_request',
                                                   'cancel_material_request', 'requisition_from_material_request',
                                                   'start_stock_count', 'save_stock_count', 'finish_stock_count'))
       or (n.nspname = 'private' and p.proname in ('remind_stock_counts', 'store_people', 'handles_store', 'can_see_material_request',
                                                   'material_request_before_insert', 'stock_count_before_insert'))
  loop
    execute 'drop function ' || f::text || ' cascade';
  end loop;
end;
$$;
drop table public.material_request_items;
drop table public.material_requests;
drop table public.stock_count_lines;
drop table public.stock_counts;

-- ── 4. The requisition's history ───────────────────────────────────────────
create table public.requisition_events (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  requisition_id uuid not null references public.requisitions (id) on delete cascade,
  at timestamptz not null default now(),
  actor_id uuid references public.profiles (id) on delete set null,
  kind text not null check (length(kind) between 1 and 40),
  summary text not null check (length(summary) between 1 and 600),
  amount numeric(14, 2),
  ref_table text check (ref_table in ('requisitions', 'approvals', 'quotations', 'purchase_orders', 'goods_receipts', 'requisition_issues')),
  ref_id uuid
);
create index requisition_events_req on public.requisition_events (requisition_id, at);
create index requisition_events_org_at on public.requisition_events (organization_id, at desc);
create index requisition_events_actor on public.requisition_events (actor_id);

comment on table public.requisition_events is
  'Every step of a requisition, in plain words (owner, 27-11-2026). Written only by the procurement functions and triggers.';

create function private.log_requisition_event(
  p_org uuid, p_req uuid, p_kind text, p_summary text, p_ref_table text, p_ref_id uuid, p_amount numeric)
returns void
language sql
security definer
set search_path = ''
as $$
  -- The clock, not the transaction start: several steps in one call stay in order.
  insert into public.requisition_events (organization_id, requisition_id, at, actor_id, kind, summary, amount, ref_table, ref_id)
  values (p_org, p_req, clock_timestamp(), (select auth.uid()), p_kind, left(p_summary, 600), p_amount, p_ref_table, p_ref_id);
$$;

-- Requisitions: created, sent, sent to the HOD, selected, withdrawn, completed.
create function private.requisition_event_trigger()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  q record;
begin
  if tg_op = 'INSERT' then
    perform private.log_requisition_event(new.organization_id, new.id, 'created',
      'Requisition created' || case when new.urgent then ' (urgent)' else '' end, 'requisitions', new.id, null);
    return new;
  end if;
  if new.status is distinct from old.status then
    if new.status = 'submitted' then
      perform private.log_requisition_event(new.organization_id, new.id, 'submitted',
        case when old.status = 'returned' then 'Changed and sent for approval again' else 'Sent for approval' end ||
        case when new.urgent then ' (urgent)' else '' end, 'requisitions', new.id, new.estimated_total);
    elsif new.status = 'selection_pending' and old.status = 'need_approved' then
      perform private.log_requisition_event(new.organization_id, new.id, 'sent_to_hod',
        'Quotations sent to the HOD to select one (' ||
        (select count(*) from public.quotations x where x.requisition_id = new.id and x.status = 'received') || ' received)',
        'requisitions', new.id, null);
    elsif new.status = 'completed' then
      perform private.log_requisition_event(new.organization_id, new.id, 'completed',
        'Completed: everything received has been issued', 'requisitions', new.id, null);
    elsif new.status = 'cancelled' then
      perform private.log_requisition_event(new.organization_id, new.id, 'withdrawn',
        'Withdrawn' || coalesce(': “' || new.closed_reason || '”', ''), 'requisitions', new.id, null);
    end if;
  end if;
  if new.chosen_quotation_id is not null and new.chosen_quotation_id is distinct from old.chosen_quotation_id then
    select x.code, x.total, v.name as vendor into q
    from public.quotations x join public.vendors v on v.id = x.vendor_id where x.id = new.chosen_quotation_id;
    perform private.log_requisition_event(new.organization_id, new.id, 'selected',
      'Selected ' || coalesce(q.vendor, 'a vendor') || ' (' || coalesce(q.code, '') || ')' ||
      coalesce(': “' || new.chosen_reason || '”', ''), 'quotations', new.chosen_quotation_id, q.total);
  end if;
  return new;
end;
$$;
create trigger requisitions_events after insert or update on public.requisitions
  for each row execute function private.requisition_event_trigger();

-- Approvals: each decision, with the remarks (the HOD, PM, Dean, Director,
-- Accounts on the PO). The HOD's selection is logged as "Selected …".
create function private.approval_event_trigger()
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
create trigger approvals_events after update of status on public.approvals
  for each row execute function private.approval_event_trigger();

-- Quotations: added, withdrawn.
create function private.quotation_event_trigger()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_vendor text;
begin
  select v.name into v_vendor from public.vendors v where v.id = new.vendor_id;
  if tg_op = 'INSERT' then
    perform private.log_requisition_event(new.organization_id, new.requisition_id, 'quotation_added',
      'Quotation ' || new.code || ' from ' || coalesce(v_vendor, 'a vendor') || ' added', 'quotations', new.id, null);
  elsif new.status = 'withdrawn' and old.status <> 'withdrawn' then
    perform private.log_requisition_event(new.organization_id, new.requisition_id, 'quotation_withdrawn',
      'Quotation ' || new.code || ' from ' || coalesce(v_vendor, 'a vendor') || ' withdrawn' ||
      coalesce(': “' || new.withdrawn_reason || '”', ''), 'quotations', new.id, null);
  end if;
  return new;
end;
$$;
create trigger quotations_events after insert or update of status on public.quotations
  for each row execute function private.quotation_event_trigger();

-- Purchase orders: generated, sent to Accounts, sent to the vendor,
-- acknowledged, cancelled (Accounts' decision comes from the approvals).
create function private.purchase_order_event_trigger()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    perform private.log_requisition_event(new.organization_id, new.requisition_id, 'po_created',
      'Purchase order ' || new.code || ' generated', 'purchase_orders', new.id, null);
    return new;
  end if;
  if new.status is not distinct from old.status then return new; end if;
  if new.status = 'pending_approval' then
    perform private.log_requisition_event(new.organization_id, new.requisition_id, 'po_submitted',
      'Purchase order ' || new.code || ' sent to Accounts for approval', 'purchase_orders', new.id, new.total);
  elsif new.status = 'approved' and not exists (
      select 1 from public.approvals a where a.entity_table = 'purchase_orders' and a.entity_id = new.id) then
    perform private.log_requisition_event(new.organization_id, new.requisition_id, 'po_approved',
      'Purchase order ' || new.code || ' approved (no approval step set)', 'purchase_orders', new.id, new.total);
  elsif new.status = 'issued' then
    perform private.log_requisition_event(new.organization_id, new.requisition_id, 'po_sent',
      'Purchase order ' || new.code || ' sent to the vendor' || coalesce(' (' || nullif(trim(new.sent_to), '') || ')', ''),
      'purchase_orders', new.id, new.total);
  elsif new.status = 'acknowledged' then
    perform private.log_requisition_event(new.organization_id, new.requisition_id, 'po_acknowledged',
      'The vendor acknowledged purchase order ' || new.code || coalesce(' (ref ' || new.acknowledgement_ref || ')', ''),
      'purchase_orders', new.id, null);
  elsif new.status = 'cancelled' then
    perform private.log_requisition_event(new.organization_id, new.requisition_id, 'po_cancelled',
      'Purchase order ' || new.code || ' cancelled' || coalesce(': “' || new.cancelled_reason || '”', ''),
      'purchase_orders', new.id, null);
  end if;
  return new;
end;
$$;
create trigger purchase_orders_events after insert or update of status on public.purchase_orders
  for each row execute function private.purchase_order_event_trigger();

-- Receipts: recorded, marked received (with the photo count), cancelled.
create function private.goods_receipt_event_trigger()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_req uuid;
  v_po text;
  v_photos integer;
  v_lines text;
begin
  select p.requisition_id, p.code into v_req, v_po from public.purchase_orders p where p.id = new.po_id;
  if v_req is null then return new; end if;
  if tg_op = 'INSERT' then
    perform private.log_requisition_event(new.organization_id, v_req, 'receipt_recorded',
      'Delivery ' || new.code || ' recorded against ' || v_po || ' (delivery note ' || coalesce(new.delivery_note_no, '—') || ')',
      'goods_receipts', new.id, null);
  elsif new.status = 'signed' and old.status = 'draft' then
    select count(*) into v_photos from public.procurement_files f
    where f.entity_table = 'goods_receipts' and f.entity_id = new.id and f.kind = 'photo' and f.removed_at is null;
    select string_agg(trim(to_char(gi.accepted_qty, 'FM999999990')) || ' accepted' ||
                      case when gi.rejected_qty > 0 then ', ' || trim(to_char(gi.rejected_qty, 'FM999999990')) || ' rejected' else '' end ||
                      ' · ' || pi.description, '; ' order by pi.line_no)
      into v_lines
    from public.goods_receipt_items gi join public.po_items pi on pi.id = gi.po_item_id
    where gi.receipt_id = new.id and gi.received_qty > 0;
    perform private.log_requisition_event(new.organization_id, v_req, 'received',
      'Marked received: ' || new.code || ' (' || coalesce(v_lines, 'nothing') || ')' ||
      case when v_photos > 0 then ', ' || v_photos || case when v_photos = 1 then ' photo' else ' photos' end else '' end,
      'goods_receipts', new.id, null);
  elsif new.status = 'cancelled' and old.status <> 'cancelled' then
    perform private.log_requisition_event(new.organization_id, v_req, 'receipt_cancelled',
      'Delivery ' || new.code || ' cancelled' || coalesce(': “' || new.cancelled_reason || '”', ''),
      'goods_receipts', new.id, null);
  end if;
  return new;
end;
$$;
create trigger goods_receipts_events after insert or update of status on public.goods_receipts
  for each row execute function private.goods_receipt_event_trigger();

-- Issuing: as before, only up to what is in the inventory; logged once per issue.
create or replace function public.issue_to_requester(p_org uuid, p_req uuid, p_lines jsonb, p_note text)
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
    raise exception 'Switch on Spares & inventory first: goods are issued from the inventory.' using errcode = '22023';
  end if;
  select * into r from public.requisitions where id = p_req and organization_id = p_org for update;
  if not found then
    raise exception 'That requisition no longer exists.' using errcode = '22023';
  end if;
  if r.status <> 'ordered' then
    raise exception 'Goods are issued once they have been received and added to the inventory.' using errcode = '22023';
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
    v_left := private.requisition_item_stocked(l.id) - l.issued_qty;
    if v_qty > v_left then
      raise exception 'Item % (%): only % in the inventory and not yet issued. Add received goods to the inventory first.',
        l.line_no, l.description, v_left using errcode = '22023';
    end if;
    if l.spare_id is null then
      raise exception 'Item % (%): it isn''t in the inventory yet.', l.line_no, l.description using errcode = '22023';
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

  perform private.log_requisition_event(p_org, r.id, 'issued',
    'Issued to ' || coalesce(private.person_name(r.requester_id), 'the requester') || ' (' || v_code || '): ' || v_given ||
    coalesce(' · “' || v_note || '”', ''), 'requisition_issues', v_issue, null);
  perform private.notify(p_org, r.requester_id, 'material_issued', 'Ready to collect: ' || r.code,
    left(v_given, 300), 'requisitions', r.id, r.code);
  perform private.complete_if_issued(r.id);
  return (select status from public.requisitions where id = p_req);
end;
$$;

drop function private.requisition_item_accepted(uuid);

-- The history of the requisitions that already exist (owner testing).
insert into public.requisition_events (organization_id, requisition_id, at, actor_id, kind, summary, amount, ref_table, ref_id)
select organization_id, id, created_at, requester_id, 'created', 'Requisition created' || case when urgent then ' (urgent)' else '' end,
       null, 'requisitions', id
from public.requisitions
union all
select organization_id, id, submitted_at, requester_id, 'submitted', 'Sent for approval', estimated_total, 'requisitions', id
from public.requisitions where submitted_at is not null
union all
select a.organization_id, case when a.entity_table = 'requisitions' then a.entity_id else p.requisition_id end, a.decided_at, a.decided_by,
       'approval_' || a.status,
       coalesce(private.person_name(a.decided_by), a.label) || ' (' || a.label || ') ' ||
       case a.status when 'approved' then 'approved ' else case when a.status = 'sent_back' then 'sent back ' else 'rejected ' end end ||
       case a.stage when 'need' then 'the need' when 'spend' then 'the purchase' when 'po' then 'purchase order ' || coalesce(p.code, '') else 'the selection' end ||
       coalesce(': “' || nullif(trim(a.remarks), '') || '”', ''),
       case when a.stage in ('spend', 'po') then a.amount end, 'approvals', a.id
from public.approvals a left join public.purchase_orders p on a.entity_table = 'purchase_orders' and p.id = a.entity_id
where a.decided_at is not null and a.status in ('approved', 'sent_back', 'rejected') and not (a.stage = 'selection' and a.status = 'approved')
union all
select x.organization_id, x.requisition_id, x.created_at, x.created_by, 'quotation_added',
       'Quotation ' || x.code || ' from ' || coalesce(v.name, 'a vendor') || ' added', null, 'quotations', x.id
from public.quotations x left join public.vendors v on v.id = x.vendor_id
union all
select r.organization_id, r.id, r.chosen_at, r.chosen_by, 'selected',
       'Selected ' || coalesce(v.name, 'a vendor') || ' (' || x.code || ')' || coalesce(': “' || r.chosen_reason || '”', ''), x.total, 'quotations', x.id
from public.requisitions r join public.quotations x on x.id = r.chosen_quotation_id left join public.vendors v on v.id = x.vendor_id
where r.chosen_at is not null
union all
select p.organization_id, p.requisition_id, p.created_at, p.created_by, 'po_created', 'Purchase order ' || p.code || ' generated', null, 'purchase_orders', p.id
from public.purchase_orders p
union all
select p.organization_id, p.requisition_id, p.issued_at, p.issued_by, 'po_sent',
       'Purchase order ' || p.code || ' sent to the vendor' || coalesce(' (' || nullif(trim(p.sent_to), '') || ')', ''), p.total, 'purchase_orders', p.id
from public.purchase_orders p where p.issued_at is not null
union all
select g.organization_id, p.requisition_id, g.created_at, g.created_by, 'receipt_recorded',
       'Delivery ' || g.code || ' recorded against ' || p.code, null, 'goods_receipts', g.id
from public.goods_receipts g join public.purchase_orders p on p.id = g.po_id
union all
select g.organization_id, p.requisition_id, g.signed_off_at, g.signed_off_by, 'received', 'Marked received: ' || g.code, null, 'goods_receipts', g.id
from public.goods_receipts g join public.purchase_orders p on p.id = g.po_id where g.signed_off_at is not null
union all
select i.organization_id, i.requisition_id, i.issued_at, i.issued_by, 'issued', 'Issued to the requester (' || i.code || ')', null, 'requisition_issues', i.id
from public.requisition_issues i;

-- Lines received before today were stocked by the old sign-off.
update public.goods_receipt_items gi set stocked_at = g.signed_off_at, stocked_by = g.signed_off_by
from public.goods_receipts g
where g.id = gi.receipt_id and g.status = 'signed' and gi.accepted_qty > 0 and gi.spare_id is not null and gi.stocked_at is null;

-- ── RLS and grants ─────────────────────────────────────────────────────────
alter table public.requisition_events enable row level security;
create policy "people involved read the history" on public.requisition_events for select to authenticated
  using (exists (select 1 from public.requisitions r where r.id = requisition_id
                 and private.can_see_requisition(r.organization_id, r.department_id, r.requester_id, r.id)));
revoke all on public.requisition_events from anon;
revoke insert, update, delete, truncate, trigger, references on public.requisition_events from authenticated;
grant select on public.requisition_events to authenticated;

revoke execute on function
  private.handles_procurement_lists(uuid),
  private.requisition_item_stocked(uuid),
  private.log_requisition_event(uuid, uuid, text, text, text, uuid, numeric),
  private.requisition_event_trigger(),
  private.approval_event_trigger(),
  private.quotation_event_trigger(),
  private.purchase_order_event_trigger(),
  private.goods_receipt_event_trigger()
from public, anon, authenticated;
revoke execute on function
  public.procurement_add_vendor(uuid, text, text, text, text),
  public.procurement_add_category(uuid, text),
  public.procurement_add_sub_category(uuid, uuid, text),
  public.add_receipt_to_inventory(uuid, uuid, jsonb)
from public, anon;
grant execute on function
  public.procurement_add_vendor(uuid, text, text, text, text),
  public.procurement_add_category(uuid, text),
  public.procurement_add_sub_category(uuid, uuid, text),
  public.add_receipt_to_inventory(uuid, uuid, jsonb)
to authenticated;
