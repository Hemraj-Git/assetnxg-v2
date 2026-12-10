-- The payment schedule decides the PO's payment terms (owner, 10-12-2026).
-- The terms text and the schedule were set apart and could disagree (the
-- default text said "within 15 days of delivery" on an "after receipt"
-- plan). From now on the app writes "Payment terms" from the schedule, and
-- the Procurement Manager adds anything else as "Other payment notes".
--   · New POs no longer get a payment-terms text from a template.
--   · A draft's old text is cleared when its terms are saved; a PO already
--     sent to the vendor keeps the text it was sent with.
--   · The schedule can only be set while the PO is a draft (every open PO
--     already has one; the exception for older POs is no longer needed).

alter table public.purchase_orders
  add column payment_notes text check (payment_notes is null or length(trim(payment_notes)) between 1 and 2000);
comment on column public.purchase_orders.payment_notes is 'Anything about payment beyond the schedule (owner, 10-12-2026). The schedule itself is written out as the payment terms.';
comment on column public.purchase_orders.payment_terms is 'Before 10-12-2026: the payment terms as text. Now empty on new POs: the terms are written from po_payment_parts.';

-- ── New POs: defaults without a payment-terms text ──────────────────────────
create or replace function private.po_fill_defaults()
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
  -- Payment terms: written from the payment schedule (10-12-2026).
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

-- ── Saving the terms: other payment notes; no free payment-terms text ───────
-- p_payment_terms stays for a tab still running the version before.
drop function public.update_po_terms(uuid, uuid, text, text, text, text, jsonb);
create function public.update_po_terms(
  p_org uuid,
  p_po uuid,
  p_delivery_terms text,
  p_payment_terms text,
  p_payment_mode text,
  p_delivery_method text,
  p_checklist jsonb,
  p_payment_notes text default null
)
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
  if length(coalesce(p_payment_notes, '')) > 2000 then
    raise exception 'Keep the other payment notes under 2,000 characters.' using errcode = '22023';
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
      payment_notes = nullif(trim(coalesce(p_payment_notes, '')), ''),
      payment_mode = p_payment_mode,
      delivery_method = p_delivery_method,
      checklist = p_checklist
  where id = p_po;
end;
$$;
revoke execute on function public.update_po_terms(uuid, uuid, text, text, text, text, jsonb, text) from public, anon;
grant execute on function public.update_po_terms(uuid, uuid, text, text, text, text, jsonb, text) to authenticated;

-- ── The schedule: only while the PO is a draft ──────────────────────────────
create or replace function public.set_po_payment_parts(p_org uuid, p_po uuid, p_parts jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  p public.purchase_orders;
  v_kind text;
  v_problem text;
begin
  if not (private.has_role(p_org, 'procurement_manager') and private.org_has_module(p_org, 'procurement')) then
    raise exception 'Only the Procurement Manager sets how a purchase order is paid.' using errcode = '42501';
  end if;
  select * into p from public.purchase_orders where id = p_po and organization_id = p_org for update;
  if not found or p.status in ('closed', 'cancelled') then
    raise exception 'That purchase order can''t be changed now.' using errcode = '22023';
  end if;
  if p.status <> 'draft' then
    raise exception 'Accounts approves the payment schedule with the purchase order, so it can''t change now.' using errcode = '22023';
  end if;
  select r.kind into v_kind from public.requisitions r where r.id = p.requisition_id;
  v_problem := private.payment_parts_problem(p_parts, v_kind = 'service', true);
  if v_problem is not null then
    raise exception '%', v_problem using errcode = '22023';
  end if;
  perform private.write_payment_parts(p_org, p_po, p.total, p_parts);
end;
$$;
