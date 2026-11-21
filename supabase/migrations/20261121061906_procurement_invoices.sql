-- Procurement, slice 5 (06 §B 5.10): vendor invoices, the three-way match,
-- and payments.
--
-- The Procurement Executive or Manager records the vendor's invoice against
-- the purchase order. The database matches it three ways: price and tax
-- against the PO, quantity against what was accepted on signed receipts
-- (less what earlier invoices already billed), and the printed total
-- against its lines. A mismatch lists each problem; the shortcoming sent to
-- the vendor is noted, the invoice corrected, or the Procurement Manager
-- accepts it with a reason. A verified invoice goes to Accounts, who record
-- payments; paid in full, the Executive is told, and a fully received PO
-- with every invoice paid is closed. Nothing here deletes.

create table public.invoices (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  code text not null default '',
  po_id uuid not null references public.purchase_orders (id),
  vendor_invoice_no text not null check (length(trim(vendor_invoice_no)) between 1 and 80),
  invoice_date date not null,
  stated_total numeric(14, 2) not null check (stated_total >= 0),
  subtotal numeric(14, 2) not null default 0,
  tax numeric(14, 2) not null default 0,
  total numeric(14, 2) not null default 0,
  status text not null default 'received' check (status in ('received', 'mismatch', 'verified', 'forwarded', 'paid', 'cancelled')),
  mismatches text[] not null default '{}',
  shortcoming_note text check (length(shortcoming_note) <= 1000),
  shortcoming_sent_on date,
  accepted_reason text check (length(accepted_reason) <= 500),
  accepted_by uuid references public.profiles (id) on delete set null,
  forwarded_at timestamptz,
  forwarded_by uuid references public.profiles (id) on delete set null,
  paid_at timestamptz,
  cancelled_reason text check (length(cancelled_reason) <= 300),
  created_by uuid references public.profiles (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, code)
);
create index invoices_po on public.invoices (po_id);
create index invoices_org_status on public.invoices (organization_id, status);

create table public.invoice_items (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  invoice_id uuid not null references public.invoices (id) on delete cascade,
  po_item_id uuid not null references public.po_items (id),
  quantity numeric(12, 3) not null default 0 check (quantity >= 0),
  unit_price numeric(14, 2) not null default 0 check (unit_price >= 0),
  tax_percent numeric(5, 2) not null default 0 check (tax_percent between 0 and 100),
  line_total numeric(14, 2) not null default 0,
  unique (invoice_id, po_item_id)
);

create table public.payments (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  invoice_id uuid not null references public.invoices (id),
  paid_on date not null,
  mode text not null check (mode in ('neft', 'rtgs', 'imps', 'upi', 'cheque', 'cash', 'other')),
  reference text check (length(reference) <= 120),
  amount numeric(14, 2) not null check (amount > 0),
  recorded_by uuid references public.profiles (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now()
);
create index payments_invoice on public.payments (invoice_id);

create function private.invoice_before_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.code := private.make_number(
    new.organization_id, 'invoice',
    coalesce(nullif(trim((select s.number_prefixes ->> 'invoice' from public.procurement_settings s
                          where s.organization_id = new.organization_id)), ''), 'PI'),
    true);
  return new;
end;
$$;
create trigger invoices_before_insert before insert on public.invoices
  for each row execute function private.invoice_before_insert();
create trigger invoices_updated_at before update on public.invoices
  for each row execute function private.set_updated_at();
create trigger invoices_audit after insert or update or delete on public.invoices
  for each row execute function private.audit_row();
create trigger invoice_items_audit after insert or update or delete on public.invoice_items
  for each row execute function private.audit_row();
create trigger payments_audit after insert or update or delete on public.payments
  for each row execute function private.audit_row();

-- The three-way match: the problems, in plain words (none = verified).
create function private.invoice_mismatches(p_invoice uuid)
returns text[]
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  inv public.invoices;
  l record;
  out text[] := '{}';
  v_sum numeric := 0;
  fmt text := 'FM999999999990.###';
begin
  select * into inv from public.invoices where id = p_invoice;
  for l in
    select ii.*, pi.line_no, pi.description, pi.unit_price as po_price, pi.tax_percent as po_tax,
      coalesce((select sum(gi.accepted_qty) from public.goods_receipt_items gi
                join public.goods_receipts g on g.id = gi.receipt_id
                where gi.po_item_id = pi.id and g.status = 'signed'), 0) as accepted,
      coalesce((select sum(oi.quantity) from public.invoice_items oi
                join public.invoices o on o.id = oi.invoice_id
                where oi.po_item_id = pi.id and o.id <> inv.id and o.status <> 'cancelled'), 0) as billed_before
    from public.invoice_items ii
    join public.po_items pi on pi.id = ii.po_item_id
    where ii.invoice_id = p_invoice and ii.quantity > 0
    order by pi.line_no
  loop
    if l.quantity + l.billed_before > l.accepted then
      out := out || format('Line %s (%s): billed %s, but %s accepted%s',
        l.line_no, l.description, to_char(l.quantity, fmt), to_char(l.accepted, fmt),
        case when l.billed_before > 0 then ' and ' || to_char(l.billed_before, fmt) || ' already billed' else '' end);
    end if;
    if l.unit_price <> l.po_price then
      out := out || format('Line %s (%s): price %s each, the purchase order says %s', l.line_no, l.description, l.unit_price, l.po_price);
    end if;
    if l.tax_percent <> l.po_tax then
      out := out || format('Line %s (%s): tax %s%%, the purchase order says %s%%', l.line_no, l.description, l.tax_percent, l.po_tax);
    end if;
    v_sum := v_sum + l.line_total + round(l.line_total * l.tax_percent / 100, 2);
  end loop;
  if abs(inv.stated_total - v_sum) > 1 then
    out := out || format('The invoice total %s doesn''t match its lines (%s with tax)', inv.stated_total, v_sum);
  end if;
  return out;
end;
$$;

-- Record or correct an invoice (received, or with a mismatch).
create function public.save_invoice(
  p_org uuid, p_id uuid, p_po uuid, p_vendor_invoice_no text, p_invoice_date date, p_stated_total numeric, p_lines jsonb)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  p public.purchase_orders;
  inv public.invoices;
  v_id uuid;
  it record;
  ln jsonb;
  v_qty numeric;
  v_price numeric;
  v_tax numeric;
  v_line numeric;
  v_sub numeric := 0;
  v_taxes numeric := 0;
  v_any boolean := false;
  v_problems text[];
  num text := '^\d{1,12}(\.\d{1,3})?$';
begin
  if not private.handles_quotations(p_org) then
    raise exception 'Only the Procurement Executive or Manager records invoices.' using errcode = '42501';
  end if;
  select * into p from public.purchase_orders where id = p_po and organization_id = p_org for update;
  if not found or p.status not in ('issued', 'acknowledged', 'part_received', 'received') then
    raise exception 'Invoices are recorded against an issued purchase order.' using errcode = '22023';
  end if;
  if length(trim(coalesce(p_vendor_invoice_no, ''))) = 0 then
    raise exception 'Enter the vendor''s invoice number.' using errcode = '22023';
  end if;
  if p_invoice_date is null or p_invoice_date > private.org_today(p_org) then
    raise exception 'Enter the invoice date (not in the future).' using errcode = '22023';
  end if;
  if p_stated_total is null or p_stated_total < 0 then
    raise exception 'Enter the invoice total as printed.' using errcode = '22023';
  end if;
  if exists (select 1 from public.invoices x join public.purchase_orders xp on xp.id = x.po_id
             where x.organization_id = p_org and xp.vendor_id = p.vendor_id and lower(trim(x.vendor_invoice_no)) = lower(trim(p_vendor_invoice_no))
               and x.status <> 'cancelled' and x.id is distinct from p_id) then
    raise exception 'Invoice % from this vendor is already recorded.', trim(p_vendor_invoice_no) using errcode = '22023';
  end if;

  if p_id is null then
    insert into public.invoices (organization_id, po_id, vendor_invoice_no, invoice_date, stated_total)
    values (p_org, p_po, trim(p_vendor_invoice_no), p_invoice_date, round(p_stated_total, 2))
    returning id into v_id;
  else
    select * into inv from public.invoices where id = p_id and organization_id = p_org and po_id = p_po for update;
    if not found or inv.status not in ('received', 'mismatch') then
      raise exception 'Only an invoice not yet verified can be changed.' using errcode = '22023';
    end if;
    update public.invoices set vendor_invoice_no = trim(p_vendor_invoice_no), invoice_date = p_invoice_date, stated_total = round(p_stated_total, 2)
    where id = p_id;
    v_id := p_id;
  end if;

  for it in select pi.* from public.po_items pi where pi.po_id = p_po order by pi.line_no loop
    ln := null;
    select e into ln from jsonb_array_elements(coalesce(p_lines, '[]')) e where e ->> 'po_item_id' = it.id::text limit 1;
    v_qty := 0; v_price := it.unit_price; v_tax := it.tax_percent;
    if ln is not null then
      if coalesce(nullif(ln ->> 'quantity', ''), '0') !~ num or coalesce(nullif(ln ->> 'unit_price', ''), '0') !~ '^\d{1,12}(\.\d{1,2})?$'
         or coalesce(nullif(ln ->> 'tax_percent', ''), '0') !~ '^\d{1,3}(\.\d{1,2})?$' then
        raise exception 'Line %: quantities, prices and tax are numbers.', it.line_no using errcode = '22023';
      end if;
      v_qty := coalesce(nullif(ln ->> 'quantity', ''), '0')::numeric;
      v_price := coalesce(nullif(ln ->> 'unit_price', ''), it.unit_price::text)::numeric;
      v_tax := coalesce(nullif(ln ->> 'tax_percent', ''), '0')::numeric;
      if v_tax > 100 then
        raise exception 'Line %: tax is a percentage from 0 to 100.', it.line_no using errcode = '22023';
      end if;
    end if;
    v_line := round(v_qty * v_price, 2);
    if v_qty > 0 then v_any := true; end if;
    insert into public.invoice_items (organization_id, invoice_id, po_item_id, quantity, unit_price, tax_percent, line_total)
    values (p_org, v_id, it.id, v_qty, v_price, v_tax, v_line)
    on conflict (invoice_id, po_item_id) do update
      set quantity = excluded.quantity, unit_price = excluded.unit_price, tax_percent = excluded.tax_percent, line_total = excluded.line_total;
    v_sub := v_sub + v_line;
    v_taxes := v_taxes + round(v_line * v_tax / 100, 2);
  end loop;
  if not v_any then
    raise exception 'Enter what the invoice bills on at least one line.' using errcode = '22023';
  end if;

  update public.invoices set subtotal = v_sub, tax = v_taxes, total = v_sub + v_taxes where id = v_id;
  v_problems := private.invoice_mismatches(v_id);
  update public.invoices
  set mismatches = v_problems,
      status = case when cardinality(v_problems) = 0 then 'verified' else 'mismatch' end,
      accepted_reason = null, accepted_by = null
  where id = v_id;
  return (select status from public.invoices where id = v_id);
end;
$$;

-- The shortcoming sent to the vendor (5.10).
create function public.record_invoice_shortcoming(p_org uuid, p_id uuid, p_note text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  inv public.invoices;
begin
  if not private.handles_quotations(p_org) then
    raise exception 'Only the Procurement Executive or Manager records this.' using errcode = '42501';
  end if;
  select * into inv from public.invoices where id = p_id and organization_id = p_org for update;
  if not found or inv.status <> 'mismatch' then
    raise exception 'Only an invoice with a mismatch has a shortcoming to send.' using errcode = '22023';
  end if;
  if length(trim(coalesce(p_note, ''))) not between 1 and 1000 then
    raise exception 'Say what was sent to the vendor.' using errcode = '22023';
  end if;
  update public.invoices set shortcoming_note = trim(p_note), shortcoming_sent_on = private.org_today(p_org) where id = p_id;
end;
$$;

-- The Procurement Manager accepts an invoice that doesn't match, with a reason.
create function public.accept_invoice_mismatch(p_org uuid, p_id uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  inv public.invoices;
begin
  if not private.has_role(p_org, 'procurement_manager') or not private.org_has_module(p_org, 'procurement') then
    raise exception 'Only the Procurement Manager accepts an invoice that doesn''t match.' using errcode = '42501';
  end if;
  select * into inv from public.invoices where id = p_id and organization_id = p_org for update;
  if not found or inv.status <> 'mismatch' then
    raise exception 'Only an invoice with a mismatch is accepted this way.' using errcode = '22023';
  end if;
  if length(trim(coalesce(p_reason, ''))) not between 1 and 500 then
    raise exception 'Say why it is accepted as it is.' using errcode = '22023';
  end if;
  update public.invoices set status = 'verified', accepted_reason = trim(p_reason), accepted_by = (select auth.uid()) where id = p_id;
end;
$$;

-- Send a verified invoice to Accounts.
create function public.forward_invoice(p_org uuid, p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  inv public.invoices;
  p public.purchase_orders;
  v_vendor text;
  v_user uuid;
begin
  if not private.handles_quotations(p_org) then
    raise exception 'Only the Procurement Executive or Manager sends invoices to Accounts.' using errcode = '42501';
  end if;
  select * into inv from public.invoices where id = p_id and organization_id = p_org for update;
  if not found or inv.status <> 'verified' then
    raise exception 'Only a verified invoice goes to Accounts.' using errcode = '22023';
  end if;
  update public.invoices set status = 'forwarded', forwarded_at = now(), forwarded_by = (select auth.uid()) where id = p_id;
  select * into p from public.purchase_orders where id = inv.po_id;
  select v.name into v_vendor from public.vendors v where v.id = p.vendor_id;
  for v_user in
    select m.user_id from public.memberships m
    where m.organization_id = p_org and 'accounts' = any (m.roles) and private.is_staff_member(p_org, m.user_id)
  loop
    perform private.notify(p_org, v_user, 'invoice_forwarded', 'To pay: ' || inv.code,
      coalesce(v_vendor, 'A vendor') || ' · invoice ' || inv.vendor_invoice_no || ' · ' || p.code, 'invoices', inv.id, inv.code);
  end loop;
end;
$$;

-- Accounts record a payment; paid in full, the invoice is paid.
create function public.record_payment(p_org uuid, p_invoice uuid, p_paid_on date, p_mode text, p_reference text, p_amount numeric)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  inv public.invoices;
  p public.purchase_orders;
  v_paid numeric;
begin
  if not private.has_role(p_org, 'accounts') or not private.org_has_module(p_org, 'procurement') then
    raise exception 'Only Accounts records payments.' using errcode = '42501';
  end if;
  select * into inv from public.invoices where id = p_invoice and organization_id = p_org for update;
  if not found or inv.status <> 'forwarded' then
    raise exception 'Payments are recorded for invoices sent to Accounts.' using errcode = '22023';
  end if;
  if p_mode is null or p_mode not in ('neft', 'rtgs', 'imps', 'upi', 'cheque', 'cash', 'other') then
    raise exception 'Choose how it was paid.' using errcode = '22023';
  end if;
  if p_paid_on is null or p_paid_on > private.org_today(p_org) or p_paid_on < inv.invoice_date then
    raise exception 'Enter the date it was paid (not before the invoice, not in the future).' using errcode = '22023';
  end if;
  select coalesce(sum(x.amount), 0) into v_paid from public.payments x where x.invoice_id = p_invoice;
  if p_amount is null or p_amount <= 0 or round(p_amount, 2) > inv.total - v_paid then
    raise exception 'Enter an amount up to what is still due (%).', inv.total - v_paid using errcode = '22023';
  end if;
  insert into public.payments (organization_id, invoice_id, paid_on, mode, reference, amount)
  values (p_org, p_invoice, p_paid_on, p_mode, nullif(trim(coalesce(p_reference, '')), ''), round(p_amount, 2));

  if v_paid + round(p_amount, 2) >= inv.total then
    update public.invoices set status = 'paid', paid_at = now() where id = p_invoice;
    perform private.notify(p_org, inv.forwarded_by, 'invoice_paid', 'Paid: ' || inv.code,
      'Invoice ' || inv.vendor_invoice_no || ' is paid in full', 'invoices', inv.id, inv.code);
    -- Everything received and every invoice paid: the order is closed.
    select * into p from public.purchase_orders where id = inv.po_id for update;
    if p.status = 'received' and not exists (
         select 1 from public.invoices x where x.po_id = p.id and x.status not in ('paid', 'cancelled')) then
      update public.purchase_orders set status = 'closed' where id = p.id;
    end if;
  end if;
  return (select status from public.invoices where id = p_invoice);
end;
$$;

create function public.cancel_invoice(p_org uuid, p_id uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  inv public.invoices;
begin
  if not private.handles_quotations(p_org) then
    raise exception 'Only the Procurement Executive or Manager cancels invoices.' using errcode = '42501';
  end if;
  select * into inv from public.invoices where id = p_id and organization_id = p_org for update;
  if not found or inv.status in ('paid', 'cancelled') or exists (select 1 from public.payments x where x.invoice_id = p_id) then
    raise exception 'It can''t be cancelled once payments are recorded.' using errcode = '22023';
  end if;
  if length(trim(coalesce(p_reason, ''))) = 0 then
    raise exception 'Say why it is cancelled.' using errcode = '22023';
  end if;
  update public.invoices set status = 'cancelled', cancelled_reason = left(trim(p_reason), 300) where id = p_id;
end;
$$;

-- ── RLS and grants ─────────────────────────────────────────────────────────
alter table public.invoices enable row level security;
alter table public.invoice_items enable row level security;
alter table public.payments enable row level security;

-- Invoices and payments: the procurement roles on the desk (Accounts too).
create policy "procurement roles read invoices" on public.invoices for select to authenticated
  using (organization_id in (select private.my_procurement_desk_org_ids()));
create policy "procurement roles read invoice lines" on public.invoice_items for select to authenticated
  using (organization_id in (select private.my_procurement_desk_org_ids()));
create policy "procurement roles read payments" on public.payments for select to authenticated
  using (organization_id in (select private.my_procurement_desk_org_ids()));

revoke all on public.invoices, public.invoice_items, public.payments from anon;
revoke insert, update, delete, truncate, trigger, references on public.invoices, public.invoice_items, public.payments from authenticated;

revoke execute on function
  private.invoice_before_insert(),
  private.invoice_mismatches(uuid)
from public, anon, authenticated;
revoke execute on function
  public.save_invoice(uuid, uuid, uuid, text, date, numeric, jsonb),
  public.record_invoice_shortcoming(uuid, uuid, text),
  public.accept_invoice_mismatch(uuid, uuid, text),
  public.forward_invoice(uuid, uuid),
  public.record_payment(uuid, uuid, date, text, text, numeric),
  public.cancel_invoice(uuid, uuid, text)
from public, anon;
grant execute on function
  public.save_invoice(uuid, uuid, uuid, text, date, numeric, jsonb),
  public.record_invoice_shortcoming(uuid, uuid, text),
  public.accept_invoice_mismatch(uuid, uuid, text),
  public.forward_invoice(uuid, uuid),
  public.record_payment(uuid, uuid, date, text, text, numeric),
  public.cancel_invoice(uuid, uuid, text)
to authenticated;
