-- The HOD changes items before approving the need (owner, 10-12-2026).
--
-- At the need step, whoever holds the pending approval (the HOD, a stand-in
-- or the head above) may change an item's quantity (up or down), description
-- and specification, then approve. A reason is needed. All in one call, so
-- there is never a change without the approval, or the reverse:
--   · each changed value goes into the request's history, old → new, with
--     the reason;
--   · the estimate is worked out again;
--   · the requester is told;
--   · then decide_approval approves as usual (its own checks run too).
-- Items can't be added or removed, nor their kind, unit or estimated cost
-- changed: for those the request is sent back to the requester.

create or replace function public.amend_need_and_approve(p_org uuid, p_approval uuid, p_items jsonb, p_reason text)
returns public.requisition_status
language plpgsql
security definer
set search_path = ''
as $$
declare
  a public.approvals;
  r public.requisitions;
  l public.requisition_items;
  it record;
  v_me uuid := (select auth.uid());
  v_reason text := nullif(trim(coalesce(p_reason, '')), '');
  v_qty numeric;
  v_desc text;
  v_specs text;
  v_parts text[];
  v_changes integer := 0;
  v_seen uuid[] := '{}';
  v_old_total numeric;
  v_new_total numeric;
begin
  select * into a from public.approvals where id = p_approval and organization_id = p_org;
  if not found or not private.org_has_module(p_org, 'procurement') then
    raise exception 'This approval no longer exists.' using errcode = '42501';
  end if;
  if a.entity_table <> 'requisitions' or a.stage <> 'need' then
    raise exception 'Items can only be changed when approving the need.' using errcode = '22023';
  end if;
  select * into r from public.requisitions where id = a.entity_id and organization_id = p_org for update;
  select * into a from public.approvals where id = p_approval for update;
  if a.status <> 'pending' then
    raise exception 'This step has already been decided.' using errcode = '22023';
  end if;
  if v_me is not distinct from r.requester_id then
    raise exception 'You raised this request, so someone else has to approve it.' using errcode = '42501';
  end if;
  if not private.approval_can_decide(a, v_me) then
    raise exception 'This step is for %.', coalesce(private.person_name(a.assignee_id),
      (select string_agg(private.role_label(x), ' or ') from unnest(a.roles) x)) using errcode = '42501';
  end if;
  if v_reason is null then
    raise exception 'Say why you changed the items.' using errcode = '22023';
  end if;
  if length(v_reason) > 1000 then
    raise exception 'Keep the reason under 1,000 characters.' using errcode = '22023';
  end if;
  if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'Nothing was changed: approve it as it is.' using errcode = '22023';
  end if;

  v_old_total := r.estimated_total;

  for it in select e.value from jsonb_array_elements(p_items) e loop
    select * into l from public.requisition_items i
    where i.requisition_id = r.id and i.id::text = it.value ->> 'id' for update;
    if not found then
      raise exception 'That item isn''t on this request. Refresh the page.' using errcode = '22023';
    end if;
    if l.id = any (v_seen) then
      raise exception 'Item % is listed twice.', l.line_no using errcode = '22023';
    end if;
    v_seen := v_seen || l.id;

    v_qty := l.quantity;
    if it.value ? 'quantity' then
      if coalesce(it.value ->> 'quantity', '') !~ '^\d{1,9}(\.\d{1,2})?$' or (it.value ->> 'quantity')::numeric <= 0 then
        raise exception 'Item % (%): enter how many (up to 2 decimals).', l.line_no, l.description using errcode = '22023';
      end if;
      v_qty := (it.value ->> 'quantity')::numeric;
      if l.item_type = 'asset' and v_qty <> trunc(v_qty) then
        raise exception 'Item % (%): assets are whole units.', l.line_no, l.description using errcode = '22023';
      end if;
    end if;
    v_desc := l.description;
    if it.value ? 'description' then
      v_desc := trim(coalesce(it.value ->> 'description', ''));
      if length(v_desc) not between 1 and 300 then
        raise exception 'Item %: say what is needed (up to 300 characters).', l.line_no using errcode = '22023';
      end if;
    end if;
    v_specs := l.specs;
    if it.value ? 'specs' then
      v_specs := nullif(trim(coalesce(it.value ->> 'specs', '')), '');
      if length(coalesce(v_specs, '')) > 1000 then
        raise exception 'Item %: keep the specification under 1,000 characters.', l.line_no using errcode = '22023';
      end if;
    end if;

    v_parts := '{}';
    if v_qty <> l.quantity then
      v_parts := v_parts || ('quantity ' || private.qty_text(l.quantity) || ' → ' || private.qty_text(v_qty));
    end if;
    if v_desc <> l.description then
      v_parts := v_parts || ('“' || l.description || '” → “' || v_desc || '”');
    end if;
    if v_specs is distinct from l.specs then
      v_parts := v_parts || ('specification “' || coalesce(l.specs, '—') || '” → “' || coalesce(v_specs, '—') || '”');
    end if;
    continue when cardinality(v_parts) = 0;

    update public.requisition_items set quantity = v_qty, description = v_desc, specs = v_specs where id = l.id;
    perform private.log_requisition_event(p_org, r.id, 'amended',
      private.person_name(v_me) || ' changed item ' || l.line_no || ' (' || l.description || '): ' || array_to_string(v_parts, '; '),
      'requisitions', r.id, null);
    v_changes := v_changes + 1;
  end loop;

  if v_changes = 0 then
    raise exception 'Nothing was changed: approve it as it is.' using errcode = '22023';
  end if;

  select round(coalesce(sum(i.quantity * i.est_unit_cost), 0), 2) into v_new_total
  from public.requisition_items i where i.requisition_id = r.id;
  update public.requisitions set estimated_total = v_new_total where id = r.id;
  perform private.log_requisition_event(p_org, r.id, 'amended',
    'Why the items were changed: “' || v_reason || '”', 'requisitions', r.id,
    case when v_new_total <> v_old_total then v_new_total end);

  perform private.notify(p_org, r.requester_id, 'procurement_update', 'Changed by your HOD: ' || r.code,
    left(private.person_name(v_me) || ' changed ' || v_changes || ' item' || case when v_changes = 1 then '' else 's' end
      || ' before approving: ' || v_reason, 300),
    'requisitions', r.id, r.code);

  return public.decide_approval(p_org, p_approval, 'approve', v_reason);
end;
$$;

revoke execute on function public.amend_need_and_approve(uuid, uuid, jsonb, text) from public, anon;
grant execute on function public.amend_need_and_approve(uuid, uuid, jsonb, text) to authenticated;
