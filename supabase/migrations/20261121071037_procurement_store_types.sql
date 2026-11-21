-- Procurement, slice 6: alerts for store requests and stock counts.
alter type public.notification_type add value if not exists 'material_requested';
alter type public.notification_type add value if not exists 'material_issued';
alter type public.notification_type add value if not exists 'stock_count_due';
alter type public.notification_type add value if not exists 'stock_count_finished';
