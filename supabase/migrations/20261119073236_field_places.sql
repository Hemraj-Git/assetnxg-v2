-- AssetNXG v2 · field app: scanned rooms and assets (Phase 4).
-- Rules: 02 "Field app" (Scan: QR viewfinder or pick from a list; room
-- screen: check in with purpose, check out, assets in the room, raise a
-- request; asset screen: details, raise a request), 03 §11 (guests read
-- only what they need: they never read vendors, documents, spares,
-- departments, templates or asset history).
--
-- Guests can't read rooms or assets directly (staff-only RLS), yet they
-- scan a room to check in and report a problem. These two functions give
-- any member of the client just what the scan screens show. Who is in the
-- room is named to staff only.

-- A room or an asset, found by its QR key, its id or its number.
create function public.field_place(p_org uuid, p_kind text, p_ref text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  staff boolean;
  r record;
  a record;
  ref text := trim(coalesce(p_ref, ''));
  is_uuid boolean := ref ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$';
  mine record;
  last_use record;
begin
  if me is null or not exists (select 1 from public.memberships m where m.user_id = me and m.organization_id = p_org) then
    raise exception 'Sign in to see this.' using errcode = '42501';
  end if;
  staff := exists (select 1 from public.memberships m where m.user_id = me and m.organization_id = p_org and exists (select 1 from unnest(m.roles) x where x <> 'guest'));

  if p_kind = 'asset' then
    select x.id, x.code, x.name, x.status, x.model, x.serial_no, x.room_id, coalesce(x.sla_priority, s.sla_priority) as priority
    into a
    from public.assets x join public.sub_categories s on s.id = x.sub_category_id
    where x.organization_id = p_org
      and ((is_uuid and x.id = ref::uuid) or x.qr_key = ref or upper(x.code) = upper(ref))
    limit 1;
    if not found then
      return null;
    end if;
    select x.id, x.code, x.name, b.name as building into r
    from public.rooms x join public.buildings b on b.id = x.building_id where x.id = a.room_id;
    return jsonb_build_object(
      'kind', 'asset', 'id', a.id, 'code', a.code, 'name', a.name, 'status', a.status,
      'model', a.model, 'serial', case when staff then a.serial_no end, 'priority', a.priority,
      'room', jsonb_build_object('id', r.id, 'code', r.code, 'name', r.name, 'building', r.building)
    );
  end if;

  select x.id, x.code, x.name, x.floor, x.area_sqft, x.status, b.name as building, t.name as room_type
  into r
  from public.rooms x
  join public.buildings b on b.id = x.building_id
  left join public.room_types t on t.id = x.room_type_id
  where x.organization_id = p_org
    and ((is_uuid and x.id = ref::uuid) or x.qr_key = ref or upper(x.code) = upper(ref))
  limit 1;
  if not found then
    return null;
  end if;
  select l.checked_in_at, l.purpose into mine
  from public.room_access_logs l where l.organization_id = p_org and l.room_id = r.id and l.user_id = me and l.checked_out_at is null;
  select l.user_name, l.checked_out_at into last_use
  from public.room_access_logs l
  where l.organization_id = p_org and l.room_id = r.id and l.checked_out_at is not null and l.user_id is distinct from me
  order by l.checked_out_at desc limit 1;

  return jsonb_build_object(
    'kind', 'room', 'id', r.id, 'code', r.code, 'name', r.name, 'building', r.building, 'floor', r.floor,
    'type', r.room_type, 'area', r.area_sqft, 'status', r.status,
    'occupants', (
      select coalesce(jsonb_agg(case when staff then l.user_name else 'Someone' end), '[]'::jsonb)
      from public.room_access_logs l where l.organization_id = p_org and l.room_id = r.id and l.checked_out_at is null and l.user_id is distinct from me
    ),
    'mine', case when mine.checked_in_at is not null then jsonb_build_object('since', mine.checked_in_at, 'purpose', mine.purpose) end,
    'last_use', case when staff and last_use.checked_out_at is not null then jsonb_build_object('name', last_use.user_name, 'at', last_use.checked_out_at) end,
    'assets', (
      select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'code', x.code, 'name', x.name) order by x.name), '[]'::jsonb)
      from public.assets x where x.organization_id = p_org and x.room_id = r.id and x.status <> 'retired'
    )
  );
end;
$$;

-- Picking a room or an asset by hand: up to 50 matches by name or number.
create function public.field_find(p_org uuid, p_kind text, p_q text default '')
returns table (id uuid, code text, name text, place text)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  q text := '%' || replace(replace(lower(trim(coalesce(p_q, ''))), '%', ''), '_', '') || '%';
begin
  if auth.uid() is null or not exists (select 1 from public.memberships m where m.user_id = auth.uid() and m.organization_id = p_org) then
    raise exception 'Sign in to see this.' using errcode = '42501';
  end if;
  if p_kind = 'asset' then
    return query
    select x.id, x.code, x.name::text, (r.name::text || ' · ' || b.name::text)
    from public.assets x join public.rooms r on r.id = x.room_id join public.buildings b on b.id = r.building_id
    where x.organization_id = p_org and x.status <> 'retired'
      and (lower(x.name::text) like q or lower(x.code) like q or lower(r.name::text) like q)
    order by x.name limit 50;
  else
    return query
    select x.id, x.code, x.name::text, b.name::text
    from public.rooms x join public.buildings b on b.id = x.building_id
    where x.organization_id = p_org and (lower(x.name::text) like q or lower(x.code) like q or lower(b.name::text) like q)
    order by b.name, x.name limit 50;
  end if;
end;
$$;

revoke execute on function public.field_place(uuid, text, text), public.field_find(uuid, text, text) from public, anon;
grant execute on function public.field_place(uuid, text, text), public.field_find(uuid, text, text) to authenticated;
