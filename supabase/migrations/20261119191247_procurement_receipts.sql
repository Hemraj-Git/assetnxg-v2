-- Procurement, slice 4 (06 §B 5.8, 5.9): goods receipt, files, stock and
-- registering equipment as assets.
--
-- A receipt (GRN) records, per purchase-order line, what arrived, what was
-- accepted and rejected, and its condition. The requester and the Building
-- Security Supervisor check it; the Procurement Executive signs it off.
-- Signing off adds the accepted quantities to the purchase order, adds
-- stock for spares, tells the requester, and tells the Admins which
-- equipment to register as assets (the asset form is filled from the
-- receipt; a warranty becomes a warranty contract). Files (delivery note,
-- manual, warranty card, quotations) go in a private bucket. Nothing here
-- deletes: drafts are cancelled, files are marked removed.

-- ── Files ──────────────────────────────────────────────────────────────────
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('procurement', 'procurement', false, 26214400, array['application/pdf', 'image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

-- Who works with procurement files: the procurement roles on the desk.
create function private.my_procurement_desk_org_ids()
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select o from private.my_org_ids_with_role(array[
    'procurement_manager', 'procurement_executive', 'accounts', 'director', 'dean',
    'quality_manager', 'store_incharge', 'security_supervisor']::public.app_role[]) o
  where private.org_has_module(o, 'procurement');
$$;

-- <organization id>/<table>/<record id>/<file>; no update or delete.
create policy "procurement roles upload procurement files" on storage.objects for insert to authenticated
  with check (
    bucket_id = 'procurement'
    and (storage.foldername(name))[1] in (select o::text from private.my_procurement_desk_org_ids() o)
  );
create policy "procurement roles read procurement files" on storage.objects for select to authenticated
  using (
    bucket_id = 'procurement'
    and (storage.foldername(name))[1] in (select o::text from private.my_procurement_desk_org_ids() o)
  );

create function private.procurement_file_ok(p_org uuid, p_path text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select split_part(p_path, '/', 1) = p_org::text
    and exists (
      select 1 from storage.objects o
      where o.bucket_id = 'procurement' and o.name = p_path and o.owner_id = (select auth.uid())::text
    );
$$;

create table public.procurement_files (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  entity_table text not null check (entity_table in ('quotations', 'purchase_orders', 'goods_receipts')),
  entity_id uuid not null,
  kind text not null check (kind in ('quotation', 'acknowledgement', 'delivery_note', 'manual', 'warranty', 'invoice', 'other')),
  path text not null unique,
  file_name text not null check (length(file_name) between 1 and 200),
  size_bytes integer not null check (size_bytes > 0),
  content_type text not null,
  uploaded_by uuid references public.profiles (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  removed_at timestamptz,
  removed_by uuid references public.profiles (id) on delete set null
);
create index procurement_files_entity on public.procurement_files (entity_table, entity_id);
create trigger procurement_files_audit after insert or update or delete on public.procurement_files
  for each row execute function private.audit_row();

create function public.attach_procurement_file(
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
     or p_kind not in ('quotation', 'acknowledgement', 'delivery_note', 'manual', 'warranty', 'invoice', 'other') then
    raise exception 'That file can''t be added here.' using errcode = '22023';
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

-- A file that shouldn't be there is marked removed (kept for the record).
create function public.remove_procurement_file(p_org uuid, p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  f public.procurement_files;
begin
  select * into f from public.procurement_files where id = p_id and organization_id = p_org for update;
  if not found or f.removed_at is not null then
    raise exception 'That file was already removed.' using errcode = '22023';
  end if;
  if f.uploaded_by is distinct from (select auth.uid()) and not private.handles_quotations(p_org) then
    raise exception 'Only the person who added it, or the Procurement Executive or Manager, removes it.' using errcode = '42501';
  end if;
  update public.procurement_files set removed_at = now(), removed_by = (select auth.uid()) where id = p_id;
end;
$$;

-- ── Goods receipts (FL6) ───────────────────────────────────────────────────
create table public.goods_receipts (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  code text not null default '',
  po_id uuid not null references public.purchase_orders (id),
  status text not null default 'draft' check (status in ('draft', 'signed', 'cancelled')),
  received_on date not null,
  delivery_note_no text check (length(delivery_note_no) <= 80),
  notes text check (length(notes) <= 2000),
  requester_checked_at timestamptz,
  requester_checked_by uuid references public.profiles (id) on delete set null,
  requester_ok boolean,
  requester_remarks text check (length(requester_remarks) <= 1000),
  security_checked_at timestamptz,
  security_checked_by uuid references public.profiles (id) on delete set null,
  security_ok boolean,
  security_remarks text check (length(security_remarks) <= 1000),
  signed_off_at timestamptz,
  signed_off_by uuid references public.profiles (id) on delete set null,
  cancelled_reason text check (length(cancelled_reason) <= 300),
  created_by uuid references public.profiles (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, code)
);
create index goods_receipts_po on public.goods_receipts (po_id);

create table public.goods_receipt_items (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  receipt_id uuid not null references public.goods_receipts (id) on delete cascade,
  po_item_id uuid not null references public.po_items (id),
  received_qty numeric(12, 3) not null default 0 check (received_qty >= 0),
  accepted_qty numeric(12, 3) not null default 0 check (accepted_qty >= 0),
  rejected_qty numeric(12, 3) not null default 0 check (rejected_qty >= 0),
  condition text check (length(condition) <= 500),
  is_equipment boolean not null default false,
  warranty_until date,
  asset_ids uuid[] not null default '{}',
  unique (receipt_id, po_item_id),
  constraint goods_receipt_items_adds_up check (accepted_qty + rejected_qty = received_qty)
);

create function private.goods_receipt_before_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.code := private.make_number(
    new.organization_id, 'goods_receipt',
    coalesce(nullif(trim((select s.number_prefixes ->> 'goods_receipt' from public.procurement_settings s
                          where s.organization_id = new.organization_id)), ''), 'GRN'),
    true);
  return new;
end;
$$;
create trigger goods_receipts_before_insert before insert on public.goods_receipts
  for each row execute function private.goods_receipt_before_insert();
create trigger goods_receipts_updated_at before update on public.goods_receipts
  for each row execute function private.set_updated_at();
create trigger goods_receipts_audit after insert or update or delete on public.goods_receipts
  for each row execute function private.audit_row();
create trigger goods_receipt_items_audit after insert or update or delete on public.goods_receipt_items
  for each row execute function private.audit_row();

-- Who records receipts: the Executive, the Manager, the Store In-charge and
-- the Building Security Supervisor.
create function private.handles_receipts(p_org uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p_org in (select private.my_org_ids_with_role(array[
           'procurement_executive', 'procurement_manager', 'store_incharge', 'security_supervisor']::public.app_role[]))
    and private.org_has_module(p_org, 'procurement');
$$;

-- Record (or change) a draft receipt. Lines are keyed by the PO line.
create function public.save_goods_receipt(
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
  v_spare uuid;
  v_warranty date;
  num text := '^\d{1,9}(\.\d{1,3})?$';
begin
  if not private.handles_receipts(p_org) then
    raise exception 'Only the Procurement Executive or Manager, the Store In-charge or the Security Supervisor records receipts.' using errcode = '42501';
  end if;
  select * into p from public.purchase_orders where id = p_po and organization_id = p_org for update;
  if not found or p.status not in ('issued', 'acknowledged', 'part_received') then
    raise exception 'Goods are received against an issued purchase order.' using errcode = '22023';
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
    set received_on = p_received_on, delivery_note_no = trim(p_delivery_note_no), notes = nullif(trim(coalesce(p_notes, '')), ''),
        -- A change means the checks are done again.
        requester_checked_at = null, requester_checked_by = null, requester_ok = null, requester_remarks = null,
        security_checked_at = null, security_checked_by = null, security_ok = null, security_remarks = null
    where id = p_id;
    v_id := p_id;
  end if;

  for it in
    select pi.*, ri.spare_id from public.po_items pi
    left join public.requisition_items ri on ri.id = pi.requisition_item_id
    where pi.po_id = p_po order by pi.line_no
  loop
    ln := null;
    select e into ln from jsonb_array_elements(p_lines) e where e ->> 'po_item_id' = it.id::text limit 1;
    if ln is null then
      v_rec := 0; v_acc := 0; v_rej := 0;
    else
      if coalesce(nullif(ln ->> 'received', ''), '0') !~ num or coalesce(nullif(ln ->> 'accepted', ''), '0') !~ num
         or coalesce(nullif(ln ->> 'rejected', ''), '0') !~ num then
        raise exception 'Line %: quantities are numbers.', it.line_no using errcode = '22023';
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
    if it.spare_id is not null and v_acc <> trunc(v_acc) then
      raise exception 'Line %: a spare is counted in whole units.', it.line_no using errcode = '22023';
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
    insert into public.goods_receipt_items (organization_id, receipt_id, po_item_id, received_qty, accepted_qty, rejected_qty, condition, is_equipment, warranty_until)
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

-- The requester's or the Security Supervisor's check (FL6).
create function public.check_goods_receipt(p_org uuid, p_id uuid, p_as text, p_ok boolean, p_remarks text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  g public.goods_receipts;
  v_requester uuid;
  v_remarks text := nullif(trim(coalesce(p_remarks, '')), '');
begin
  select * into g from public.goods_receipts where id = p_id and organization_id = p_org for update;
  if not found or g.status <> 'draft' or not private.org_has_module(p_org, 'procurement') then
    raise exception 'Only a draft receipt is checked.' using errcode = '22023';
  end if;
  if not coalesce(p_ok, false) and v_remarks is null then
    raise exception 'Say what is wrong.' using errcode = '22023';
  end if;
  if length(coalesce(v_remarks, '')) > 1000 then
    raise exception 'Keep the remarks under 1,000 characters.' using errcode = '22023';
  end if;
  if p_as = 'requester' then
    select r.requester_id into v_requester
    from public.purchase_orders p join public.requisitions r on r.id = p.requisition_id where p.id = g.po_id;
    if v_requester is distinct from (select auth.uid()) then
      raise exception 'Only the person who asked for it checks it as the requester.' using errcode = '42501';
    end if;
    update public.goods_receipts
    set requester_checked_at = now(), requester_checked_by = (select auth.uid()), requester_ok = coalesce(p_ok, false), requester_remarks = v_remarks
    where id = p_id;
  elsif p_as = 'security' then
    if not private.has_role(p_org, 'security_supervisor') then
      raise exception 'Only the Building Security Supervisor checks it for security.' using errcode = '42501';
    end if;
    update public.goods_receipts
    set security_checked_at = now(), security_checked_by = (select auth.uid()), security_ok = coalesce(p_ok, false), security_remarks = v_remarks
    where id = p_id;
  else
    raise exception 'Check as the requester or the Security Supervisor.' using errcode = '22023';
  end if;
end;
$$;

-- The Executive signs it off: quantities, stock, the requester and the
-- Admins (equipment to register) follow.
create function public.sign_off_goods_receipt(p_org uuid, p_id uuid)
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
  if not private.handles_quotations(p_org) then
    raise exception 'Only the Procurement Executive or Manager signs off a receipt.' using errcode = '42501';
  end if;
  select * into g from public.goods_receipts where id = p_id and organization_id = p_org for update;
  if not found or g.status <> 'draft' then
    raise exception 'It has already been signed off or cancelled.' using errcode = '22023';
  end if;
  select * into p from public.purchase_orders where id = g.po_id for update;
  select * into r from public.requisitions where id = p.requisition_id;
  -- The three checks (5.8): the requester (while they are still here) and
  -- the Security Supervisor (when the client has one) before the Executive.
  if g.requester_checked_at is null and private.is_staff_member(p_org, r.requester_id) then
    raise exception 'The requester hasn''t checked it yet.' using errcode = '22023';
  end if;
  if g.security_checked_at is null and exists (
       select 1 from public.memberships m where m.organization_id = p_org and 'security_supervisor' = any (m.roles)
         and private.is_staff_member(p_org, m.user_id)) then
    raise exception 'The Building Security Supervisor hasn''t checked it yet.' using errcode = '22023';
  end if;
  -- Quantities may have been received meanwhile on another receipt.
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
    select gi.*, pi.description, ri.spare_id from public.goods_receipt_items gi
    join public.po_items pi on pi.id = gi.po_item_id
    left join public.requisition_items ri on ri.id = pi.requisition_item_id
    where gi.receipt_id = p_id and gi.accepted_qty > 0
  loop
    if it.spare_id is not null then
      insert into public.stock_movements (organization_id, spare_id, change, reason, note)
      values (p_org, it.spare_id, it.accepted_qty::integer, 'received', g.code || ' · ' || p.code);
    end if;
    if it.is_equipment then
      for v_user in select * from private.org_admin_ids(p_org) loop
        perform private.notify(p_org, v_user, 'asset_to_register', 'Register as an asset: ' || it.description,
          trim(to_char(it.accepted_qty, 'FM999999990.###')) || ' received on ' || g.code || ' (' || p.code || ')',
          'goods_receipt_items', it.id, g.code);
      end loop;
    end if;
  end loop;

  perform private.notify(p_org, r.requester_id, 'goods_received', 'Received: ' || r.code,
    r.title || ' · ' || g.code || case when v_status = 'part_received' then ' · the rest is still due' else '' end,
    'requisitions', r.id, r.code);
  return v_status;
end;
$$;

create function public.cancel_goods_receipt(p_org uuid, p_id uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  g public.goods_receipts;
begin
  if not private.handles_receipts(p_org) then
    raise exception 'Only the people who record receipts cancel them.' using errcode = '42501';
  end if;
  select * into g from public.goods_receipts where id = p_id and organization_id = p_org for update;
  if not found or g.status <> 'draft' then
    raise exception 'Only a draft receipt can be cancelled.' using errcode = '22023';
  end if;
  if length(trim(coalesce(p_reason, ''))) = 0 then
    raise exception 'Say why it is cancelled.' using errcode = '22023';
  end if;
  update public.goods_receipts set status = 'cancelled', cancelled_reason = left(trim(p_reason), 300) where id = p_id;
end;
$$;

-- ── Equipment → asset (Admins) ─────────────────────────────────────────────
-- What the asset form is filled with, for an Admin (who can't read
-- requisitions themselves).
create function public.receipt_line_for_asset(p_org uuid, p_line uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select case when private.has_role(p_org, 'admin') and private.org_has_module(p_org, 'procurement') then (
    select jsonb_build_object(
      'description', pi.description, 'specs', pi.specs, 'unit_price', pi.unit_price,
      'received_on', g.received_on, 'vendor_id', p.vendor_id, 'warranty_until', gi.warranty_until,
      'po_code', p.code, 'grn_code', g.code,
      'remaining', (gi.accepted_qty - cardinality(gi.asset_ids))::integer)
    from public.goods_receipt_items gi
    join public.goods_receipts g on g.id = gi.receipt_id
    join public.po_items pi on pi.id = gi.po_item_id
    join public.purchase_orders p on p.id = g.po_id
    where gi.id = p_line and gi.organization_id = p_org and g.status = 'signed' and gi.is_equipment and gi.accepted_qty > 0)
  end;
$$;

-- The asset made from it: linked, and its warranty recorded as a contract.
create function public.link_receipt_asset(p_org uuid, p_line uuid, p_asset uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  gi public.goods_receipt_items;
  g public.goods_receipts;
  p public.purchase_orders;
begin
  if not private.has_role(p_org, 'admin') or not private.org_has_module(p_org, 'procurement') then
    raise exception 'Only Admins register assets.' using errcode = '42501';
  end if;
  select * into gi from public.goods_receipt_items where id = p_line and organization_id = p_org for update;
  if not found or not gi.is_equipment then
    raise exception 'That receipt line is not equipment to register.' using errcode = '22023';
  end if;
  select * into g from public.goods_receipts where id = gi.receipt_id;
  if g.status <> 'signed' then
    raise exception 'The receipt isn''t signed off yet.' using errcode = '22023';
  end if;
  if cardinality(gi.asset_ids) >= gi.accepted_qty then
    raise exception 'Everything on this line is already registered.' using errcode = '22023';
  end if;
  if p_asset = any (gi.asset_ids) or not exists (select 1 from public.assets a where a.id = p_asset and a.organization_id = p_org) then
    raise exception 'That asset can''t be linked.' using errcode = '22023';
  end if;
  update public.goods_receipt_items set asset_ids = asset_ids || p_asset where id = p_line;

  select * into p from public.purchase_orders where id = g.po_id;
  if gi.warranty_until is not null and not exists (
       select 1 from public.contracts c
       where c.organization_id = p_org and p_asset = any (c.asset_ids) and c.kind in ('warranty', 'extended_warranty')
         and c.starts_on <= gi.warranty_until and c.ends_on >= g.received_on) then
    insert into public.contracts (organization_id, kind, vendor_id, contract_no, starts_on, ends_on, coverage, asset_ids)
    values (p_org, 'warranty', p.vendor_id, p.code, g.received_on, gi.warranty_until, 'From ' || g.code, array[p_asset]);
  end if;
end;
$$;

-- ── RLS and grants ─────────────────────────────────────────────────────────
alter table public.procurement_files enable row level security;
alter table public.goods_receipts enable row level security;
alter table public.goods_receipt_items enable row level security;

create policy "procurement roles read procurement files list" on public.procurement_files for select to authenticated
  using (organization_id in (select private.my_procurement_desk_org_ids()));
create policy "people involved read goods receipts" on public.goods_receipts for select to authenticated
  using (exists (select 1 from public.purchase_orders p join public.requisitions r on r.id = p.requisition_id
                 where p.id = po_id and private.can_see_requisition(r.organization_id, r.department_id, r.requester_id, r.id)));
create policy "people involved read goods receipt lines" on public.goods_receipt_items for select to authenticated
  using (exists (select 1 from public.goods_receipts g join public.purchase_orders p on p.id = g.po_id
                 join public.requisitions r on r.id = p.requisition_id
                 where g.id = receipt_id and private.can_see_requisition(r.organization_id, r.department_id, r.requester_id, r.id)));

revoke all on public.procurement_files, public.goods_receipts, public.goods_receipt_items from anon;
revoke insert, update, delete, truncate, trigger, references on public.procurement_files, public.goods_receipts, public.goods_receipt_items from authenticated;

revoke execute on function
  private.goods_receipt_before_insert(),
  private.procurement_file_ok(uuid, text)
from public, anon, authenticated;
revoke execute on function
  public.attach_procurement_file(uuid, text, uuid, text, text, text, integer, text),
  public.remove_procurement_file(uuid, uuid),
  public.save_goods_receipt(uuid, uuid, uuid, date, text, text, jsonb),
  public.check_goods_receipt(uuid, uuid, text, boolean, text),
  public.sign_off_goods_receipt(uuid, uuid),
  public.cancel_goods_receipt(uuid, uuid, text),
  public.receipt_line_for_asset(uuid, uuid),
  public.link_receipt_asset(uuid, uuid, uuid)
from public, anon;
grant execute on function
  public.attach_procurement_file(uuid, text, uuid, text, text, text, integer, text),
  public.remove_procurement_file(uuid, uuid),
  public.save_goods_receipt(uuid, uuid, uuid, date, text, text, jsonb),
  public.check_goods_receipt(uuid, uuid, text, boolean, text),
  public.sign_off_goods_receipt(uuid, uuid),
  public.cancel_goods_receipt(uuid, uuid, text),
  public.receipt_line_for_asset(uuid, uuid),
  public.link_receipt_asset(uuid, uuid, uuid)
to authenticated;
