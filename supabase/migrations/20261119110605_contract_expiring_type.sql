-- Warranty & AMC module (06 §A): the alert for a contract nearing its end.
alter type public.notification_type add value if not exists 'contract_expiring';
