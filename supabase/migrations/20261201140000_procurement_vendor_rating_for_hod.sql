-- Procurement (owner, 01-12-2026): the HOD sees a vendor's average when
-- selecting a quotation, and Past Performance is left out of a vendor's first
-- evaluation. Run after 20261201130000.
--
-- Changes to what is live:
--   * vendor_evaluations.past_performance may be empty;
--   * vendor_evaluations.average is calculated from the five others when it is
--     empty (the table is rewritten; it had no rows on 01-12-2026);
--   * save_vendor_evaluation is replaced: Past Performance is needed only when
--     the vendor has an earlier evaluation, and is ignored on the first one;
--   * a new function, vendor_ratings_for_requisition.
-- Nothing is dropped, no row is changed, and no policy is changed: the HOD
-- still can't read evaluations or remarks, only the figures the new function
-- gives, and only for the requisition they select for.

alter table public.vendor_evaluations alter column past_performance drop not null;
alter table public.vendor_evaluations alter column average set expression as
  (round((quality + price + delivery + support + compliance + coalesce(past_performance, 0))::numeric
         / (case when past_performance is null then 5 else 6 end), 2));
comment on column public.vendor_evaluations.past_performance is 'Empty on the vendor''s first evaluation: there is no past to rate.';

create or replace function public.save_vendor_evaluation(p_org uuid, p_po uuid, p_ratings jsonb, p_remarks text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  p public.purchase_orders;
  r public.requisitions;
  e public.vendor_evaluations;
  k text;
  v_remarks text := nullif(left(trim(coalesce(p_remarks, '')), 1000), '');
  v_found boolean;
  v_earlier boolean;
  v_past smallint;
  v_id uuid;
begin
  if not private.handles_quotations(p_org) then
    raise exception 'Only the Procurement Executive or Manager evaluates a vendor.' using errcode = '42501';
  end if;
  select * into p from public.purchase_orders where id = p_po and organization_id = p_org for update;
  if not found then
    raise exception 'That purchase order no longer exists.' using errcode = '22023';
  end if;
  select * into r from public.requisitions where id = p.requisition_id;
  if r.status <> 'completed' then
    raise exception 'The vendor is evaluated once the requisition is completed.' using errcode = '22023';
  end if;
  if r.requester_id is not distinct from (select auth.uid()) then
    raise exception 'You raised this requisition, so someone else evaluates the vendor.' using errcode = '42501';
  end if;
  foreach k in array array['quality', 'price', 'delivery', 'support', 'compliance'] loop
    if coalesce(p_ratings ->> k, '') !~ '^[1-5]$' then
      raise exception 'Rate every criterion from 1 to 5.' using errcode = '22023';
    end if;
  end loop;
  if v_remarks is null then
    raise exception 'Write your remarks.' using errcode = '22023';
  end if;
  -- One at a time per vendor, so two orders can't both be its first.
  perform 1 from public.vendors v where v.id = p.vendor_id for no key update;
  select * into e from public.vendor_evaluations where po_id = p_po for update;
  v_found := found;
  if v_found and not private.has_role(p_org, 'procurement_manager') then
    raise exception 'It has been evaluated. Only the Procurement Manager corrects an evaluation.' using errcode = '42501';
  end if;
  v_earlier := exists (
    select 1 from public.vendor_evaluations x
    where x.vendor_id = p.vendor_id and x.po_id <> p_po and (not v_found or x.evaluated_at < e.evaluated_at));
  if v_earlier then
    if coalesce(p_ratings ->> 'past_performance', '') !~ '^[1-5]$' then
      raise exception 'This vendor has an earlier evaluation, so rate Past Performance too. Refresh the page if you don''t see it.' using errcode = '22023';
    end if;
    v_past := (p_ratings ->> 'past_performance')::smallint;
  end if;
  if v_found then
    update public.vendor_evaluations
    set quality = (p_ratings ->> 'quality')::smallint, price = (p_ratings ->> 'price')::smallint,
        delivery = (p_ratings ->> 'delivery')::smallint, support = (p_ratings ->> 'support')::smallint,
        compliance = (p_ratings ->> 'compliance')::smallint, past_performance = v_past,
        remarks = v_remarks, corrected_by = (select auth.uid()), corrected_at = now()
    where id = e.id;
    return e.id;
  end if;
  -- clock_timestamp: taken after the lock, so the order of evaluations is right.
  insert into public.vendor_evaluations (organization_id, po_id, vendor_id, quality, price, delivery, support, compliance, past_performance, remarks, evaluated_by, evaluated_at)
  values (p_org, p_po, p.vendor_id, (p_ratings ->> 'quality')::smallint, (p_ratings ->> 'price')::smallint,
          (p_ratings ->> 'delivery')::smallint, (p_ratings ->> 'support')::smallint, (p_ratings ->> 'compliance')::smallint,
          v_past, v_remarks, (select auth.uid()), clock_timestamp())
  returning id into v_id;
  -- The requester reads this history, so it doesn't say the rating.
  perform private.log_requisition_event(p_org, r.id, 'vendor_evaluated', 'The vendor was evaluated', 'purchase_orders', p.id, null);
  return v_id;
end;
$$;

-- For the quotation comparison: each quoting vendor's average, how many orders
-- it is over, and how many orders the vendor has had (this requisition's own
-- order isn't counted). For the procurement roles and Admins, and whoever
-- selects (or selected) the quotation: the HOD, or the person acting for them.
-- Nothing for anyone else, the requester included.
create function public.vendor_ratings_for_requisition(p_org uuid, p_requisition uuid)
returns table (vendor_id uuid, average numeric, rated integer, orders integer)
language sql
stable
security definer
set search_path = ''
as $$
  with req as (
    select r.id, r.organization_id from public.requisitions r
    where r.id = p_requisition and r.organization_id = p_org
      and p_org in (select private.my_staff_org_ids())
      and private.org_has_module(p_org, 'procurement')
      and (
        p_org in (select private.my_payment_org_ids())
        or exists (
          select 1 from public.approvals a
          where a.entity_table = 'requisitions' and a.entity_id = r.id and a.stage = 'selection'
            and (a.decided_by = (select auth.uid())
                 or (a.status = 'pending' and private.approval_can_decide(a, (select auth.uid()))))))
  ),
  quoting as (select distinct q.vendor_id from public.quotations q join req on req.id = q.requisition_id)
  select v.vendor_id,
    (select round(avg((e.quality + e.price + e.delivery + e.support + e.compliance + coalesce(e.past_performance, 0))::numeric
                      / (case when e.past_performance is null then 5 else 6 end)), 2)
     from public.vendor_evaluations e join public.purchase_orders p on p.id = e.po_id
     where e.vendor_id = v.vendor_id and e.organization_id = p_org and p.requisition_id <> p_requisition),
    (select count(*)::integer
     from public.vendor_evaluations e join public.purchase_orders p on p.id = e.po_id
     where e.vendor_id = v.vendor_id and e.organization_id = p_org and p.requisition_id <> p_requisition),
    (select count(*)::integer from public.purchase_orders p
     where p.vendor_id = v.vendor_id and p.organization_id = p_org and p.requisition_id <> p_requisition
       and p.status in ('issued', 'acknowledged', 'part_received', 'received', 'closed'))
  from quoting v;
$$;
revoke execute on function public.vendor_ratings_for_requisition(uuid, uuid) from public, anon;
grant execute on function public.vendor_ratings_for_requisition(uuid, uuid) to authenticated;
