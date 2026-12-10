-- Room occupancy on the Admin dashboard, live (owner, 09-12-2026): check-ins
-- and check-outs are sent to the browser as they happen. RLS still decides
-- who receives a row (staff of that client; a guest only their own).
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'room_access_logs'
  ) then
    alter publication supabase_realtime add table public.room_access_logs;
  end if;
end;
$$;
