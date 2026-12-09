-- A new purchase order always has somewhere to deliver to (audit L15,
-- 08-12-2026). It took the "Deliver to" default from Who approves what,
-- and when that was blank the PO and its PDF had no delivery address. Now,
-- when none is given, it takes that default, or else the client's own
-- address from PO terms. The Procurement Manager can still change it on the
-- draft. Existing purchase orders are left as they are.

create function private.po_default_delivery_address()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if nullif(trim(coalesce(new.delivery_address, '')), '') is null then
    select coalesce(nullif(trim(s.po_delivery_address), ''), nullif(trim(s.org_address), ''))
    into new.delivery_address
    from public.procurement_settings s
    where s.organization_id = new.organization_id;
  end if;
  return new;
end;
$$;
revoke execute on function private.po_default_delivery_address() from public, anon, authenticated;

create trigger purchase_orders_default_delivery_address
  before insert on public.purchase_orders
  for each row execute function private.po_default_delivery_address();
