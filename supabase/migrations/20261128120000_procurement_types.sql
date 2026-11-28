-- Procurement by type (owner, 28-11-2026), parts 1 and 2.
--
-- 1. A request is for goods or a service; each goods item is an asset (to be
--    installed and tracked) or a consumable (used up). Consumables and
--    services allow up to 2 decimals (150.5 L of diesel); assets are whole
--    units. The inventory's stock takes decimals too.
-- 2. An asset issued to the requester leaves the stock and waits, one unit
--    at a time, for the requester to register it: where it is, its serial
--    number and the sub-category's extra fields. Registering creates the
--    asset (owner: "the requester need to added the details of that asset").
--    This replaces the Executive choosing the room at issue (28-11).
--
-- Nothing is dropped: save_requisition gets a new form; the old one is
-- revoked.

-- ── Quantities as plain text: 5, 150.5 ────────────────────────────────────
create function private.qty_text(p numeric)
returns text
language sql
immutable
set search_path = ''
as $$
  select case when p is null then '' else trim(trailing '.' from trim(to_char(p, 'FM9999999990.99'))) end;
$$;

-- ── 1. Types ───────────────────────────────────────────────────────────────
alter table public.requisitions
  add column kind text not null default 'goods' check (kind in ('goods', 'service'));
alter table public.requisition_items
  add column item_type text not null default 'consumable' check (item_type in ('asset', 'consumable', 'service')),
  add column room_id uuid references public.rooms (id) on delete set null;
create index requisition_items_room on public.requisition_items (room_id);
create index requisitions_org_kind on public.requisitions (organization_id, kind);

comment on column public.requisitions.kind is 'goods (assets and consumables) or service (owner, 28-11-2026).';
comment on column public.requisition_items.item_type is
  'asset (installed and tracked; whole units; registered by the requester when issued), consumable (used up) or service.';
comment on column public.requisition_items.room_id is 'Service items: where the work is done (optional).';

-- What the existing (test) requests were.
update public.requisition_items ri set item_type = 'asset'
where exists (
  select 1 from public.po_items pi join public.goods_receipt_items gi on gi.po_item_id = pi.id
  where pi.requisition_item_id = ri.id and gi.is_equipment);

-- The item rule: assets in whole units, others up to 2 decimals; the type
-- matches the request (services in a service request, assets and
-- consumables in a goods request).
create or replace function private.requisition_item_whole()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_kind text;
begin
  select r.kind into v_kind from public.requisitions r where r.id = new.requisition_id;
  if (v_kind = 'service') <> (new.item_type = 'service') then
    raise exception 'Item %: %', new.line_no,
      case when v_kind = 'service' then 'a service request lists services.' else 'a goods request lists assets and consumables.' end
      using errcode = '22023';
  end if;
  if new.item_type = 'asset' and new.quantity <> trunc(new.quantity) then
    raise exception 'Item %: assets are counted in whole units.', new.line_no using errcode = '22023';
  end if;
  if new.quantity <> round(new.quantity, 2) then
    raise exception 'Item %: up to 2 decimals.', new.line_no using errcode = '22023';
  end if;
  if new.room_id is not null and not exists (select 1 from public.rooms rm where rm.id = new.room_id and rm.organization_id = new.organization_id) then
    raise exception 'Item %: choose a room of this organisation.', new.line_no using errcode = '22023';
  end if;
  return new;
end;
$$;

-- The stock in decimals (litres of diesel, metres of cable).
alter table public.spares
  alter column quantity type numeric(12, 2),
  alter column min_stock type numeric(12, 2);
alter table public.stock_movements
  alter column change type numeric(12, 2),
  alter column balance_after type numeric(12, 2),
  alter column counted type numeric(12, 2);
alter table public.requisition_issue_items alter column quantity type numeric(12, 3);

create or replace function private.stock_movement_before_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  q numeric;
begin
  new.created_by := auth.uid();
  new.created_at := now();
  new.note := nullif(trim(new.note), '');

  if new.change is not null and new.change <> round(new.change, 2) then
    raise exception 'Stock is kept to 2 decimals.' using errcode = '22023';
  end if;
  if new.counted is not null and new.counted <> round(new.counted, 2) then
    raise exception 'Stock is kept to 2 decimals.' using errcode = '22023';
  end if;

  if new.reason = 'opening' then
    if coalesce(current_setting('assetnxg.stock_opening', true), '') <> 'on' then
      raise exception 'Opening stock is set when the spare is added.' using errcode = '22023';
    end if;
    new.balance_after := new.change;
    new.counted := null;
    return new;
  end if;

  select s.quantity into q
  from public.spares s
  where s.id = new.spare_id and s.organization_id = new.organization_id
  for update;
  if not found then
    raise exception 'Choose a spare of this organisation.' using errcode = '23503';
  end if;

  if new.reason = 'adjusted' then
    if new.counted is null then
      raise exception 'Enter the quantity counted.' using errcode = '22023';
    end if;
    new.change := new.counted - q;
    if new.change = 0 then
      raise exception 'The stock is already %.', private.qty_text(q) using errcode = '22023';
    end if;
  else
    new.counted := null;
    if new.reason = 'received' and new.change <= 0 then
      raise exception 'Enter how many were received.' using errcode = '22023';
    elsif new.reason in ('issued', 'deployed') and new.change >= 0 then
      raise exception 'Enter how many were taken out.' using errcode = '22023';
    end if;
  end if;

  if new.reason = 'deployed' then
    if new.change <> -1 or new.asset_id is null then
      raise exception 'Deploy a spare with "Deploy as asset".' using errcode = '22023';
    end if;
  elsif new.asset_id is not null and not exists (
    select 1 from public.assets a where a.id = new.asset_id and a.organization_id = new.organization_id
  ) then
    raise exception 'Choose an asset of this organisation.' using errcode = '23503';
  end if;

  if q + new.change < 0 then
    raise exception 'Only % in stock.', private.qty_text(q) using errcode = '22023';
  end if;
  if q + new.change > 1000000 then
    raise exception 'That is more than the stock can hold (1,000,000).' using errcode = '22023';
  end if;

  new.balance_after := q + new.change;
  perform set_config('assetnxg.stock_move', 'on', true);
  update public.spares set quantity = new.balance_after where id = new.spare_id;
  perform set_config('assetnxg.stock_move', '', true);
  return new;
end;
$$;

-- Raise or change a requisition: goods or a service, each item's type and
-- (services) where the work is done.
create function public.save_requisition(
  p_org uuid, p_id uuid, p_kind text, p_title text, p_justification text, p_needed_by date, p_items jsonb)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_dept uuid;
  r public.requisitions;
  v_id uuid;
  it record;
  v_qty numeric;
  v_cost numeric;
  v_type text;
  v_room uuid;
  v_total numeric := 0;
  v_kind text := coalesce(nullif(p_kind, ''), 'goods');
begin
  if not private.org_has_module(p_org, 'procurement') then
    raise exception 'Procurement isn''t switched on for this organisation.' using errcode = '42501';
  end if;
  if not (p_org in (select private.my_staff_org_ids())) then
    raise exception 'Only staff raise requisitions.' using errcode = '42501';
  end if;
  if v_kind not in ('goods', 'service') then
    raise exception 'Choose goods or a service.' using errcode = '22023';
  end if;
  if length(trim(coalesce(p_title, ''))) not between 1 and 160 then
    raise exception 'Give it a short title (up to 160 characters).' using errcode = '22023';
  end if;
  if length(coalesce(p_justification, '')) > 2000 then
    raise exception 'Keep the reason under 2,000 characters.' using errcode = '22023';
  end if;
  if p_needed_by is not null and p_needed_by < private.org_today(p_org) then
    raise exception 'The "needed by" date has passed.' using errcode = '22023';
  end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'Add at least one item.' using errcode = '22023';
  end if;
  if jsonb_array_length(p_items) > 50 then
    raise exception 'Up to 50 items on one requisition.' using errcode = '22023';
  end if;

  if p_id is null then
    select m.department_id into v_dept from public.memberships m where m.organization_id = p_org and m.user_id = (select auth.uid());
    if v_dept is null then
      raise exception 'You aren''t in a department yet. Ask an Admin to add you to one.' using errcode = '22023';
    end if;
    insert into public.requisitions (organization_id, department_id, requester_id, kind, title, justification, needed_by)
    values (p_org, v_dept, (select auth.uid()), v_kind, trim(p_title), nullif(trim(coalesce(p_justification, '')), ''), p_needed_by)
    returning id into v_id;
  else
    select * into r from public.requisitions where id = p_id and organization_id = p_org for update;
    if not found or r.requester_id is distinct from (select auth.uid()) then
      raise exception 'Only the person who raised it can change it.' using errcode = '42501';
    end if;
    if r.status not in ('draft', 'returned') then
      raise exception 'It can''t be changed while it is with the approvers.' using errcode = '22023';
    end if;
    update public.requisitions
    set kind = v_kind, title = trim(p_title), justification = nullif(trim(coalesce(p_justification, '')), ''), needed_by = p_needed_by
    where id = p_id;
    delete from public.requisition_items where requisition_id = p_id;
    v_id := p_id;
  end if;

  for it in select e.value, e.ordinality from jsonb_array_elements(p_items) with ordinality e loop
    if length(trim(coalesce(it.value ->> 'description', ''))) not between 1 and 300 then
      raise exception 'Item %: say what is needed.', it.ordinality using errcode = '22023';
    end if;
    if coalesce(it.value ->> 'quantity', '') !~ '^\d{1,9}(\.\d{1,2})?$' or (it.value ->> 'quantity')::numeric <= 0 then
      raise exception 'Item %: enter how many (up to 2 decimals).', it.ordinality using errcode = '22023';
    end if;
    if coalesce(it.value ->> 'est_unit_cost', '0') !~ '^\d{1,12}(\.\d{1,2})?$' then
      raise exception 'Item %: enter the estimated cost per unit, or 0 if not known.', it.ordinality using errcode = '22023';
    end if;
    v_qty := (it.value ->> 'quantity')::numeric;
    v_cost := coalesce(nullif(it.value ->> 'est_unit_cost', ''), '0')::numeric;
    v_type := case when v_kind = 'service' then 'service' else coalesce(nullif(it.value ->> 'item_type', ''), 'consumable') end;
    if v_type not in ('asset', 'consumable', 'service') then
      raise exception 'Item %: choose asset or consumable.', it.ordinality using errcode = '22023';
    end if;
    v_room := null;
    if v_kind = 'service' and nullif(it.value ->> 'room_id', '') is not null then
      select rm.id into v_room from public.rooms rm where rm.organization_id = p_org and rm.id::text = it.value ->> 'room_id';
      if v_room is null then
        raise exception 'Item %: choose a room of this organisation.', it.ordinality using errcode = '22023';
      end if;
    end if;
    insert into public.requisition_items (organization_id, requisition_id, line_no, description, specs, quantity, unit, est_unit_cost,
                                          item_type, room_id)
    values (p_org, v_id, it.ordinality, trim(it.value ->> 'description'),
            nullif(trim(coalesce(it.value ->> 'specs', '')), ''), v_qty,
            coalesce(nullif(trim(coalesce(it.value ->> 'unit', '')), ''), case when v_kind = 'service' then 'job' else 'nos' end),
            v_cost, v_type, v_room);
    v_total := v_total + v_qty * v_cost;
  end loop;

  update public.requisitions set estimated_total = round(v_total, 2) where id = v_id;
  return v_id;
end;
$$;

revoke execute on function public.save_requisition(uuid, uuid, text, text, date, jsonb) from public, anon, authenticated;

-- ── Receiving and stocking: decimals, assets from the item type ────────────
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
  num text := '^\d{1,9}(\.\d{1,2})?$';
  v_asset boolean;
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
        raise exception 'Line %: enter the quantities as numbers (up to 2 decimals).', it.line_no using errcode = '22023';
      end if;
      v_rec := coalesce(nullif(ln ->> 'received', ''), '0')::numeric;
      v_acc := coalesce(nullif(ln ->> 'accepted', ''), '0')::numeric;
      v_rej := coalesce(nullif(ln ->> 'rejected', ''), '0')::numeric;
    end if;
    v_asset := exists (select 1 from public.requisition_items ri where ri.id = it.requisition_item_id and ri.item_type = 'asset');
    if v_asset and (v_rec <> trunc(v_rec) or v_acc <> trunc(v_acc) or v_rej <> trunc(v_rej)) then
      raise exception 'Line %: assets are counted in whole units.', it.line_no using errcode = '22023';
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
            v_asset, v_warranty)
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
    values (p_org, v_spare, it.accepted_qty, 'received', left(g.code || ' · ' || p.code || ' · ' || r.code, 200));
    update public.goods_receipt_items set spare_id = v_spare, stocked_at = now(), stocked_by = (select auth.uid()) where id = it.id;
    update public.requisition_items set spare_id = v_spare where id = it.requisition_item_id and spare_id is null;

    select s.name || ' (' || s.code || ')' into v_spare_label from public.spares s where s.id = v_spare;
    perform private.log_requisition_event(p_org, r.id, 'stocked',
      'Added to the inventory: ' || private.qty_text(it.accepted_qty) || ' ' || coalesce(it.unit, '') || ' ' ||
      it.description || ' as ' || v_spare_label, 'goods_receipts', g.id, null);
    v_done := v_done + 1;
  end loop;

  perform private.complete_if_issued(r.id);
  return v_done;
end;
$$;

create or replace function private.goods_receipt_event_trigger()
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
    select string_agg(private.qty_text(gi.accepted_qty) || ' accepted' ||
                      case when gi.rejected_qty > 0 then ', ' || private.qty_text(gi.rejected_qty) || ' rejected' else '' end ||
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

-- ── 2. Assets the requester registers ──────────────────────────────────────
create table public.issued_units (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  requisition_id uuid not null references public.requisitions (id) on delete cascade,
  issue_item_id uuid not null references public.requisition_issue_items (id) on delete cascade,
  requisition_item_id uuid not null references public.requisition_items (id) on delete cascade,
  spare_id uuid not null references public.spares (id) on delete restrict,
  requester_id uuid references public.profiles (id) on delete set null,
  asset_id uuid references public.assets (id) on delete set null,
  registered_at timestamptz,
  registered_by uuid references public.profiles (id) on delete set null,
  reminded_on date,
  created_at timestamptz not null default now()
);
create index issued_units_org_open on public.issued_units (organization_id) where registered_at is null;
create index issued_units_req on public.issued_units (requisition_id);
create index issued_units_requester on public.issued_units (requester_id) where registered_at is null;
create index issued_units_issue_item on public.issued_units (issue_item_id);
create index issued_units_req_item on public.issued_units (requisition_item_id);
create index issued_units_spare on public.issued_units (spare_id);
create index issued_units_asset on public.issued_units (asset_id);
create index issued_units_registered_by on public.issued_units (registered_by);

comment on table public.issued_units is
  'One row per asset unit issued to a requester, until they register it (where it is, serial number, details). Owner, 28-11-2026.';

alter table public.issued_units enable row level security;
create policy "the requester, procurement and Admins read issued units" on public.issued_units for select to authenticated
  using (
    requester_id = (select auth.uid())
    or organization_id in (select private.my_procurement_desk_org_ids())
    or organization_id in (select private.my_org_ids_with_role(array['admin']::public.app_role[]))
  );
revoke all on public.issued_units from anon;
revoke insert, update, delete, truncate, trigger, references on public.issued_units from authenticated;
grant select on public.issued_units to authenticated;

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
  v_qty numeric;
  v_left numeric;
  v_given text := '';
  v_note text := nullif(left(trim(coalesce(p_note, '')), 500), '');
  v_item public.requisition_issue_items;
  v_where text;
  v_units integer := 0;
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
    if coalesce(nullif(it.value ->> 'quantity', ''), '0') !~ '^\d{1,6}(\.\d{1,2})?$' then
      raise exception 'Item % (%): enter how many, as a number.', l.line_no, l.description using errcode = '22023';
    end if;
    v_qty := coalesce(nullif(it.value ->> 'quantity', ''), '0')::numeric;
    if l.item_type = 'asset' and v_qty <> trunc(v_qty) then
      raise exception 'Item % (%): assets are given in whole units.', l.line_no, l.description using errcode = '22023';
    end if;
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
    values (p_org, v_issue, l.id, l.spare_id, v_qty)
    returning * into v_item;
    v_where := '';
    if l.item_type = 'asset' then
      -- Each unit waits for the requester to say where it is and its details.
      insert into public.issued_units (organization_id, requisition_id, issue_item_id, requisition_item_id, spare_id, requester_id)
      select p_org, r.id, v_item.id, l.id, l.spare_id, r.requester_id from generate_series(1, v_qty::integer);
      v_units := v_units + v_qty::integer;
      v_where := ' (to register as ' || case when v_qty = 1 then 'an asset' else v_qty::integer || ' assets' end || ')';
    end if;
    update public.requisition_items set issued_qty = issued_qty + v_qty where id = l.id;
    v_given := v_given || case when v_given = '' then '' else ', ' end || private.qty_text(v_qty) || ' × ' || l.description || v_where;
  end loop;
  if v_issue is null then
    raise exception 'Enter how many you are giving on at least one item.' using errcode = '22023';
  end if;

  perform private.log_requisition_event(p_org, r.id, 'issued',
    'Issued to ' || coalesce(private.person_name(r.requester_id), 'the requester') || ' (' || v_code || '): ' || v_given ||
    coalesce(' · “' || v_note || '”', ''), 'requisition_issues', v_issue, null);
  perform private.notify(p_org, r.requester_id, 'material_issued', 'Ready to collect: ' || r.code,
    left(v_given, 300), 'requisitions', r.id, r.code);
  if v_units > 0 then
    perform private.notify(p_org, r.requester_id, 'procurement_task', 'Register the asset' || case when v_units = 1 then '' else 's' end || ': ' || r.code,
      'Say where ' || case when v_units = 1 then 'it is' else 'each one is' end || ', with its serial number and details.', 'requisitions', r.id, r.code);
  end if;
  perform private.complete_if_issued(r.id);
  return (select status from public.requisitions where id = p_req);
end;
$$;

-- The requester (or an Admin) registers one unit: it becomes an asset in the
-- room, with the inventory item's details and the extra fields entered.
create function public.register_issued_asset(
  p_org uuid, p_unit uuid, p_room uuid, p_name text, p_serial_no text, p_installed_on date, p_spec_values jsonb)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  u public.issued_units;
  s public.spares;
  r public.requisitions;
  rm record;
  a_id uuid;
  a_code text;
  v_today date := private.org_today(p_org);
  v_installed date := coalesce(p_installed_on, private.org_today(p_org));
  v_head uuid;
begin
  select * into u from public.issued_units where id = p_unit and organization_id = p_org for update;
  if not found then
    raise exception 'That asset isn''t waiting to be registered. Refresh the page.' using errcode = '22023';
  end if;
  if u.requester_id is distinct from (select auth.uid()) and not private.has_role(p_org, 'admin') then
    raise exception 'The person it was issued to (or an Admin) registers it.' using errcode = '42501';
  end if;
  if u.registered_at is not null then
    raise exception 'It has already been registered.' using errcode = '22023';
  end if;
  select rm2.id, rm2.name, rm2.code into rm from public.rooms rm2 where rm2.id = p_room and rm2.organization_id = p_org;
  if rm.id is null then
    raise exception 'Choose the room or area where it is.' using errcode = '22023';
  end if;
  select * into s from public.spares x where x.id = u.spare_id;
  if v_installed > v_today then
    raise exception 'The installation date can''t be in the future.' using errcode = '22023';
  end if;
  if s.purchase_date is not null and v_installed < s.purchase_date then
    raise exception 'The installation date can''t be before it arrived (%).', to_char(s.purchase_date, 'DD-MM-YYYY') using errcode = '22023';
  end if;
  select * into r from public.requisitions where id = u.requisition_id;

  begin
    insert into public.assets (
      organization_id, name, sub_category_id, room_id, manufacturer, model, serial_no, price,
      purchase_date, installation_date, purchased_from_id, spec_values, notes
    ) values (
      p_org, coalesce(nullif(left(trim(coalesce(p_name, '')), 120), ''), s.name), s.sub_category_id, rm.id, s.manufacturer, s.model,
      nullif(left(trim(coalesce(p_serial_no, '')), 80), ''), s.unit_cost, s.purchase_date, v_installed, s.vendor_id,
      coalesce(s.spec_values, '{}'::jsonb) || case when jsonb_typeof(p_spec_values) = 'object' then p_spec_values else '{}'::jsonb end,
      left('Bought on ' || r.code || ' and issued to ' || coalesce(private.person_name(u.requester_id), 'the requester') || ' (from ' || s.code || ').', 500)
    )
    returning id, code into a_id, a_code;
  exception when unique_violation then
    raise exception 'That serial number is already on another asset.' using errcode = '22023';
  end;

  update public.documents d set asset_ids = array_append(d.asset_ids, a_id)
  where d.organization_id = p_org and d.spare_ids @> array[s.id];
  if s.warranty_till is not null and s.warranty_till >= v_installed then
    insert into public.contracts (organization_id, kind, vendor_id, starts_on, ends_on, coverage, asset_ids)
    values (p_org, 'warranty', null, coalesce(s.purchase_date, v_installed), s.warranty_till,
            'Warranty from ' || r.code || ' (' || s.code || ').', array[a_id]);
  end if;
  update public.requisition_issue_items set asset_ids = array_append(asset_ids, a_id) where id = u.issue_item_id;
  update public.issued_units set asset_id = a_id, registered_at = now(), registered_by = (select auth.uid()) where id = u.id;

  perform private.log_requisition_event(p_org, r.id, 'asset_registered',
    'Registered as ' || a_code || ' in ' || rm.name || coalesce(' (' || rm.code || ')', '') ||
    coalesce(' · serial ' || nullif(trim(coalesce(p_serial_no, '')), ''), ''), 'requisitions', r.id, null);
  select d.head_user_id into v_head from public.departments d where d.id = r.department_id;
  if v_head is not null and v_head is distinct from (select auth.uid()) then
    perform private.notify(p_org, v_head, 'procurement_update', 'Asset registered: ' || a_code,
      s.name || ' · ' || rm.name || ' · ' || r.code, 'assets', a_id, a_code);
  end if;
  return a_code;
end;
$$;

-- Daily: remind the requester about assets not registered after 2 days.
create function private.remind_unregistered_assets()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  x record;
  n integer := 0;
begin
  for x in
    select u.organization_id, u.requester_id, u.requisition_id, r.code, count(*) as units
    from public.issued_units u
    join public.requisitions r on r.id = u.requisition_id
    join public.organizations o on o.id = u.organization_id and o.status = 'active'
    where u.registered_at is null and u.requester_id is not null
      and u.created_at < now() - interval '2 days'
      and (u.reminded_on is null or u.reminded_on < private.org_today(u.organization_id))
    group by u.organization_id, u.requester_id, u.requisition_id, r.code
  loop
    perform private.notify(x.organization_id, x.requester_id, 'procurement_task', 'Still to register: ' || x.code,
      x.units || case when x.units = 1 then ' asset is' else ' assets are' end || ' waiting for where ' ||
      case when x.units = 1 then 'it is' else 'they are' end || ' and the serial number.', 'requisitions', x.requisition_id, x.code);
    update public.issued_units set reminded_on = private.org_today(x.organization_id)
    where requisition_id = x.requisition_id and requester_id = x.requester_id and registered_at is null;
    n := n + 1;
  end loop;
  return n;
end;
$$;

select cron.schedule('asset-registration-reminders', '30 3 * * *', 'select private.remind_unregistered_assets()');

-- requisition_events may now point to an asset registration (the requisition).
-- (ref_table 'requisitions' is used, so the check is unchanged.)

revoke execute on function
  private.qty_text(numeric),
  private.remind_unregistered_assets()
from public, anon, authenticated;
grant execute on function private.qty_text(numeric) to authenticated;
revoke execute on function
  public.save_requisition(uuid, uuid, text, text, text, date, jsonb),
  public.register_issued_asset(uuid, uuid, uuid, text, text, date, jsonb)
from public, anon;
grant execute on function
  public.save_requisition(uuid, uuid, text, text, text, date, jsonb),
  public.register_issued_asset(uuid, uuid, uuid, text, text, date, jsonb)
to authenticated;
