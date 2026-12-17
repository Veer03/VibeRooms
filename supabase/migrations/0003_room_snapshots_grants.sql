-- VibeRooms Phase 2.5 fix: grant table privileges to the server role.
--
-- Postgres checks table grants before RLS, so service_role needs explicit
-- privileges on room_snapshots even though it has BYPASSRLS. RLS stays enabled
-- with no policies, so no client role can read or write these snapshots.
--
-- Apply this in the Supabase SQL editor (or `supabase db push`).

grant select, insert, update, delete
  on table public.room_snapshots
  to service_role;
