-- Procurement, slice 1: saving a requisition draft (06 §B 5.1).
-- Applied by the owner in the SQL editor on 19-11-2026: it replaces a
-- draft's items, which the migration tool won't apply.

-- Add or change a draft (or a sent-back one). Items replace the old ones.
create function public.save_requisition(p_org uuid, p_id uuid, p_title text, p_justification text, p_needed_by date, p_items jsonb)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_dept uuid;
  r public.requisitions;
  v_id uuid;
  it record;
  v_qty numeric;
  v_cost numeric;
  v_spare uuid;
  v_total numeric := 0;
begin
  if not private.org_has_module(p_org, 'procurement') then
    raise exception 'Procurement isn''t switched on for this organisation.' using errcode = '42501';
  end if;
  if not (p_org in (select private.my_staff_org_ids())) then
    raise exception 'Only staff raise requisitions.' using errcode = '42501';
  end if;
  if length(trim(coalesce(p_title, ''))) not between 1 and 160 then
    raise exception 'Give it a short title (up to 160 characters).' using errcode = '22023';
  end if;
  if length(coalesce(p_justification, '')) > 2000 then
    raise exception 'Keep the reason under 2,000 characters.' using errcode = '22023';
  end if;
  if p_needed_by is not null and p_needed_by < private.org_today(p_org) then
    raise exception 'The "needed by" date has passed.' using errcode = '22023';
  end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'Add at least one item.' using errcode = '22023';
  end if;
  if jsonb_array_length(p_items) > 50 then
    raise exception 'Up to 50 items on one requisition.' using errcode = '22023';
  end if;

  if p_id is null then
    select m.department_id into v_dept from public.memberships m where m.organization_id = p_org and m.user_id = (select auth.uid());
    if v_dept is null then
      raise exception 'You aren''t in a department yet. Ask an Admin to add you to one.' using errcode = '22023';
    end if;
    insert into public.requisitions (organization_id, department_id, requester_id, title, justification, needed_by)
    values (p_org, v_dept, (select auth.uid()), trim(p_title), nullif(trim(coalesce(p_justification, '')), ''), p_needed_by)
    returning id into v_id;
  else
    select * into r from public.requisitions where id = p_id and organization_id = p_org for update;
    if not found or r.requester_id is distinct from (select auth.uid()) then
      raise exception 'Only the person who raised it can change it.' using errcode = '42501';
    end if;
    if r.status not in ('draft', 'returned') then
      raise exception 'It can''t be changed while it is with the approvers.' using errcode = '22023';
    end if;
    update public.requisitions
    set title = trim(p_title), justification = nullif(trim(coalesce(p_justification, '')), ''), needed_by = p_needed_by
    where id = p_id;
    delete from public.requisition_items where requisition_id = p_id;
    v_id := p_id;
  end if;

  for it in select e.value, e.ordinality from jsonb_array_elements(p_items) with ordinality e loop
    if length(trim(coalesce(it.value ->> 'description', ''))) not between 1 and 300 then
      raise exception 'Item %: say what is needed.', it.ordinality using errcode = '22023';
    end if;
    if coalesce(it.value ->> 'quantity', '') !~ '^\d{1,9}(\.\d{1,3})?$' or (it.value ->> 'quantity')::numeric <= 0 then
      raise exception 'Item %: enter how many.', it.ordinality using errcode = '22023';
    end if;
    if coalesce(it.value ->> 'est_unit_cost', '0') !~ '^\d{1,12}(\.\d{1,2})?$' then
      raise exception 'Item %: enter the estimated cost per unit, or 0 if not known.', it.ordinality using errcode = '22023';
    end if;
    v_qty := (it.value ->> 'quantity')::numeric;
    v_cost := coalesce(nullif(it.value ->> 'est_unit_cost', ''), '0')::numeric;
    v_spare := null;
    if nullif(it.value ->> 'spare_id', '') is not null then
      select sp.id into v_spare from public.spares sp
      where sp.organization_id = p_org and sp.id::text = it.value ->> 'spare_id';
      if v_spare is null then
        raise exception 'Item %: that spare isn''t in this organisation''s stock.', it.ordinality using errcode = '22023';
      end if;
    end if;
    insert into public.requisition_items (organization_id, requisition_id, line_no, description, specs, quantity, unit, est_unit_cost, spare_id)
    values (p_org, v_id, it.ordinality, trim(it.value ->> 'description'),
            nullif(trim(coalesce(it.value ->> 'specs', '')), ''), v_qty,
            coalesce(nullif(trim(coalesce(it.value ->> 'unit', '')), ''), 'nos'), v_cost, v_spare);
    v_total := v_total + v_qty * v_cost;
  end loop;

  update public.requisitions set estimated_total = round(v_total, 2) where id = v_id;
  return v_id;
end;
$$;

revoke execute on function public.save_requisition(uuid, uuid, text, text, date, jsonb) from public, anon;
grant execute on function public.save_requisition(uuid, uuid, text, text, date, jsonb) to authenticated;
