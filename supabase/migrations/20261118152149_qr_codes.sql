-- AssetNXG v2 · QR codes (Phase 2, core)
-- Rules: 02 "QR codes" (room placards 4 per A4 with the client's logo; asset
-- labels 5 × 5 cm; select many and print; a "last printed" date is kept;
-- QR links resolve through /qr); 03 §11 (signed-out scans see only a name
-- and code, v1's qr_target_label).
--
-- - Every room and asset already has a secret qr_key (128 random bits,
--   never changed). A label links to https://<client>.assetnxg.app/qr/<key>.
-- - qr_target(slug, key): what a scan shows before anyone signs in: kind,
--   name and number only, and only for the client the address belongs to
--   (an active one). Keys can't be guessed, so no list is ever exposed.
-- - mark_qr_printed(): Admins record that labels were printed (rooms and
--   assets keep last_printed_at; the app never writes it directly).

alter table public.assets add column last_printed_at timestamptz;

create function public.qr_target(p_slug text, p_key text)
returns table (kind text, name text, code text)
language sql
stable
security definer
set search_path = ''
as $$
  with org as (
    select o.id from public.organizations o
    where o.slug = lower(p_slug) and o.status = 'active'
  )
  select 'room'::text, r.name, r.code
  from public.rooms r join org on org.id = r.organization_id
  where r.qr_key = p_key
  union all
  select 'asset'::text, a.name, a.code
  from public.assets a join org on org.id = a.organization_id
  where a.qr_key = p_key
  limit 1;
$$;

create function public.mark_qr_printed(p_org uuid, p_kind text, p_ids uuid[])
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  n integer;
begin
  if not private.has_role(p_org, 'admin') then
    raise exception 'Only Admins print QR labels.' using errcode = '42501';
  end if;
  if p_kind not in ('room', 'asset') then
    raise exception 'Unknown label kind.' using errcode = '22023';
  end if;
  if cardinality(p_ids) > 1000 then
    raise exception 'Print up to 1,000 labels at a time.' using errcode = '22023';
  end if;

  if p_kind = 'room' then
    update public.rooms set last_printed_at = now()
    where organization_id = p_org and id = any (p_ids);
  else
    update public.assets set last_printed_at = now()
    where organization_id = p_org and id = any (p_ids);
  end if;
  get diagnostics n = row_count;
  return n;
end;
$$;

revoke execute on function public.qr_target(text, text) from public;
grant execute on function public.qr_target(text, text) to anon, authenticated;
revoke execute on function public.mark_qr_printed(uuid, text, uuid[]) from public, anon;
grant execute on function public.mark_qr_printed(uuid, text, uuid[]) to authenticated;
