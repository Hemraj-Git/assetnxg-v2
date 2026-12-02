-- AssetNXG v2 · fix: a role step can be decided only by someone with the role.
--
-- A step given to a role has no assignee, so "assignee_id = p_user" was null,
-- not false. For a person without the role the whole answer became null, and
-- "if not <null>" in decide_approval and choose_quotation let them through.
-- Found by procurement_payments.sql (a Director approving the Dean's step).
--
-- Changes one function, nothing else. It now always answers true or false, so
-- every caller is corrected. No table, policy, grant or row changes.
create or replace function private.approval_can_decide(a public.approvals, p_user uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    p_user is not null
    and private.is_staff_member(a.organization_id, p_user)
    and (
      coalesce(a.assignee_id = p_user, false)
      or (a.assignee_id is null and exists (
            select 1 from public.memberships m
            where m.organization_id = a.organization_id and m.user_id = p_user and m.roles && a.roles))
      or (a.assignee_id is not null and exists (
            select 1 from public.approval_delegations d
            where d.organization_id = a.organization_id and d.from_user_id = a.assignee_id and d.to_user_id = p_user
              and private.org_today(a.organization_id) between d.starts_on and d.ends_on))
    )
    and p_user is distinct from private.approval_requester(a.entity_table, a.entity_id)
    and not (a.entity_table = 'payment_requests' and private.asked_for_payment(a.entity_id, p_user))
    and not (
      a.stage <> 'selection'
      and coalesce((select s.one_approval_per_person from public.procurement_settings s where s.organization_id = a.organization_id), true)
      and exists (
        select 1 from public.approvals x
        where x.entity_table = a.entity_table and x.entity_id = a.entity_id and x.round = a.round
          and x.id <> a.id and x.status = 'approved' and x.decided_by = p_user and x.stage <> 'selection')
    ), false);
$$;
