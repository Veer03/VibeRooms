-- VibeRooms feedback: direct, insert-only submissions from the Vite client.
--
-- Guests are anonymous, so a row carries either a Supabase auth user id or the
-- browser's guest session id. RLS allows INSERT only; there are no client
-- SELECT/UPDATE/DELETE policies, so submissions never become a public feed and
-- nobody can read, edit, or remove another guest's feedback with the anon key.
--
-- Apply this in the Supabase SQL editor (or `supabase db push`).

create table if not exists public.feedback (
  id uuid primary key default gen_random_uuid(),
  category text not null check (category in ('bug', 'feature', 'other')),
  message text not null check (char_length(btrim(message)) between 10 and 2000),
  room_id text check (room_id is null or char_length(room_id) between 1 and 128),
  current_track text check (current_track is null or char_length(current_track) between 1 and 300),
  user_id uuid references auth.users(id) on delete set null,
  session_id text not null check (char_length(session_id) between 8 and 128),
  created_at timestamptz not null default now()
);

create index if not exists feedback_created_at_idx on public.feedback (created_at desc);

alter table public.feedback enable row level security;

-- Anyone may submit a row, but an authenticated user may only attach their own
-- auth id. Anonymous guests must leave user_id null and identify by session_id.
drop policy if exists "anyone can submit feedback" on public.feedback;
create policy "anyone can submit feedback"
  on public.feedback
  for insert
  to anon, authenticated
  with check (
    category in ('bug', 'feature', 'other')
    and char_length(btrim(message)) between 10 and 2000
    and char_length(session_id) between 8 and 128
    and (room_id is null or char_length(room_id) between 1 and 128)
    and (current_track is null or char_length(current_track) between 1 and 300)
    and (user_id is null or user_id = auth.uid())
  );

-- Postgres checks table privileges before RLS. Start from no client access,
-- then allow INSERT only. The server (service_role) keeps full access so the
-- owner can triage submissions in the Supabase dashboard / SQL editor.
revoke all on table public.feedback from anon, authenticated;
grant insert on table public.feedback to anon, authenticated;
grant select, insert, update, delete on table public.feedback to service_role;
