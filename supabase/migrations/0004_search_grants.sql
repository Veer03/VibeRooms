-- VibeRooms Phase 2.6: grant table privileges to the server role for search
-- cache + YouTube quota bookkeeping.
--
-- Postgres checks table grants before RLS, so service_role needs explicit
-- privileges on search_cache and quota_log even though it has BYPASSRLS.
-- RLS stays enabled with no policies, so no client role can read or write them.
--
-- Apply this in the Supabase SQL editor (or `supabase db push`).

grant select, insert, update, delete
  on table public.search_cache
  to service_role;

grant select, insert, update, delete
  on table public.quota_log
  to service_role;
