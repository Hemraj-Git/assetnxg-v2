-- Procurement (06 §B): approval alerts.
alter type public.notification_type add value if not exists 'approval_requested';
alter type public.notification_type add value if not exists 'approval_returned';
alter type public.notification_type add value if not exists 'approval_rejected';
alter type public.notification_type add value if not exists 'requisition_approved';
