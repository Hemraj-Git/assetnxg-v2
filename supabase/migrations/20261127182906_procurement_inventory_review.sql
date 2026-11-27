-- Procurement: into the inventory with extra fields, equipment, replacements
-- and the workflow review (owner, 27-11-2026, second round).
--
-- 1. Categories and sub-categories added from the procurement desk take a
--    description, and a sub-category its extra fields (the asset fields).
-- 2. A new inventory item takes the sub-category's extra field values and
--    the warranty from the receipt (required fields used to fail the step).
-- 3. Only ACCEPTED goods count as delivered, so the vendor can send
--    replacements for rejected ones (owner: "Replacements only").
-- 4. Equipment becomes an asset when it is issued, in the room the Executive
--    picks: no separate Admin step, no double counting (owner).
-- 5. Review fixes: the HOD (and everyone who can see the requisition) reads
--    the vendors' quotation files; task and update notifications; the
--    requester is told about the selection and a cancelled PO; approvers are
--    told when a withdrawal cancels their step; a daily reminder for overdue
--    deliveries; more steps in the history (quotation and PO changes, files).
--
-- Nothing is dropped: the two list functions get new forms (with a
-- description and the extra fields) and the old forms are no longer callable.

-- ── 0. Notification types ──────────────────────────────────────────────────
-- procurement_task: something for the Executive or Manager to do (counts as
-- "Assigned to me"). procurement_update: for information.
alter type public.notification_type add value if not exists 'procurement_task';
alter type public.notification_type add value if not exists 'procurement_update';

-- ── 1. Categories and sub-categories from the procurement desk ─────────────
-- The old forms (name only) are retired.
revoke execute on function public.procurement_add_category(uuid, text) from public, anon, authenticated;
revoke execute on function public.procurement_add_sub_category(uuid, uuid, text) from public, anon, authenticated;

create function public.procurement_add_category(p_org uuid, p_name text, p_description text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
  v_name text := regexp_replace(trim(coalesce(p_name, '')), '\s+', ' ', 'g');
  v_desc text := nullif(trim(coalesce(p_description, '')), '');
begin
  if not private.handles_procurement_lists(p_org) then
    raise exception 'Only the Procurement Executive, Manager or an Admin adds categories here.' using errcode = '42501';
  end if;
  if length(v_name) not between 1 and 60 then
    raise exception 'Enter the category''s name (up to 60 characters).' using errcode = '22023';
  end if;
  if length(coalesce(v_desc, '')) > 300 then
    raise exception 'Keep the description under 300 characters.' using errcode = '22023';
  end if;
  if exists (select 1 from public.categories c where c.organization_id = p_org and c.name = v_name::extensions.citext) then
    raise exception '% is already a category. Choose it there.', v_name using errcode = '23505';
  end if;
  insert into public.categories (organization_id, name, description) values (p_org, v_name, v_desc) returning id into v_id;
  return v_id;
end;
$$;

-- The SLA priority and checklists keep their defaults; an Admin sets them on
-- the Categories page (owner).
create function public.procurement_add_sub_category(
  p_org uuid, p_category uuid, p_name text, p_description text, p_asset_fields jsonb)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
  v_name text := regexp_replace(trim(coalesce(p_name, '')), '\s+', ' ', 'g');
  v_desc text := nullif(trim(coalesce(p_description, '')), '');
  v_fields jsonb := coalesce(p_asset_fields, '[]'::jsonb);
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
  if length(coalesce(v_desc, '')) > 300 then
    raise exception 'Keep the description under 300 characters.' using errcode = '22023';
  end if;
  if not private.valid_asset_fields(v_fields) then
    raise exception 'Check the extra fields: each needs a label (up to 60 characters, no two the same) and a type.' using errcode = '22023';
  end if;
  if exists (select 1 from public.sub_categories s where s.organization_id = p_org and s.category_id = p_category
             and s.name = v_name::extensions.citext) then
    raise exception '% is already in this category. Choose it there.', v_name using errcode = '23505';
  end if;
  insert into public.sub_categories (organization_id, category_id, name, description, asset_fields)
  values (p_org, p_category, v_name, v_desc, v_fields)
  returning id into v_id;
  return v_id;
end;
$$;

-- ── 2. Receiving: only accepted goods count as delivered ───────────────────
-- Lines are keyed by the PO line: {po_item_id, received, accepted, rejected,
-- condition, is_equipment, warranty_until}. What is still due is what has
-- not been ACCEPTED yet, so replacements for rejected goods can be recorded.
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
    if v_acc > it.quantity - it.received_quantity then
      raise exception 'Line %: more accepted than is still due (% of %).', it.line_no, it.quantity - it.received_quantity, it.quantity
        using errcode = '22023';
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

-- Mark a recorded delivery as received: the accepted quantities count
-- against the PO; the requester is told. Equipment is no longer sent to the
-- Admins to register: it becomes an asset when it is issued.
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
  v_status public.po_status;
  v_rejected numeric;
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
             where gi.receipt_id = p_id and gi.accepted_qty > pi.quantity - pi.received_quantity) then
    raise exception 'Some of it was accepted on another receipt meanwhile. Change the quantities.' using errcode = '22023';
  end if;

  update public.goods_receipts set status = 'signed', signed_off_at = now(), signed_off_by = (select auth.uid()) where id = p_id;
  update public.po_items pi set received_quantity = pi.received_quantity + gi.accepted_qty
  from public.goods_receipt_items gi where gi.receipt_id = p_id and gi.po_item_id = pi.id;
  v_status := case when exists (select 1 from public.po_items pi where pi.po_id = p.id and pi.received_quantity < pi.quantity)
                   then 'part_received' else 'received' end;
  update public.purchase_orders set status = v_status where id = p.id;
  select coalesce(sum(gi.rejected_qty), 0) into v_rejected from public.goods_receipt_items gi where gi.receipt_id = p_id;

  perform private.notify(p_org, r.requester_id, 'goods_received', 'Received: ' || r.code,
    r.title || ' · ' || g.code || ' · it will be issued to you' ||
    case when v_rejected > 0 then ' · replacements due for what was rejected'
         when v_status = 'part_received' then ' · the rest is still due' else '' end,
    'requisitions', r.id, r.code);
  return v_status;
end;
$$;

-- What was delivered so far now counts accepted goods only.
update public.po_items pi
set received_quantity = coalesce((
  select sum(gi.accepted_qty) from public.goods_receipt_items gi join public.goods_receipts g on g.id = gi.receipt_id
  where gi.po_item_id = pi.id and g.status = 'signed'), 0)
where pi.received_quantity > 0;
update public.purchase_orders p set status = 'part_received'
where p.status = 'received'
  and exists (select 1 from public.po_items pi where pi.po_id = p.id and pi.received_quantity < pi.quantity);

-- A PO can't be cancelled once a delivery has been marked received against
-- it; deliveries not yet marked received are cancelled with it.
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
  if exists (select 1 from public.goods_receipts g where g.po_id = p_po and g.status = 'signed') then
    raise exception 'Goods have been received against it, so it can''t be cancelled.' using errcode = '22023';
  end if;
  if v_reason is null then
    raise exception 'Say why it is cancelled.' using errcode = '22023';
  end if;
  update public.goods_receipts set status = 'cancelled', cancelled_reason = 'The purchase order was cancelled'
  where po_id = p_po and status = 'draft';
  update public.approvals set status = 'cancelled'
  where entity_table = 'purchase_orders' and entity_id = p_po and status in ('waiting', 'pending');
  update public.purchase_orders set status = 'cancelled', cancelled_at = now(), cancelled_reason = v_reason where id = p_po;
  update public.requisitions set status = 'approved' where id = p.requisition_id and status = 'ordered';
end;
$$;

-- ── 3. Into the inventory, with the extra fields ───────────────────────────
-- Lines: [{receipt_item_id, spare_id} | {receipt_item_id, new_item: {name,
-- sub_category_id, spec_values}}]. Each line once; lines left out stay
-- waiting. A new item takes the receipt line's warranty.
create or replace function public.add_receipt_to_inventory(p_org uuid, p_receipt uuid, p_lines jsonb)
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
  v_specs jsonb;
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
      raise exception 'That item isn''t on this receipt. Refresh the page.' using errcode = '22023';
    end if;
    if it.accepted_qty <= 0 then
      raise exception 'Item % (%): nothing was accepted.', it.line_no, it.description using errcode = '22023';
    end if;
    if it.stocked_at is not null then
      raise exception 'Item % (%): it is already in the inventory.', it.line_no, it.description using errcode = '22023';
    end if;

    v_spare := null;
    if nullif(ln ->> 'spare_id', '') is not null then
      select s.id into v_spare from public.spares s where s.organization_id = p_org and s.id::text = ln ->> 'spare_id';
      if v_spare is null then
        raise exception 'Item % (%): that inventory item isn''t in this organisation''s list.', it.line_no, it.description using errcode = '22023';
      end if;
    elsif jsonb_typeof(ln -> 'new_item') = 'object' then
      v_sub := null;
      select s.id into v_sub from public.sub_categories s
      where s.organization_id = p_org and s.id::text = ln -> 'new_item' ->> 'sub_category_id';
      if v_sub is null then
        raise exception 'Item % (%): choose the category and sub-category.', it.line_no, it.description using errcode = '22023';
      end if;
      v_name := coalesce(nullif(left(trim(coalesce(ln -> 'new_item' ->> 'name', '')), 120), ''), left(it.description, 120));
      v_specs := case when jsonb_typeof(ln -> 'new_item' -> 'spec_values') = 'object' then ln -> 'new_item' -> 'spec_values' else '{}'::jsonb end;
      begin
        insert into public.spares (organization_id, name, sub_category_id, quantity, unit_cost, vendor_id, purchase_date,
                                   warranty_till, spec_values)
        values (p_org, v_name, v_sub, 0, it.unit_price, p.vendor_id, least(g.received_on, private.org_today(p_org)),
                it.warranty_until, v_specs)
        returning id into v_spare;
      exception when invalid_parameter_value or check_violation then
        raise exception 'Item % (%): %', it.line_no, it.description, sqlerrm using errcode = '22023';
      end;
    else
      raise exception 'Item % (%): choose the inventory item, or add a new one.', it.line_no, it.description using errcode = '22023';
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

-- ── 4. Equipment becomes an asset when issued ──────────────────────────────
alter table public.requisition_issue_items add column asset_ids uuid[] not null default '{}';

-- A requisition line is equipment when a delivery of it was marked so.
create function private.requisition_item_is_equipment(p_item uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.goods_receipt_items gi
    join public.goods_receipts g on g.id = gi.receipt_id and g.status = 'signed'
    join public.po_items pi on pi.id = gi.po_item_id
    where pi.requisition_item_id = p_item and gi.is_equipment and gi.accepted_qty > 0);
$$;

-- One unit of an inventory item becomes an asset in a room (as deploy_spare
-- does, for the issuing step): the item's details, extra fields, documents
-- and a running warranty go with it; 1 leaves the stock.
create function private.spare_to_asset(
  p_org uuid, p_spare uuid, p_room uuid, p_serial_no text, p_installed date, p_note text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  s public.spares;
  a_id uuid;
  a_code text;
begin
  select * into s from public.spares x where x.id = p_spare and x.organization_id = p_org for update;
  insert into public.assets (
    organization_id, name, sub_category_id, room_id, manufacturer, model, serial_no, price,
    purchase_date, installation_date, purchased_from_id, spec_values, notes
  ) values (
    p_org, s.name, s.sub_category_id, p_room, s.manufacturer, s.model, nullif(trim(coalesce(p_serial_no, '')), ''), s.unit_cost,
    s.purchase_date, p_installed, s.vendor_id, s.spec_values, left(coalesce(p_note, 'From inventory item ' || s.code || '.'), 500)
  )
  returning id, code into a_id, a_code;

  insert into public.stock_movements (organization_id, spare_id, change, reason, asset_id, note)
  values (p_org, p_spare, -1, 'deployed', a_id, left('Became ' || a_code || coalesce(' · ' || p_note, ''), 200));

  update public.documents d
  set asset_ids = array_append(d.asset_ids, a_id)
  where d.organization_id = p_org and d.spare_ids @> array[p_spare];

  if s.warranty_till is not null and s.warranty_till >= p_installed then
    insert into public.contracts (organization_id, kind, vendor_id, starts_on, ends_on, coverage, asset_ids)
    values (p_org, 'warranty', null, coalesce(s.purchase_date, p_installed), s.warranty_till,
            'Warranty from inventory item ' || s.code || '.', array[a_id]);
  end if;
  return a_id;
end;
$$;

-- Issue to the requester. Lines: {requisition_item_id, quantity} and, for
-- equipment, {room_id, serials: [..], installed_on: 'YYYY-MM-DD'}: each unit
-- becomes an asset in that room.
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
  v_room record;
  v_installed date;
  v_purchase date;
  v_assets uuid[];
  v_codes text;
  v_today date := private.org_today(p_org);
  v_serial text;
  k integer;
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
      raise exception 'That item isn''t on this request. Refresh the page.' using errcode = '22023';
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

    v_assets := '{}';
    if private.requisition_item_is_equipment(l.id) then
      -- Equipment: each unit becomes an asset in the room chosen.
      select rm.id, rm.name, rm.code into v_room from public.rooms rm
      where rm.organization_id = p_org and rm.id::text = it.value ->> 'room_id';
      if v_room.id is null then
        raise exception 'Item % (%): choose the room or area where it goes. It becomes an asset there.', l.line_no, l.description
          using errcode = '22023';
      end if;
      if nullif(it.value ->> 'installed_on', '') is null then
        v_installed := v_today;
      elsif (it.value ->> 'installed_on') !~ '^\d{4}-\d{2}-\d{2}$' then
        raise exception 'Item % (%): the installation date is not a date.', l.line_no, l.description using errcode = '22023';
      else
        v_installed := (it.value ->> 'installed_on')::date;
      end if;
      select s.purchase_date into v_purchase from public.spares s where s.id = l.spare_id;
      if v_installed > v_today then
        raise exception 'Item % (%): the installation date can''t be in the future.', l.line_no, l.description using errcode = '22023';
      end if;
      if v_purchase is not null and v_installed < v_purchase then
        raise exception 'Item % (%): the installation date can''t be before the goods arrived (%).', l.line_no, l.description,
          to_char(v_purchase, 'DD-MM-YYYY') using errcode = '22023';
      end if;
      if jsonb_typeof(it.value -> 'serials') = 'array' and jsonb_array_length(it.value -> 'serials') > v_qty then
        raise exception 'Item % (%): more serial numbers than units.', l.line_no, l.description using errcode = '22023';
      end if;
      for k in 1 .. v_qty loop
        v_serial := case when jsonb_typeof(it.value -> 'serials') = 'array' then left(it.value -> 'serials' ->> (k - 1), 80) end;
        begin
          v_assets := v_assets || private.spare_to_asset(p_org, l.spare_id, v_room.id, v_serial, v_installed,
            v_code || ' · ' || r.code || ' · ' || coalesce(private.person_name(r.requester_id), 'requester'));
        exception when invalid_parameter_value or unique_violation then
          raise exception 'Item % (%): %', l.line_no, l.description, sqlerrm using errcode = '22023';
        end;
      end loop;
      select string_agg(a.code, ', ' order by a.code) into v_codes from public.assets a where a.id = any (v_assets);
    else
      begin
        insert into public.stock_movements (organization_id, spare_id, change, reason, note)
        values (p_org, l.spare_id, -v_qty, 'issued',
                left(v_code || ' · ' || r.code || ' · ' || coalesce(private.person_name(r.requester_id), 'requester'), 200));
      exception when invalid_parameter_value then
        raise exception 'Item % (%): %', l.line_no, l.description, sqlerrm using errcode = '22023';
      end;
    end if;

    insert into public.requisition_issue_items (organization_id, issue_id, requisition_item_id, spare_id, quantity, asset_ids)
    values (p_org, v_issue, l.id, l.spare_id, v_qty, v_assets);
    update public.requisition_items set issued_qty = issued_qty + v_qty where id = l.id;
    v_given := v_given || case when v_given = '' then '' else ', ' end || v_qty || ' × ' || l.description ||
      case when cardinality(v_assets) > 0 then ' as ' || v_codes || ' in ' || v_room.name || ' (' || v_room.code || ')' else '' end;
  end loop;
  if v_issue is null then
    raise exception 'Enter how many you are giving on at least one item.' using errcode = '22023';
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

-- ── 5. The vendors' quotation files, for everyone who sees the requisition ─
create function private.can_read_quotation_file(p_org uuid, p_table text, p_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p_table = 'quotations' and exists (
    select 1 from public.quotations q join public.requisitions r on r.id = q.requisition_id
    where q.id = p_id and q.organization_id = p_org
      and private.can_see_requisition(r.organization_id, r.department_id, r.requester_id, r.id));
$$;

create function private.can_read_procurement_path(p_path text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.procurement_files f
    where f.path = p_path and f.removed_at is null and f.entity_table = 'quotations'
      and private.can_read_quotation_file(f.organization_id, f.entity_table, f.entity_id));
$$;

create policy "people who see the requisition read its quotation files" on public.procurement_files
  for select to authenticated
  using (entity_table = 'quotations' and (select private.can_read_quotation_file(organization_id, entity_table, entity_id)));

create policy "people who see the requisition read its quotation files" on storage.objects
  for select to authenticated
  using (bucket_id = 'procurement' and (select private.can_read_procurement_path(name)));

-- ── 6. Notifications ───────────────────────────────────────────────────────
-- Tasks for procurement are procurement_task (they count as "Assigned to me").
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

-- Withdraw (the requester): the people whose step was waiting are told.
create or replace function public.cancel_requisition(p_org uuid, p_id uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  r public.requisitions;
  a public.approvals;
  v_user uuid;
  v_reason text := nullif(trim(coalesce(p_reason, '')), '');
begin
  select * into r from public.requisitions where id = p_id and organization_id = p_org for update;
  if not found or r.requester_id is distinct from (select auth.uid()) or not private.org_has_module(p_org, 'procurement') then
    raise exception 'Only the person who raised it can withdraw it.' using errcode = '42501';
  end if;
  if r.status not in ('draft', 'submitted', 'returned', 'need_approved', 'selection_pending') then
    raise exception 'It can''t be withdrawn now.' using errcode = '22023';
  end if;
  for a in select x.* from public.approvals x where x.entity_table = 'requisitions' and x.entity_id = p_id and x.status = 'pending' loop
    for v_user in select * from private.approval_deciders(a) loop
      perform private.notify(p_org, v_user, 'procurement_update', 'Withdrawn: ' || r.code,
        r.title || ' · no longer needs you' || coalesce(' · “' || v_reason || '”', ''), 'requisitions', r.id, r.code);
    end loop;
  end loop;
  update public.approvals set status = 'cancelled'
  where entity_table = 'requisitions' and entity_id = p_id and status in ('waiting', 'pending');
  update public.requisitions
  set status = 'cancelled', closed_at = now(), closed_reason = v_reason
  where id = p_id;
end;
$$;

-- Requisitions: as before, and the requester is told which quotation was
-- selected.
create or replace function private.requisition_event_trigger()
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
    if new.chosen_by is distinct from new.requester_id then
      perform private.notify(new.organization_id, new.requester_id, 'procurement_update', 'Vendor selected: ' || new.code,
        new.title || ' · ' || coalesce(q.vendor, 'a vendor') || ' · now with the approvers', 'requisitions', new.id, new.code);
    end if;
  end if;
  return new;
end;
$$;

-- Purchase orders: as before; a cancelled PO is told to the requester (and
-- to Accounts if it was waiting for them).
create or replace function private.purchase_order_event_trigger()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  r public.requisitions;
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
    select * into r from public.requisitions where id = new.requisition_id;
    perform private.notify(new.organization_id, r.requester_id, 'procurement_update', 'Order cancelled: ' || new.code,
      r.title || coalesce(' · “' || new.cancelled_reason || '”', '') || ' · a new order will be made', 'requisitions', r.id, r.code);
    if old.status = 'pending_approval' then
      perform private.notify_roles(new.organization_id, array['accounts']::public.app_role[], r.requester_id,
        'procurement_update', 'Cancelled: ' || new.code, 'It no longer needs your approval' ||
        coalesce(' · “' || new.cancelled_reason || '”', ''), 'purchase_orders', new.id, new.code);
    end if;
  end if;
  return new;
end;
$$;

-- ── 7. Overdue deliveries: a daily reminder ────────────────────────────────
alter table public.purchase_orders add column delivery_reminded_on date;

create function private.remind_overdue_deliveries()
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
    select x.id, x.organization_id, x.code, x.deliver_by, v.name as vendor, r.title,
           (select count(*) from public.po_items i where i.po_id = x.id and i.received_quantity < i.quantity) as lines_due
    from public.purchase_orders x
    join public.organizations o on o.id = x.organization_id and o.status = 'active'
    join public.requisitions r on r.id = x.requisition_id
    left join public.vendors v on v.id = x.vendor_id
    where x.status in ('issued', 'acknowledged', 'part_received')
      and x.deliver_by is not null and x.deliver_by < private.org_today(x.organization_id)
      and (x.delivery_reminded_on is null or x.delivery_reminded_on < private.org_today(x.organization_id))
      and private.org_has_module(x.organization_id, 'procurement')
    for update of x skip locked
  loop
    perform private.notify_roles(p.organization_id, array['procurement_executive', 'procurement_manager']::public.app_role[], null,
      'procurement_task', 'Delivery overdue: ' || p.code,
      coalesce(p.vendor, 'The vendor') || ' · was due ' || to_char(p.deliver_by, 'DD-MM-YYYY') || ' · ' ||
      p.lines_due || case when p.lines_due = 1 then ' item' else ' items' end || ' still due · ' || p.title,
      'purchase_orders', p.id, p.code);
    update public.purchase_orders set delivery_reminded_on = private.org_today(p.organization_id) where id = p.id;
    n := n + 1;
  end loop;
  return n;
end;
$$;

-- 09:00 IST.
select cron.schedule('delivery-reminders', '30 3 * * *', 'select private.remind_overdue_deliveries()');

-- ── 8. More steps in the history ───────────────────────────────────────────
-- A quotation's prices changed (not while it is first saved).
create function private.quotation_change_event_trigger()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_vendor text;
begin
  if old.created_at >= now() or new.total is not distinct from old.total or new.status <> 'received' then
    return new;
  end if;
  select v.name into v_vendor from public.vendors v where v.id = new.vendor_id;
  perform private.log_requisition_event(new.organization_id, new.requisition_id, 'quotation_changed',
    'Quotation ' || new.code || ' from ' || coalesce(v_vendor, 'a vendor') || ' changed: ₹' ||
    trim(to_char(old.total, 'FM999999999990.00')) || ' → ₹' || trim(to_char(new.total, 'FM999999999990.00')),
    'quotations', new.id, new.total);
  return new;
end;
$$;
create trigger quotations_change_events after update of total on public.quotations
  for each row execute function private.quotation_change_event_trigger();

-- A PO's delivery date, address, terms or notes changed.
create function private.purchase_order_change_event_trigger()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_what text[] := '{}';
begin
  if old.created_at >= now() then return new; end if;
  if new.deliver_by is distinct from old.deliver_by then
    v_what := v_what || ('deliver by ' || coalesce(to_char(new.deliver_by, 'DD-MM-YYYY'), 'not set'));
  end if;
  if new.delivery_address is distinct from old.delivery_address then v_what := v_what || 'the delivery address'::text; end if;
  if new.terms is distinct from old.terms then v_what := v_what || 'the terms'::text; end if;
  if new.notes is distinct from old.notes then v_what := v_what || 'the notes'::text; end if;
  if cardinality(v_what) = 0 then return new; end if;
  perform private.log_requisition_event(new.organization_id, new.requisition_id, 'po_changed',
    'Purchase order ' || new.code || ' changed: ' || array_to_string(v_what, ', '), 'purchase_orders', new.id, null);
  return new;
end;
$$;
create trigger purchase_orders_change_events after update of deliver_by, delivery_address, terms, notes on public.purchase_orders
  for each row execute function private.purchase_order_change_event_trigger();

-- Files and photos added.
create function private.procurement_file_event_trigger()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_req uuid;
  v_code text;
begin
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
    case new.kind when 'photo' then 'Photo of the goods' when 'quotation' then 'Quotation file'
                  when 'acknowledgement' then 'Acknowledgement' when 'delivery_note' then 'Delivery note'
                  when 'manual' then 'Manual' when 'warranty' then 'Warranty card' when 'invoice' then 'Bill'
                  else 'File' end ||
    ' added to ' || coalesce(v_code, 'the record') || ': ' || new.file_name, new.entity_table, new.entity_id, null);
  return new;
end;
$$;
create trigger procurement_files_events after insert on public.procurement_files
  for each row execute function private.procurement_file_event_trigger();

-- ── Grants ─────────────────────────────────────────────────────────────────
revoke execute on function
  private.requisition_item_is_equipment(uuid),
  private.spare_to_asset(uuid, uuid, uuid, text, date, text),
  private.can_read_quotation_file(uuid, text, uuid),
  private.can_read_procurement_path(text),
  private.remind_overdue_deliveries(),
  private.quotation_change_event_trigger(),
  private.purchase_order_change_event_trigger(),
  private.procurement_file_event_trigger()
from public, anon, authenticated;
-- The read policies call these as the signed-in user.
grant execute on function
  private.can_read_quotation_file(uuid, text, uuid),
  private.can_read_procurement_path(text)
to authenticated;
revoke execute on function
  public.procurement_add_category(uuid, text, text),
  public.procurement_add_sub_category(uuid, uuid, text, text, jsonb)
from public, anon;
grant execute on function
  public.procurement_add_category(uuid, text, text),
  public.procurement_add_sub_category(uuid, uuid, text, text, jsonb)
to authenticated;
