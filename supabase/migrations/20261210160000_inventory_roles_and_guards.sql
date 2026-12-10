-- Inventory for the people in the procurement flow (owner, 10-12-2026): the
-- Procurement Manager and Executive, HOD (the role, or whoever heads a
-- department), Dean, Director and Accounts add, change and delete inventory
-- items and record stock, as Admins do. Technicians, faculty, housekeeping
-- and guests don't. Assets stay read-only for them (staff already read
-- assets); deploying a spare as an asset stays with Admins, because it adds
-- an asset.
--
-- And two safeguards from PMV REQ-2026-0002 (replacement tables were added
-- to the inventory as "Chair", so the last 2 tables could never be issued):
--   · a received line goes into the inventory item its requisition line
--     already uses;
--   · issuing checks that item's stock and says plainly what is missing.

-- ── Who keeps the inventory ─────────────────────────────────────────────────
create or replace function private.my_inventory_org_ids()
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select m.organization_id
  from public.memberships m
  join public.organizations o on o.id = m.organization_id
  where m.user_id = (select auth.uid())
    and o.status = 'active'
    and (private.request_org_id() is null or m.organization_id = private.request_org_id())
    and (
      m.roles && array['admin', 'procurement_manager', 'procurement_executive', 'hod', 'dean', 'director', 'accounts']::public.app_role[]
      or exists (select 1 from public.departments d where d.organization_id = m.organization_id and d.head_user_id = m.user_id)
    );
$$;
revoke execute on function private.my_inventory_org_ids() from public, anon;
grant execute on function private.my_inventory_org_ids() to authenticated;

drop policy "admins add spares" on public.spares;
drop policy "admins change spares" on public.spares;
drop policy "admins remove spares" on public.spares;
create policy "inventory keepers add spares" on public.spares for insert to authenticated
  with check (organization_id in (select private.my_inventory_org_ids()) and (select private.org_has_module(organization_id, 'spares')));
create policy "inventory keepers change spares" on public.spares for update to authenticated
  using (organization_id in (select private.my_inventory_org_ids()) and (select private.org_has_module(organization_id, 'spares')))
  with check (organization_id in (select private.my_inventory_org_ids()) and (select private.org_has_module(organization_id, 'spares')));
create policy "inventory keepers remove spares" on public.spares for delete to authenticated
  using (organization_id in (select private.my_inventory_org_ids()) and (select private.org_has_module(organization_id, 'spares')));

drop policy "admins record stock movements" on public.stock_movements;
create policy "inventory keepers record stock movements" on public.stock_movements for insert to authenticated
  with check (organization_id in (select private.my_inventory_org_ids()) and (select private.org_has_module(organization_id, 'spares')));

-- ── Safeguard 1: the requisition line's own inventory item ─────────────────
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
  v_linked uuid;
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

    -- The requisition line already has its inventory item (an earlier
    -- delivery): the rest of it goes there too, so it can be issued.
    select ri.spare_id into v_linked from public.requisition_items ri where ri.id = it.requisition_item_id;

    v_spare := null;
    if nullif(ln ->> 'spare_id', '') is not null then
      select s.id into v_spare from public.spares s where s.organization_id = p_org and s.id::text = ln ->> 'spare_id';
      if v_spare is null then
        raise exception 'Item % (%): that inventory item isn''t in this organisation''s list.', it.line_no, it.description using errcode = '22023';
      end if;
      if v_linked is not null and v_spare <> v_linked then
        raise exception 'Item % (%): it goes into %, the inventory item this request already uses.',
          it.line_no, it.description, (select s.name || ' (' || s.code || ')' from public.spares s where s.id = v_linked)
          using errcode = '22023';
      end if;
    elsif jsonb_typeof(ln -> 'new_item') = 'object' then
      if v_linked is not null then
        raise exception 'Item % (%): it goes into %, the inventory item this request already uses.',
          it.line_no, it.description, (select s.name || ' (' || s.code || ')' from public.spares s where s.id = v_linked)
          using errcode = '22023';
      end if;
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

-- ── Safeguard 2: issuing says what stock is missing ─────────────────────────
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
  v_stock record;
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
    -- What is really on the shelf in its inventory item (received goods can
    -- have gone into another item by mistake, or stock been taken out).
    select s.code, s.name, s.quantity into v_stock from public.spares s where s.id = l.spare_id;
    if v_stock.quantity < v_qty then
      raise exception 'Item % (%): % to issue, but % (%) has % in stock. Put the received goods into % first (on Spares & inventory), then issue.',
        l.line_no, l.description, private.qty_text(v_qty), v_stock.name, v_stock.code, private.qty_text(v_stock.quantity), v_stock.code
        using errcode = '22023';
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

-- ── Inventory categories: the keepers add them too ─────────────────────────
-- (Adding an inventory item may need a new category or sub-category: owner,
-- 10-12-2026, "everything an Admin can".) procurement_add_category and
-- procurement_add_sub_category check handles_procurement_lists; it now lets
-- the inventory keepers in. Adding a vendor keeps its own, narrower check.
create or replace function private.handles_procurement_lists(p_org uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select (p_org in (select private.my_org_ids_with_role(array['procurement_executive', 'procurement_manager', 'admin']::public.app_role[]))
          or p_org in (select private.my_inventory_org_ids()))
    and private.org_has_module(p_org, 'procurement');
$$;

create or replace function public.procurement_add_vendor(p_org uuid, p_name text, p_contact text, p_phone text, p_email text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
  v_name text := trim(coalesce(p_name, ''));
begin
  if not (p_org in (select private.my_org_ids_with_role(array['procurement_executive', 'procurement_manager', 'admin']::public.app_role[]))
          and private.org_has_module(p_org, 'procurement')) then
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
