-- Admins see requisitions (owner, 21-11-2026). The rule also covers their
-- items, approvals, quotations and purchase orders, which read through it.
create or replace function private.can_see_requisition(p_org uuid, p_dept uuid, p_requester uuid, p_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p_org in (select private.my_staff_org_ids())
    and private.org_has_module(p_org, 'procurement')
    and (
      p_requester = (select auth.uid())
      or p_org in (select private.my_org_ids_with_role(array[
           'admin', 'procurement_manager', 'procurement_executive', 'accounts', 'director', 'dean', 'quality_manager']::public.app_role[]))
      or private.heads_department_or_above(p_org, p_dept, (select auth.uid()))
      or exists (
        select 1 from public.approvals a
        where a.entity_table = 'requisitions' and a.entity_id = p_id
          and (a.decided_by = (select auth.uid()) or (a.status = 'pending' and private.approval_can_decide(a, (select auth.uid())))))
    );
$$;
