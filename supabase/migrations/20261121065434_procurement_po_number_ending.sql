-- The SoMS purchase-order number (owner, 21-11-2026): its file-naming rule
-- [Document ref]-[Category]-[Year]-[Version] with the running number before
-- the version, e.g. SOMSQP-PRO-01-FL5-PO-2026-0001-v1. The prefix is the
-- existing setting; this adds an optional ending.
alter table public.procurement_settings
  add column po_number_ending text
    check (po_number_ending is null or (po_number_ending ~ '^[A-Za-z0-9]+(-[A-Za-z0-9]+)*$' and length(po_number_ending) <= 20));

grant select (po_number_ending), update (po_number_ending) on public.procurement_settings to authenticated;

create or replace function private.purchase_order_before_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  r public.requisitions;
  s public.procurement_settings;
begin
  -- A purchase order only after every approval (06 §B "a trigger refuses a PO before that").
  select * into r from public.requisitions where id = new.requisition_id;
  if r.organization_id is distinct from new.organization_id or r.status <> 'approved' or r.chosen_quotation_id is distinct from new.quotation_id then
    raise exception 'A purchase order is raised once the spend is approved, from the chosen quotation.' using errcode = '22023';
  end if;
  select * into s from public.procurement_settings where organization_id = new.organization_id;
  new.code := private.make_number(
    new.organization_id, 'purchase_order',
    coalesce(nullif(trim(s.number_prefixes ->> 'purchase_order'), ''), 'PO'),
    true)
    || coalesce('-' || nullif(trim(s.po_number_ending), ''), '');
  return new;
end;
$$;
