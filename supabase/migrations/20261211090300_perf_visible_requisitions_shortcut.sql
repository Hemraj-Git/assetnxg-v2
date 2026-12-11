-- Speed review 11-12-2026, follow-up to 20261211090100: a shortcut in the
-- "requisitions I can see" list. WHO SEES WHAT DOES NOT CHANGE.
--
-- can_see_requisition is true for anyone with one of the roles that see
-- every requisition of their client (Admin, Procurement Manager and
-- Executive, Accounts, Director, Dean), when they are staff there and the
-- client has procurement. For them the list is simply every requisition of
-- that client: no per-requisition check. Everyone else (the requester, a
-- department head, an approver) keeps the full check, requisition by
-- requisition, exactly as before.
--
-- Measured on the live data before this change (48 members, read only):
-- the same list for every member, in 277 ms instead of 469 ms summed; the
-- gap grows with the number of requisitions.

create or replace function private.my_visible_requisition_ids()
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  -- The roles that see every requisition of their client.
  select r.id
  from public.requisitions r
  where r.organization_id in (
          select o from private.my_org_ids_with_role(array[
            'admin', 'procurement_manager', 'procurement_executive', 'accounts', 'director', 'dean']::public.app_role[]) o
          where private.org_has_module(o, 'procurement'))
    and r.organization_id in (select private.my_staff_org_ids())
  union
  -- Everyone else: the full check, one requisition at a time.
  select r.id
  from public.requisitions r
  where r.organization_id in (select private.my_staff_org_ids())
    and r.organization_id not in (select private.my_org_ids_with_role(array[
          'admin', 'procurement_manager', 'procurement_executive', 'accounts', 'director', 'dean']::public.app_role[]))
    and private.can_see_requisition(r.organization_id, r.department_id, r.requester_id, r.id);
$$;
