-- Procurement, slice 3 (06 §B 5.7): purchase orders and the vendor's
-- acknowledgement.
--
-- The Procurement Executive or Manager raises a purchase order from an
-- approved requisition: it copies the chosen quotation (vendor, items,
-- prices) and the client's standard terms and delivery address. Issuing it
-- marks the requisition ordered and tells the requester and the PO copy
-- recipients (setting). Until a mail provider is set up the app doesn't
-- email the vendor; the person issuing records who it was sent to. Nothing
-- here deletes: a purchase order that won't go ahead is cancelled.

create type public.po_status as enum ('draft', 'issued', 'acknowledged', 'part_received', 'received', 'closed', 'cancelled');

alter table public.procurement_settings
  add column po_terms text check (length(po_terms) <= 5000),
  add column po_delivery_address text check (length(po_delivery_address) <= 500);
grant update (po_terms, po_delivery_address) on public.procurement_settings to authenticated;

create table public.purchase_orders (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  code text not null default '',
  requisition_id uuid not null references public.requisitions (id),
  quotation_id uuid not null references public.quotations (id),
  vendor_id uuid not null references public.vendors (id),
  status public.po_status not null default 'draft',
  deliver_by date,
  delivery_address text check (length(delivery_address) <= 500),
  terms text check (length(terms) <= 5000),
  notes text check (length(notes) <= 2000),
  subtotal numeric(14, 2) not null default 0,
  tax numeric(14, 2) not null default 0,
  total numeric(14, 2) not null default 0,
  issued_at timestamptz,
  issued_by uuid references public.profiles (id) on delete set null,
  sent_to text check (length(sent_to) <= 300),
  acknowledged_on date,
  acknowledgement_ref text check (length(acknowledgement_ref) <= 120),
  acknowledgement_recorded_by uuid references public.profiles (id) on delete set null,
  cancelled_at timestamptz,
  cancelled_reason text check (length(cancelled_reason) <= 300),
  created_by uuid references public.profiles (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, code)
);
-- One purchase order going ahead per requisition.
create unique index purchase_orders_one_per_requisition on public.purchase_orders (requisition_id) where status <> 'cancelled';
create index purchase_orders_org_status on public.purchase_orders (organization_id, status);

create table public.po_items (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  po_id uuid not null references public.purchase_orders (id) on delete cascade,
  requisition_item_id uuid references public.requisition_items (id) on delete set null,
  line_no integer not null,
  description text not null,
  specs text,
  quantity numeric(12, 3) not null check (quantity > 0),
  unit text not null,
  unit_price numeric(14, 2) not null check (unit_price >= 0),
  tax_percent numeric(5, 2) not null default 0,
  line_total numeric(14, 2) not null default 0,
  received_quantity numeric(12, 3) not null default 0 check (received_quantity >= 0),
  unique (po_id, line_no)
);

create function private.purchase_order_before_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  r public.requisitions;
begin
  -- A purchase order only after every approval (06 §B "a trigger refuses a PO before that").
  select * into r from public.requisitions where id = new.requisition_id;
  if r.organization_id is distinct from new.organization_id or r.status <> 'approved' or r.chosen_quotation_id is distinct from new.quotation_id then
    raise exception 'A purchase order is raised once the spend is approved, from the chosen quotation.' using errcode = '22023';
  end if;
  new.code := private.make_number(
    new.organization_id, 'purchase_order',
    coalesce(nullif(trim((select s.number_prefixes ->> 'purchase_order' from public.procurement_settings s
                          where s.organization_id = new.organization_id)), ''), 'PO'),
    true);
  return new;
end;
$$;
create trigger purchase_orders_before_insert before insert on public.purchase_orders
  for each row execute function private.purchase_order_before_insert();
create trigger purchase_orders_updated_at before update on public.purchase_orders
  for each row execute function private.set_updated_at();
create trigger purchase_orders_audit after insert or update or delete on public.purchase_orders
  for each row execute function private.audit_row();
create trigger po_items_audit after insert or update or delete on public.po_items
  for each row execute function private.audit_row();

-- Once a purchase order is raised, the chosen quotation stays as it is.
create function private.quotation_locked_by_po()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_quote uuid := case when tg_table_name = 'quotations' then new.id else new.quotation_id end;
begin
  if exists (select 1 from public.purchase_orders p where p.quotation_id = v_quote and p.status <> 'cancelled') then
    raise exception 'A purchase order has been raised from this quotation. Cancel the purchase order first.' using errcode = '22023';
  end if;
  return new;
end;
$$;
create trigger quotations_locked_by_po before update on public.quotations
  for each row execute function private.quotation_locked_by_po();
create trigger quotation_items_locked_by_po before insert or update on public.quotation_items
  for each row execute function private.quotation_locked_by_po();

create function private.requisition_choice_locked_by_po()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.chosen_quotation_id is distinct from old.chosen_quotation_id
     and exists (select 1 from public.purchase_orders p where p.requisition_id = new.id and p.status <> 'cancelled') then
    raise exception 'A purchase order has been raised for this requisition. Cancel the purchase order first.' using errcode = '22023';
  end if;
  return new;
end;
$$;
create trigger requisitions_choice_locked_by_po before update of chosen_quotation_id on public.requisitions
  for each row execute function private.requisition_choice_locked_by_po();

-- ── What people call ───────────────────────────────────────────────────────

-- Raise the purchase order (a draft) from the approved requisition.
create function public.create_purchase_order(p_org uuid, p_requisition uuid)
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
  if not private.handles_quotations(p_org) then
    raise exception 'Only the Procurement Executive or Manager raises purchase orders.' using errcode = '42501';
  end if;
  select * into r from public.requisitions where id = p_requisition and organization_id = p_org for update;
  if not found then
    raise exception 'That requisition no longer exists.' using errcode = '22023';
  end if;
  if r.status <> 'approved' or r.chosen_quotation_id is null then
    raise exception 'A purchase order is raised once the spend is approved.' using errcode = '22023';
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

-- Change a draft's delivery, terms and notes.
create function public.update_purchase_order(p_org uuid, p_po uuid, p_deliver_by date, p_address text, p_terms text, p_notes text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  p public.purchase_orders;
begin
  if not private.handles_quotations(p_org) then
    raise exception 'Only the Procurement Executive or Manager changes purchase orders.' using errcode = '42501';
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

-- Issue it: the requisition is ordered; the requester and the copy
-- recipients are told.
create function public.issue_purchase_order(p_org uuid, p_po uuid, p_sent_to text)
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
    raise exception 'Only the Procurement Executive or Manager issues purchase orders.' using errcode = '42501';
  end if;
  select * into p from public.purchase_orders where id = p_po and organization_id = p_org for update;
  if not found or p.status <> 'draft' then
    raise exception 'It has already been issued.' using errcode = '22023';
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

-- The vendor acknowledged it.
create function public.record_po_acknowledgement(p_org uuid, p_po uuid, p_on date, p_ref text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  p public.purchase_orders;
begin
  if not private.handles_quotations(p_org) then
    raise exception 'Only the Procurement Executive or Manager records this.' using errcode = '42501';
  end if;
  select * into p from public.purchase_orders where id = p_po and organization_id = p_org for update;
  if not found or p.status <> 'issued' then
    raise exception 'Only an issued purchase order waits for acknowledgement.' using errcode = '22023';
  end if;
  if p_on is null or p_on > private.org_today(p_org) or p_on < (p.issued_at at time zone (select o.time_zone from public.organizations o where o.id = p_org))::date then
    raise exception 'Enter the date the vendor acknowledged it (not before it was issued, not in the future).' using errcode = '22023';
  end if;
  update public.purchase_orders
  set status = 'acknowledged', acknowledged_on = p_on, acknowledgement_ref = nullif(trim(coalesce(p_ref, '')), ''),
      acknowledgement_recorded_by = (select auth.uid())
  where id = p_po;
end;
$$;

-- Cancel it (nothing received yet): the requisition is approved again.
create function public.cancel_purchase_order(p_org uuid, p_po uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  p public.purchase_orders;
  v_reason text := nullif(trim(coalesce(p_reason, '')), '');
begin
  if not private.handles_quotations(p_org) then
    raise exception 'Only the Procurement Executive or Manager cancels purchase orders.' using errcode = '42501';
  end if;
  select * into p from public.purchase_orders where id = p_po and organization_id = p_org for update;
  if not found or p.status not in ('draft', 'issued', 'acknowledged') then
    raise exception 'It can''t be cancelled now.' using errcode = '22023';
  end if;
  if exists (select 1 from public.po_items i where i.po_id = p_po and i.received_quantity > 0) then
    raise exception 'Goods have been received against it, so it can''t be cancelled.' using errcode = '22023';
  end if;
  if v_reason is null then
    raise exception 'Say why it is cancelled.' using errcode = '22023';
  end if;
  update public.purchase_orders set status = 'cancelled', cancelled_at = now(), cancelled_reason = v_reason where id = p_po;
  update public.requisitions set status = 'approved' where id = p.requisition_id and status = 'ordered';
end;
$$;

-- ── RLS and grants ─────────────────────────────────────────────────────────
alter table public.purchase_orders enable row level security;
alter table public.po_items enable row level security;

create policy "people involved read purchase orders" on public.purchase_orders for select to authenticated
  using (exists (select 1 from public.requisitions r where r.id = requisition_id
                 and private.can_see_requisition(r.organization_id, r.department_id, r.requester_id, r.id)));
create policy "people involved read purchase order lines" on public.po_items for select to authenticated
  using (exists (select 1 from public.purchase_orders p join public.requisitions r on r.id = p.requisition_id
                 where p.id = po_id and private.can_see_requisition(r.organization_id, r.department_id, r.requester_id, r.id)));

revoke all on public.purchase_orders, public.po_items from anon;
revoke insert, update, delete, truncate, trigger, references on public.purchase_orders, public.po_items from authenticated;

revoke execute on function
  private.purchase_order_before_insert(),
  private.quotation_locked_by_po(),
  private.requisition_choice_locked_by_po()
from public, anon, authenticated;
revoke execute on function
  public.create_purchase_order(uuid, uuid),
  public.update_purchase_order(uuid, uuid, date, text, text, text),
  public.issue_purchase_order(uuid, uuid, text),
  public.record_po_acknowledgement(uuid, uuid, date, text),
  public.cancel_purchase_order(uuid, uuid, text)
from public, anon;
grant execute on function
  public.create_purchase_order(uuid, uuid),
  public.update_purchase_order(uuid, uuid, date, text, text, text),
  public.issue_purchase_order(uuid, uuid, text),
  public.record_po_acknowledgement(uuid, uuid, date, text),
  public.cancel_purchase_order(uuid, uuid, text)
to authenticated;
