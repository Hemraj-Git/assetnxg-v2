-- Procurement, slice 5: alerts for an invoice sent to Accounts, and paid.
alter type public.notification_type add value if not exists 'invoice_forwarded';
alter type public.notification_type add value if not exists 'invoice_paid';
