-- Procurement, slice 4: alerts for goods received and equipment to register.
alter type public.notification_type add value if not exists 'goods_received';
alter type public.notification_type add value if not exists 'asset_to_register';
