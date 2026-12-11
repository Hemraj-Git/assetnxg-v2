-- Speed review 11-12-2026: procurement visibility worked out once per query
-- instead of once per row. WHO SEES WHAT DOES NOT CHANGE.
--
-- Before: each row of requisitions, and of every table under a requisition
-- (items, quotations, orders, receipts, issues, history, checks, files), ran
-- private.can_see_requisition() for itself, often twice (the child's policy
-- looked its requisition up, and that lookup ran the requisition's policy
-- too). can_see_requisition does about eight lookups, including a walk up
-- the department tree, so a page of a few dozen rows did hundreds.
--
-- After: private.my_visible_requisition_ids() runs can_see_requisition once
-- for each requisition in the client this request is for, and every policy
-- asks "is this row's requisition in that list?". Postgres works the list
-- out once per statement. The same for payment requests (can_see_payment).
--
-- Equivalence, policy by policy:
-- - requisitions: can_see_requisition(row) = id in the list (the list is
--   exactly the requisitions for which can_see_requisition is true; its
--   first test, "a staff member of this client", is the list's filter).
-- - tables with requisition_id: EXISTS (requisition r = row's, can_see(r))
--   = requisition_id in the list. The lookup of r also had the requisitions
--   policy applied, which is can_see(r) again, so nothing else could pass.
-- - tables under a purchase order (po_id): EXISTS (order p, its requisition
--   r, can_see(r)) = po_id in the orders whose requisition is in the list.
-- - lines under a quotation, receipt or issue: the same, one level down.
-- - approvals: the two branches, requisitions and orders, as above.
-- - payments: can_see_payment(org, request) = org in my_payment_org_ids or
--   (org, request) in the payment requests whose approval I decided or can
--   decide now (staff of the client, module on), as can_see_payment says.
-- - procurement files: quotation files and order photos keep their client
--   check (the file's client must be the record's), as their functions did.
--
-- Each list function is SECURITY DEFINER (owner bypasses RLS, so the lists
-- themselves don't recurse into policies), STABLE, with an empty search_path,
-- and only for signed-in users.

-- ─────────────── Lists ───────────────

create or replace function private.my_visible_requisition_ids()
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select r.id
  from public.requisitions r
  where r.organization_id in (select private.my_staff_org_ids())
    and private.can_see_requisition(r.organization_id, r.department_id, r.requester_id, r.id);
$$;

create or replace function private.my_visible_po_ids()
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select p.id
  from public.purchase_orders p
  where p.requisition_id in (select private.my_visible_requisition_ids());
$$;

-- (client, id) pairs: the file policies also check the file's client.
create or replace function private.my_visible_quotations()
returns table (organization_id uuid, id uuid)
language sql
stable
security definer
set search_path = ''
as $$
  select q.organization_id, q.id
  from public.quotations q
  where q.requisition_id in (select private.my_visible_requisition_ids());
$$;

create or replace function private.my_visible_pos()
returns table (organization_id uuid, id uuid)
language sql
stable
security definer
set search_path = ''
as $$
  select p.organization_id, p.id
  from public.purchase_orders p
  where p.requisition_id in (select private.my_visible_requisition_ids());
$$;

create or replace function private.my_visible_receipt_ids()
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select g.id
  from public.goods_receipts g
  where g.po_id in (select private.my_visible_po_ids());
$$;

create or replace function private.my_visible_issue_ids()
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select i.id
  from public.requisition_issues i
  where i.requisition_id in (select private.my_visible_requisition_ids());
$$;

-- Payment requests seen through an approval (the second half of
-- can_see_payment); the first half (my_payment_org_ids) stays in the policies.
create or replace function private.my_approval_payment_requests()
returns table (organization_id uuid, id uuid)
language sql
stable
security definer
set search_path = ''
as $$
  select distinct a.organization_id, a.entity_id
  from public.approvals a
  where a.entity_table = 'payment_requests'
    and a.organization_id in (select private.my_staff_org_ids())
    and private.org_has_module(a.organization_id, 'procurement')
    and (a.decided_by = (select auth.uid()) or (a.status = 'pending' and private.approval_can_decide(a, (select auth.uid()))));
$$;

revoke execute on function
  private.my_visible_requisition_ids(), private.my_visible_po_ids(), private.my_visible_quotations(),
  private.my_visible_pos(), private.my_visible_receipt_ids(), private.my_visible_issue_ids(),
  private.my_approval_payment_requests()
  from public, anon;
grant execute on function
  private.my_visible_requisition_ids(), private.my_visible_po_ids(), private.my_visible_quotations(),
  private.my_visible_pos(), private.my_visible_receipt_ids(), private.my_visible_issue_ids(),
  private.my_approval_payment_requests()
  to authenticated;

-- ─────────────── Policies (read only; writes are unchanged) ───────────────

alter policy "people involved read requisitions" on public.requisitions
  using (id in (select private.my_visible_requisition_ids()));

alter policy "people involved read requisition items" on public.requisition_items
  using (requisition_id in (select private.my_visible_requisition_ids()));
alter policy "people involved read quotations" on public.quotations
  using (requisition_id in (select private.my_visible_requisition_ids()));
alter policy "people involved read purchase orders" on public.purchase_orders
  using (requisition_id in (select private.my_visible_requisition_ids()));
alter policy "people involved read the history" on public.requisition_events
  using (requisition_id in (select private.my_visible_requisition_ids()));
alter policy "people involved read issues" on public.requisition_issues
  using (requisition_id in (select private.my_visible_requisition_ids()));
alter policy "people who see the requisition read its service checks" on public.service_checks
  using (requisition_id in (select private.my_visible_requisition_ids()));

alter policy "people involved read purchase order lines" on public.po_items
  using (po_id in (select private.my_visible_po_ids()));
alter policy "people involved read goods receipts" on public.goods_receipts
  using (po_id in (select private.my_visible_po_ids()));
alter policy "people who see the requisition read its document checks" on public.po_document_checks
  using (po_id in (select private.my_visible_po_ids()));
alter policy "people who see the requisition read its vendor updates" on public.po_vendor_updates
  using (po_id in (select private.my_visible_po_ids()));

alter policy "people involved read quotation lines" on public.quotation_items
  using (quotation_id in (select q.id from private.my_visible_quotations() q));
alter policy "people involved read goods receipt lines" on public.goods_receipt_items
  using (receipt_id in (select private.my_visible_receipt_ids()));
alter policy "people involved read issue lines" on public.requisition_issue_items
  using (issue_id in (select private.my_visible_issue_ids()));

alter policy "people involved read approvals" on public.approvals
  using (
    (entity_table = 'requisitions' and entity_id in (select private.my_visible_requisition_ids()))
    or (entity_table = 'purchase_orders' and entity_id in (select private.my_visible_po_ids()))
  );
alter policy "people who see payments read their approvals" on public.approvals
  using (
    entity_table = 'payment_requests'
    and (
      organization_id in (select private.my_payment_org_ids())
      or (organization_id, entity_id) in (select x.organization_id, x.id from private.my_approval_payment_requests() x)
    )
  );

alter policy "people who see payments read payment requests" on public.payment_requests
  using (
    organization_id in (select private.my_payment_org_ids())
    or (organization_id, id) in (select x.organization_id, x.id from private.my_approval_payment_requests() x)
  );
alter policy "people who see payments read payments made" on public.po_payments
  using (
    organization_id in (select private.my_payment_org_ids())
    or (organization_id, payment_request_id) in (select x.organization_id, x.id from private.my_approval_payment_requests() x)
  );
alter policy "people who see payments read their history" on public.payment_events
  using (
    organization_id in (select private.my_payment_org_ids())
    or (organization_id, payment_request_id) in (select x.organization_id, x.id from private.my_approval_payment_requests() x)
  );

alter policy "people who see the payment read its files" on public.procurement_files
  using (
    entity_table = 'payment_requests'
    and (
      organization_id in (select private.my_payment_org_ids())
      or (organization_id, entity_id) in (select x.organization_id, x.id from private.my_approval_payment_requests() x)
    )
  );
alter policy "people who see the requisition read its quotation files" on public.procurement_files
  using (entity_table = 'quotations' and (organization_id, entity_id) in (select q.organization_id, q.id from private.my_visible_quotations() q));
alter policy "people who see the requisition read its service photos" on public.procurement_files
  using (entity_table = 'purchase_orders' and kind = 'photo' and (organization_id, entity_id) in (select p.organization_id, p.id from private.my_visible_pos() p));
