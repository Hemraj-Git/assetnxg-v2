-- AssetNXG v2 · plain reason when a room with booked slots is deleted.
-- The message said "Cancel thems first" (a stray "s" after the placeholder).

create or replace function private.room_history_before_delete()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  n integer;
begin
  if not exists (select 1 from public.organizations o where o.id = old.organization_id) then
    return old;
  end if;
  select count(*) into n from public.room_access_logs l where l.room_id = old.id;
  if n > 0 then
    raise exception 'This room has % on record, so it can''t be deleted.',
      case when n = 1 then '1 check-in' else n || ' check-ins' end using errcode = '23503';
  end if;
  select count(*) into n from public.reservations v where v.room_id = old.id and v.status = 'confirmed';
  if n > 0 then
    raise exception 'This room has % booked. Cancel % first.',
      case when n = 1 then '1 slot' else n || ' slots' end,
      case when n = 1 then 'it' else 'them' end using errcode = '23503';
  end if;
  return old;
end;
$$;

revoke execute on function private.room_history_before_delete() from public, anon, authenticated;
