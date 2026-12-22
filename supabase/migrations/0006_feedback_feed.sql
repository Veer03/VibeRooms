-- VibeRooms community feedback: read-only public projection of feedback.
--
-- The base `feedback` table stays insert-only for clients (no client SELECT,
-- UPDATE, or DELETE policies/grants), so session_id, user_id, and room_id are
-- never exposed through the public API. This view exposes only the fields that
-- are safe to show in the community feedback list.
--
-- Apply this in the Supabase SQL editor (or `supabase db push`).

create or replace view public.feedback_feed
with (security_barrier = true)
as
select
  id,
  category,
  message,
  current_track,
  created_at
from public.feedback;

revoke all on table public.feedback_feed from anon, authenticated;
grant select on table public.feedback_feed to anon, authenticated;
grant select on table public.feedback_feed to service_role;

-- Ask PostgREST to pick up the new view immediately.
notify pgrst, 'reload schema';
