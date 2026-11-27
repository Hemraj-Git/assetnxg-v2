-- Fix (28-11-2026): issuing a request with no equipment failed ("record v_room is not
-- assigned yet"): the room is only read for equipment now. Found by
-- supabase/tests/procurement_workflow.sql.

create or replace function public.issue_to_requester(p_org uuid, p_req uuid, p_lines jsonb, p_note text)
returns public.requisition_status
language plpgsql
security definer
set search_path = ''
as $$
declare
  r public.requisitions;
  it record;
  l public.requisition_items;
  v_issue uuid;
  v_code text;
  v_qty integer;
  v_left numeric;
  v_given text := '';
  v_note text := nullif(left(trim(coalesce(p_note, '')), 500), '');
  v_room record;
  v_installed date;
  v_purchase date;
  v_assets uuid[];
  v_codes text;
  v_where text;
  v_today date := private.org_today(p_org);
  v_serial text;
  k integer;
begin
  if not private.handles_receipts(p_org) then
    raise exception 'Only the Procurement Executive (or Manager) issues goods.' using errcode = '42501';
  end if;
  if not private.org_has_module(p_org, 'spares') then
    raise exception 'Switch on Spares & inventory first: goods are issued from the inventory.' using errcode = '22023';
  end if;
  select * into r from public.requisitions where id = p_req and organization_id = p_org for update;
  if not found then
    raise exception 'That requisition no longer exists.' using errcode = '22023';
  end if;
  if r.status <> 'ordered' then
    raise exception 'Goods are issued once they have been received and added to the inventory.' using errcode = '22023';
  end if;
  if jsonb_typeof(p_lines) is distinct from 'array' then
    raise exception 'Enter how many you are giving.' using errcode = '22023';
  end if;

  for it in select e.value from jsonb_array_elements(p_lines) e loop
    select * into l from public.requisition_items i where i.requisition_id = p_req and i.id::text = it.value ->> 'requisition_item_id' for update;
    if not found then
      raise exception 'That item isn''t on this request. Refresh the page.' using errcode = '22023';
    end if;
    if coalesce(nullif(it.value ->> 'quantity', ''), '0') !~ '^\d{1,6}$' then
      raise exception 'Item % (%): enter how many, as a whole number.', l.line_no, l.description using errcode = '22023';
    end if;
    v_qty := coalesce(nullif(it.value ->> 'quantity', ''), '0')::integer;
    continue when v_qty = 0;
    v_left := private.requisition_item_stocked(l.id) - l.issued_qty;
    if v_qty > v_left then
      raise exception 'Item % (%): only % in the inventory and not yet issued. Add received goods to the inventory first.',
        l.line_no, l.description, v_left using errcode = '22023';
    end if;
    if l.spare_id is null then
      raise exception 'Item % (%): it isn''t in the inventory yet.', l.line_no, l.description using errcode = '22023';
    end if;
    if v_issue is null then
      insert into public.requisition_issues (organization_id, requisition_id, note) values (p_org, p_req, v_note)
      returning id, code into v_issue, v_code;
    end if;

    v_assets := '{}';
    v_where := '';
    if private.requisition_item_is_equipment(l.id) then
      -- Equipment: each unit becomes an asset in the room chosen.
      select rm.id, rm.name, rm.code into v_room from public.rooms rm
      where rm.organization_id = p_org and rm.id::text = it.value ->> 'room_id';
      if v_room.id is null then
        raise exception 'Item % (%): choose the room or area where it goes. It becomes an asset there.', l.line_no, l.description
          using errcode = '22023';
      end if;
      if nullif(it.value ->> 'installed_on', '') is null then
        v_installed := v_today;
      elsif (it.value ->> 'installed_on') !~ '^\d{4}-\d{2}-\d{2}$' then
        raise exception 'Item % (%): the installation date is not a date.', l.line_no, l.description using errcode = '22023';
      else
        v_installed := (it.value ->> 'installed_on')::date;
      end if;
      select s.purchase_date into v_purchase from public.spares s where s.id = l.spare_id;
      if v_installed > v_today then
        raise exception 'Item % (%): the installation date can''t be in the future.', l.line_no, l.description using errcode = '22023';
      end if;
      if v_purchase is not null and v_installed < v_purchase then
        raise exception 'Item % (%): the installation date can''t be before the goods arrived (%).', l.line_no, l.description,
          to_char(v_purchase, 'DD-MM-YYYY') using errcode = '22023';
      end if;
      if jsonb_typeof(it.value -> 'serials') = 'array' and jsonb_array_length(it.value -> 'serials') > v_qty then
        raise exception 'Item % (%): more serial numbers than units.', l.line_no, l.description using errcode = '22023';
      end if;
      for k in 1 .. v_qty loop
        v_serial := case when jsonb_typeof(it.value -> 'serials') = 'array' then left(it.value -> 'serials' ->> (k - 1), 80) end;
        begin
          v_assets := v_assets || private.spare_to_asset(p_org, l.spare_id, v_room.id, v_serial, v_installed,
            v_code || ' · ' || r.code || ' · ' || coalesce(private.person_name(r.requester_id), 'requester'));
        exception when invalid_parameter_value or unique_violation then
          raise exception 'Item % (%): %', l.line_no, l.description, sqlerrm using errcode = '22023';
        end;
      end loop;
      select string_agg(a.code, ', ' order by a.code) into v_codes from public.assets a where a.id = any (v_assets);
      v_where := ' as ' || v_codes || ' in ' || v_room.name || coalesce(' (' || v_room.code || ')', '');
    else
      begin
        insert into public.stock_movements (organization_id, spare_id, change, reason, note)
        values (p_org, l.spare_id, -v_qty, 'issued',
                left(v_code || ' · ' || r.code || ' · ' || coalesce(private.person_name(r.requester_id), 'requester'), 200));
      exception when invalid_parameter_value then
        raise exception 'Item % (%): %', l.line_no, l.description, sqlerrm using errcode = '22023';
      end;
    end if;

    insert into public.requisition_issue_items (organization_id, issue_id, requisition_item_id, spare_id, quantity, asset_ids)
    values (p_org, v_issue, l.id, l.spare_id, v_qty, v_assets);
    update public.requisition_items set issued_qty = issued_qty + v_qty where id = l.id;
    v_given := v_given || case when v_given = '' then '' else ', ' end || v_qty || ' × ' || l.description || v_where;
  end loop;
  if v_issue is null then
    raise exception 'Enter how many you are giving on at least one item.' using errcode = '22023';
  end if;

  perform private.log_requisition_event(p_org, r.id, 'issued',
    'Issued to ' || coalesce(private.person_name(r.requester_id), 'the requester') || ' (' || v_code || '): ' || v_given ||
    coalesce(' · “' || v_note || '”', ''), 'requisition_issues', v_issue, null);
  perform private.notify(p_org, r.requester_id, 'material_issued', 'Ready to collect: ' || r.code,
    left(v_given, 300), 'requisitions', r.id, r.code);
  perform private.complete_if_issued(r.id);
  return (select status from public.requisitions where id = p_req);
end;
$$;
