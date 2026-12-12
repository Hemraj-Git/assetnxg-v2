-- A service request completes when its work is accepted, not when goods are
-- issued: its history now says so. Only the completion sentence changes; the
-- rest is the function as in 20261127182906_procurement_inventory_review.sql.
create or replace function private.requisition_event_trigger()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  q record;
begin
  if tg_op = 'INSERT' then
    perform private.log_requisition_event(new.organization_id, new.id, 'created',
      'Requisition created' || case when new.urgent then ' (urgent)' else '' end, 'requisitions', new.id, null);
    return new;
  end if;
  if new.status is distinct from old.status then
    if new.status = 'submitted' then
      perform private.log_requisition_event(new.organization_id, new.id, 'submitted',
        case when old.status = 'returned' then 'Changed and sent for approval again' else 'Sent for approval' end ||
        case when new.urgent then ' (urgent)' else '' end, 'requisitions', new.id, new.estimated_total);
    elsif new.status = 'selection_pending' and old.status = 'need_approved' then
      perform private.log_requisition_event(new.organization_id, new.id, 'sent_to_hod',
        'Quotations sent to the HOD to select one (' ||
        (select count(*) from public.quotations x where x.requisition_id = new.id and x.status = 'received') || ' received)',
        'requisitions', new.id, null);
    elsif new.status = 'completed' then
      perform private.log_requisition_event(new.organization_id, new.id, 'completed',
        case when new.kind = 'service' then 'Completed: the work is accepted' else 'Completed: everything received has been issued' end,
        'requisitions', new.id, null);
    elsif new.status = 'cancelled' then
      perform private.log_requisition_event(new.organization_id, new.id, 'withdrawn',
        'Withdrawn' || coalesce(': “' || new.closed_reason || '”', ''), 'requisitions', new.id, null);
    end if;
  end if;
  if new.chosen_quotation_id is not null and new.chosen_quotation_id is distinct from old.chosen_quotation_id then
    select x.code, x.total, v.name as vendor into q
    from public.quotations x join public.vendors v on v.id = x.vendor_id where x.id = new.chosen_quotation_id;
    perform private.log_requisition_event(new.organization_id, new.id, 'selected',
      'Selected ' || coalesce(q.vendor, 'a vendor') || ' (' || coalesce(q.code, '') || ')' ||
      coalesce(': “' || new.chosen_reason || '”', ''), 'quotations', new.chosen_quotation_id, q.total);
    if new.chosen_by is distinct from new.requester_id then
      perform private.notify(new.organization_id, new.requester_id, 'procurement_update', 'Vendor selected: ' || new.code,
        new.title || ' · ' || coalesce(q.vendor, 'a vendor') || ' · now with the approvers', 'requisitions', new.id, new.code);
    end if;
  end if;
  return new;
end;
$$;
