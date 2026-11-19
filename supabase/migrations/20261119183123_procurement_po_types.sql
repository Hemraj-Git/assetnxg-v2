-- Procurement, slice 3: a requisition with its purchase order issued, and the alert for it.
alter type public.requisition_status add value if not exists 'ordered';
alter type public.notification_type add value if not exists 'po_issued';
