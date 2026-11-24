-- Procurement, the new workflow (owner, 24-11-2026): new statuses. Added in
-- their own migration so the next one can use them.
alter type public.requisition_status add value if not exists 'selection_pending';
alter type public.requisition_status add value if not exists 'completed';
alter type public.po_status add value if not exists 'pending_approval';
alter type public.po_status add value if not exists 'approved';
