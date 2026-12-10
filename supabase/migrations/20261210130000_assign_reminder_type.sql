-- A new kind of notification: work that still needs someone assigned
-- (owner, 09-12-2026). On its own: a new enum value must be committed before
-- a function can use it (as in 20261121071037_procurement_store_types.sql).
alter type public.notification_type add value if not exists 'needs_assignee';
