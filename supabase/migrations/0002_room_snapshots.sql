-- VibeRooms Phase 2.5: guest-aware room persistence.
--
-- Rooms are created by guests, so they cannot satisfy the uuid FKs in 0001 yet.
-- Instead of forcing auth, each room keeps a JSON snapshot of its config, queue,
-- and recent chat. The server reads/writes this with the service_role key only.
--
-- Apply this in the Supabase SQL editor (or `supabase db push`).

create table if not exists room_snapshots (
  id text primary key,
  state jsonb not null,
  updated_at timestamptz not null default now()
);

create index if not exists room_snapshots_updated_at_idx on room_snapshots (updated_at desc);

-- Only the server (service_role, which bypasses RLS) may touch snapshots.
alter table room_snapshots enable row level security;

-- Optional housekeeping: drop snapshots for rooms nobody has opened in 30 days.
-- Run manually or from a scheduled job:
--   delete from room_snapshots where updated_at < now() - interval '30 days';
