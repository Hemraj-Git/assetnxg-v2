-- Procurement by type (owner, 28-11-2026), part 5: PO terms and the SoMS
-- purchase-order layout (the owner's sample "Purchase Order rev1.pdf").
--
-- * Each PO has Delivery terms, Payment terms and Terms and conditions, each
--   started from the client's templates (the Procurement Manager or an Admin
--   keeps them) and free to change on that PO while it is a draft.
-- * Payment mode (cash, NEFT / RTGS, UPI, online banking, cheque) and
--   delivery method on the PO.
-- * The sample's checklists: what the vendor must deliver with goods
--   (warranty card, user manual, MSDS, not expired, type approval, delivery
--   note) or with a service (signed risk assessment, overtime if needed,
--   indemnity form, cleaning and trying out the work, work completion
--   report). Ticked per PO from the client's list; kept on the PO as text.
-- * Vendor GSTIN, alternative phone and bank details; the client's address,
--   invoice-to address, GST number and delivery phone.
--
-- Nothing is dropped or deleted.

-- ── Fields ─────────────────────────────────────────────────────────────────
alter table public.vendors
  add column gstin text check (gstin is null or gstin ~ '^[0-9A-Z]{15}$'),
  add column alt_phone text check (alt_phone is null or alt_phone ~ '^[+0-9 ()-]{3,20}$'),
  add column bank_details text check (bank_details is null or length(bank_details) <= 500);
grant insert (gstin, alt_phone, bank_details), update (gstin, alt_phone, bank_details) on public.vendors to authenticated;

alter table public.procurement_settings
  add column org_address text check (org_address is null or length(org_address) <= 500),
  add column invoice_to_address text check (invoice_to_address is null or length(invoice_to_address) <= 500),
  add column gst_no text check (gst_no is null or gst_no ~ '^[0-9A-Z]{15}$'),
  add column delivery_phone text check (delivery_phone is null or delivery_phone ~ '^[+0-9 ()-]{3,20}$');
grant update (org_address, invoice_to_address, gst_no, delivery_phone) on public.procurement_settings to authenticated;

alter table public.purchase_orders
  add column delivery_terms text check (delivery_terms is null or length(delivery_terms) <= 4000),
  add column payment_terms text check (payment_terms is null or length(payment_terms) <= 4000),
  add column payment_mode text check (payment_mode is null or payment_mode in ('cash', 'neft_rtgs', 'upi', 'online_banking', 'cheque')),
  add column delivery_method text check (delivery_method is null or delivery_method in ('vendor_delivers', 'courier', 'we_collect', 'on_site')),
  add column checklist jsonb not null default '[]' check (jsonb_typeof(checklist) = 'array' and jsonb_array_length(checklist) <= 30);
comment on column public.purchase_orders.checklist is
  'What the vendor must provide, as ticked on this PO: [{heading: delivery|invoice|service, label}]. Owner, 28-11-2026.';

-- ── The client's templates and checklist items ─────────────────────────────
create table public.po_term_templates (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  section text not null check (section in ('terms', 'delivery', 'payment')),
  name text not null check (length(trim(name)) between 1 and 80),
  body text not null check (length(trim(body)) between 1 and 4000),
  is_default boolean not null default false,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index po_term_templates_org on public.po_term_templates (organization_id, section);
create unique index po_term_templates_one_default on public.po_term_templates (organization_id, section) where is_default and active;

create table public.po_checklist_items (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  kind text not null check (kind in ('goods', 'service')),
  heading text not null check (heading in ('delivery', 'invoice', 'service')),
  label text not null check (length(trim(label)) between 1 and 120),
  position integer not null default 0,
  default_on boolean not null default false,
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create index po_checklist_items_org on public.po_checklist_items (organization_id, kind, position);

comment on table public.po_term_templates is 'The client''s PO delivery terms, payment terms and terms and conditions to start from. Owner, 28-11-2026.';
comment on table public.po_checklist_items is 'What a vendor may be asked to provide with goods or a service (the SoMS PO checklists). Owner, 28-11-2026.';

create function private.po_template_touch()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.name := trim(new.name);
  new.body := trim(new.body);
  new.updated_at := now();
  return new;
end;
$$;
create trigger po_term_templates_touch before insert or update on public.po_term_templates
  for each row execute function private.po_template_touch();

create trigger po_term_templates_audit after insert or update or delete on public.po_term_templates
  for each row execute function private.audit_row();
create trigger po_checklist_items_audit after insert or update or delete on public.po_checklist_items
  for each row execute function private.audit_row();

alter table public.po_term_templates enable row level security;
alter table public.po_checklist_items enable row level security;
create policy "staff read PO templates" on public.po_term_templates for select to authenticated
  using (organization_id in (select private.my_staff_org_ids()) and (select private.org_has_module(organization_id, 'procurement')));
create policy "the Procurement Manager and Admins add PO templates" on public.po_term_templates for insert to authenticated
  with check (organization_id in (select private.my_org_ids_with_role(array['admin', 'procurement_manager']::public.app_role[]))
              and (select private.org_has_module(organization_id, 'procurement')));
create policy "the Procurement Manager and Admins change PO templates" on public.po_term_templates for update to authenticated
  using (organization_id in (select private.my_org_ids_with_role(array['admin', 'procurement_manager']::public.app_role[]))
         and (select private.org_has_module(organization_id, 'procurement')))
  with check (organization_id in (select private.my_org_ids_with_role(array['admin', 'procurement_manager']::public.app_role[])));
create policy "staff read PO checklist items" on public.po_checklist_items for select to authenticated
  using (organization_id in (select private.my_staff_org_ids()) and (select private.org_has_module(organization_id, 'procurement')));
create policy "the Procurement Manager and Admins add PO checklist items" on public.po_checklist_items for insert to authenticated
  with check (organization_id in (select private.my_org_ids_with_role(array['admin', 'procurement_manager']::public.app_role[]))
              and (select private.org_has_module(organization_id, 'procurement')));
create policy "the Procurement Manager and Admins change PO checklist items" on public.po_checklist_items for update to authenticated
  using (organization_id in (select private.my_org_ids_with_role(array['admin', 'procurement_manager']::public.app_role[]))
         and (select private.org_has_module(organization_id, 'procurement')))
  with check (organization_id in (select private.my_org_ids_with_role(array['admin', 'procurement_manager']::public.app_role[])));
revoke all on public.po_term_templates, public.po_checklist_items from anon;
revoke all on public.po_term_templates, public.po_checklist_items from authenticated;
grant select on public.po_term_templates, public.po_checklist_items to authenticated;
grant insert (organization_id, section, name, body, is_default, active), update (name, body, is_default, active)
  on public.po_term_templates to authenticated;
grant insert (organization_id, kind, heading, label, position, default_on, active), update (label, position, default_on, active)
  on public.po_checklist_items to authenticated;

-- The sample's lists and some common terms, once per client.
create function private.seed_po_templates(p_org uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_terms text;
begin
  if not exists (select 1 from public.po_term_templates t where t.organization_id = p_org) then
    insert into public.po_term_templates (organization_id, section, name, body, is_default) values
      (p_org, 'payment', '30 days', '100% within 30 days of delivery and a correct invoice.', true),
      (p_org, 'payment', '50% advance', '50% in advance with the order; the balance within 15 days of delivery and a correct invoice.', false),
      (p_org, 'payment', 'On completion', '100% after the work is completed and accepted, with the work completion report.', false),
      (p_org, 'delivery', 'Door delivery', 'Door delivery to the address given, freight and insurance included. Deliver between 9:30 and 17:00 on working days.', true),
      (p_org, 'delivery', 'On site', 'The work is done on our premises, at the place given, between 9:30 and 17:00 on working days unless agreed otherwise.', false);
    select s.po_terms into v_terms from public.procurement_settings s where s.organization_id = p_org;
    if nullif(trim(coalesce(v_terms, '')), '') is not null then
      insert into public.po_term_templates (organization_id, section, name, body, is_default) values (p_org, 'terms', 'Standard', v_terms, true);
    end if;
  end if;
  if not exists (select 1 from public.po_checklist_items c where c.organization_id = p_org) then
    insert into public.po_checklist_items (organization_id, kind, heading, label, position, default_on) values
      (p_org, 'goods', 'delivery', 'Warranty card', 1, false),
      (p_org, 'goods', 'delivery', 'User manual', 2, false),
      (p_org, 'goods', 'delivery', 'MSDS', 3, false),
      (p_org, 'goods', 'delivery', 'Must not be expired', 4, false),
      (p_org, 'goods', 'delivery', 'Type approval', 5, false),
      (p_org, 'goods', 'invoice', 'Delivery note', 6, true),
      (p_org, 'service', 'service', 'Risk assessment (duly signed)', 1, false),
      (p_org, 'service', 'service', 'To include OT work if required to complete in time', 2, false),
      (p_org, 'service', 'service', 'Indemnity form', 3, false),
      (p_org, 'service', 'service', 'Cleaning, painting and trying out completed work', 4, false),
      (p_org, 'service', 'invoice', 'Work completion report', 5, true);
  end if;
end;
$$;

select private.seed_po_templates(o.organization_id) from public.procurement_settings o;

-- A new PO starts from the defaults: delivery and payment terms, terms and
-- conditions (if the settings had none), the ticked checklist items for
-- goods or a service, and the delivery method.
create function private.po_fill_defaults()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_kind text;
begin
  perform private.seed_po_templates(new.organization_id);
  select r.kind into v_kind from public.requisitions r where r.id = new.requisition_id;
  if new.delivery_terms is null then
    select t.body into new.delivery_terms from public.po_term_templates t
    where t.organization_id = new.organization_id and t.section = 'delivery' and t.active
    order by case when v_kind = 'service' and t.name = 'On site' then 0 when t.is_default then 1 else 2 end, t.created_at
    limit 1;
  end if;
  if new.payment_terms is null then
    select t.body into new.payment_terms from public.po_term_templates t
    where t.organization_id = new.organization_id and t.section = 'payment' and t.active and t.is_default limit 1;
  end if;
  if new.terms is null then
    select t.body into new.terms from public.po_term_templates t
    where t.organization_id = new.organization_id and t.section = 'terms' and t.active and t.is_default limit 1;
  end if;
  if new.delivery_method is null then
    new.delivery_method := case when v_kind = 'service' then 'on_site' else 'vendor_delivers' end;
  end if;
  if new.checklist = '[]'::jsonb then
    select coalesce(jsonb_agg(jsonb_build_object('heading', c.heading, 'label', c.label) order by c.position), '[]'::jsonb)
      into new.checklist
    from public.po_checklist_items c
    where c.organization_id = new.organization_id and c.active and c.default_on and c.kind = coalesce(v_kind, 'goods');
  end if;
  return new;
end;
$$;
create trigger purchase_orders_fill_defaults before insert on public.purchase_orders
  for each row execute function private.po_fill_defaults();

-- The Procurement Manager changes them on a draft.
create function public.update_po_terms(
  p_org uuid, p_po uuid, p_delivery_terms text, p_payment_terms text, p_payment_mode text, p_delivery_method text, p_checklist jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  p public.purchase_orders;
  it jsonb;
begin
  if not (private.has_role(p_org, 'procurement_manager') and private.org_has_module(p_org, 'procurement')) then
    raise exception 'Only the Procurement Manager changes a purchase order.' using errcode = '42501';
  end if;
  select * into p from public.purchase_orders where id = p_po and organization_id = p_org for update;
  if not found or p.status <> 'draft' then
    raise exception 'Only a draft purchase order can be changed.' using errcode = '22023';
  end if;
  if p_payment_mode is not null and p_payment_mode not in ('cash', 'neft_rtgs', 'upi', 'online_banking', 'cheque') then
    raise exception 'Choose the payment mode from the list.' using errcode = '22023';
  end if;
  if p_delivery_method is not null and p_delivery_method not in ('vendor_delivers', 'courier', 'we_collect', 'on_site') then
    raise exception 'Choose the delivery method from the list.' using errcode = '22023';
  end if;
  if jsonb_typeof(p_checklist) is distinct from 'array' or jsonb_array_length(p_checklist) > 30 then
    raise exception 'Up to 30 checklist items.' using errcode = '22023';
  end if;
  for it in select e from jsonb_array_elements(p_checklist) e loop
    if jsonb_typeof(it) <> 'object' or coalesce(it ->> 'heading', '') not in ('delivery', 'invoice', 'service')
       or length(trim(coalesce(it ->> 'label', ''))) not between 1 and 120 then
      raise exception 'A checklist item isn''t right. Refresh the page and try again.' using errcode = '22023';
    end if;
  end loop;
  update public.purchase_orders
  set delivery_terms = nullif(left(trim(coalesce(p_delivery_terms, '')), 4000), ''),
      payment_terms = nullif(left(trim(coalesce(p_payment_terms, '')), 4000), ''),
      payment_mode = p_payment_mode,
      delivery_method = p_delivery_method,
      checklist = p_checklist
  where id = p_po;
end;
$$;

revoke execute on function private.seed_po_templates(uuid), private.po_fill_defaults(), private.po_template_touch() from public, anon, authenticated;
revoke execute on function public.update_po_terms(uuid, uuid, text, text, text, text, jsonb) from public, anon;
grant execute on function public.update_po_terms(uuid, uuid, text, text, text, text, jsonb) to authenticated;
