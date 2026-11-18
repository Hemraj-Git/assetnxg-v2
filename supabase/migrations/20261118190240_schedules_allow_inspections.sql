-- AssetNXG v2 · schedules can run inspection checklists too
-- PM schedules were limited to kind 'pm' until inspections existed. The
-- inspections slice lets a schedule run an inspection checklist (the next
-- inspection is made when one is completed).
--
-- Run by the owner in the Supabase SQL editor (the MCP tool declines this
-- statement); then recorded in supabase_migrations.schema_migrations.

alter table public.schedules drop constraint schedules_kind_check;
