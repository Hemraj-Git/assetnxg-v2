-- Speed review 11-12-2026: indexes the database advisor and the code read
-- found missing on tables the app reads often. Indexes only; no data or
-- rules change. Small tables, so each builds in moments.

-- Procurement: lists and the visibility rules join these.
create index if not exists purchase_orders_requisition on public.purchase_orders (requisition_id);
create index if not exists purchase_orders_vendor on public.purchase_orders (vendor_id);
create index if not exists purchase_orders_quotation on public.purchase_orders (quotation_id);
create index if not exists quotations_vendor on public.quotations (vendor_id);
create index if not exists po_items_requisition_item on public.po_items (requisition_item_id);
create index if not exists quotation_items_requisition_item on public.quotation_items (requisition_item_id);
create index if not exists goods_receipt_items_po_item on public.goods_receipt_items (po_item_id);
create index if not exists requisition_items_spare on public.requisition_items (spare_id);
create index if not exists requisitions_department on public.requisitions (department_id);
-- "Decided by me" and "assigned to me" in the approval rules and lists.
create index if not exists approvals_decided_by on public.approvals (decided_by);
create index if not exists approvals_assignee on public.approvals (assignee_id);

-- Work: the next job of a schedule is found by its source on every completion.
create index if not exists work_orders_source on public.work_orders (source_id);
create index if not exists schedules_org_asset on public.schedules (organization_id, asset_id);

-- The daily reminders check "already sent today?" by person, client, type and
-- time; the bell's index leaves out dismissed rows, so it can't answer that.
create index if not exists notifications_sent_check on public.notifications (user_id, organization_id, type, created_at);
