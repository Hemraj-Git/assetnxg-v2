-- Procurement: the approval steps the signed-in person can decide now (the
-- same rule decide_approval uses), for the "Waiting for me" lists.
create function public.my_pending_approvals(p_org uuid)
returns table (approval_id uuid, entity_table text, entity_id uuid)
language sql
stable
security definer
set search_path = ''
as $$
  select a.id, a.entity_table, a.entity_id
  from public.approvals a
  where a.organization_id = p_org
    and a.status = 'pending'
    and p_org in (select private.my_staff_org_ids())
    and private.org_has_module(p_org, 'procurement')
    and private.approval_can_decide(a, (select auth.uid()));
$$;

revoke execute on function public.my_pending_approvals(uuid) from public, anon;
grant execute on function public.my_pending_approvals(uuid) to authenticated;
