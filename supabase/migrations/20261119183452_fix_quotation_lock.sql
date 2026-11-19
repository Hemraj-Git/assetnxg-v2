-- Fix: the quotation lock read new.quotation_id on quotations rows too
-- (plpgsql resolves both CASE branches' fields), so any change to a
-- quotation failed. Pick the field by table instead.
create or replace function private.quotation_locked_by_po()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_quote uuid;
begin
  if tg_table_name = 'quotations' then
    v_quote := new.id;
  else
    v_quote := new.quotation_id;
  end if;
  if exists (select 1 from public.purchase_orders p where p.quotation_id = v_quote and p.status <> 'cancelled') then
    raise exception 'A purchase order has been raised from this quotation. Cancel the purchase order first.' using errcode = '22023';
  end if;
  return new;
end;
$$;
revoke execute on function private.quotation_locked_by_po() from public, anon, authenticated;
