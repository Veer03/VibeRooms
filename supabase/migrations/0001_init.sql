-- VibeRooms initial schema (Phase 0)
-- Starting point from blueprint section 10. RLS is enabled on every table;
-- policies are tightened in Phase 5/7, and the server uses the service_role key.

create extension if not exists pgcrypto;

/* people */
create table if not exists profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  nickname text not null,
  avatar_url text,
  bio text,
  languages text[] default '{}',
  created_at timestamptz default now()
);

/* our own song records, kept permanently */
create table if not exists songs (
  id uuid primary key default gen_random_uuid(),
  artist text not null,
  title text not null,
  mbid text,
  language text,
  genres text[] default '{}',
  play_count int default 0,
  upvote_count int default 0,
  downvote_count int default 0,
  blocked boolean default false,
  created_at timestamptz default now(),
  unique (artist, title)
);

/* YouTube / other source data, refreshed inside the 30 day limit */
create table if not exists song_sources (
  id uuid primary key default gen_random_uuid(),
  song_id uuid references songs(id) on delete cascade,
  source text not null check (source in ('youtube','audius','jamendo')),
  source_id text not null,
  duration_ms int,
  embeddable boolean default true,
  verified_at timestamptz not null default now(),
  fail_count int default 0,
  unique (source, source_id)
);
create index if not exists song_sources_verified_at_idx on song_sources (verified_at);

/* tags per artist, from Last.fm and our own labels */
create table if not exists artist_tags (
  artist text primary key,
  tags jsonb not null,
  fetched_at timestamptz default now()
);

/* user taste */
create table if not exists user_taste (
  user_id uuid primary key references profiles(id) on delete cascade,
  vector jsonb not null default '{}',
  updated_at timestamptz default now()
);

/* rooms */
create table if not exists rooms (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  slug text unique,
  genre text,
  language text,
  is_public boolean default true,
  is_system boolean default false,
  host_id uuid references profiles(id),
  max_members int default 50,
  settings jsonb default '{}',
  vector jsonb default '{}',
  created_at timestamptz default now()
);

create table if not exists room_members (
  room_id uuid references rooms(id) on delete cascade,
  user_id uuid references profiles(id) on delete cascade,
  role text default 'member' check (role in ('host','mod','member')),
  joined_at timestamptz default now(),
  banned boolean default false,
  primary key (room_id, user_id)
);

/* queue and votes */
create table if not exists queue_items (
  id uuid primary key default gen_random_uuid(),
  room_id uuid references rooms(id) on delete cascade,
  song_id uuid references songs(id),
  added_by uuid references profiles(id),
  is_auto boolean default false,
  score int default 0,
  created_at timestamptz default now(),
  played_at timestamptz
);
create index if not exists queue_items_room_idx on queue_items (room_id, played_at, score desc);

create table if not exists votes (
  queue_item_id uuid references queue_items(id) on delete cascade,
  user_id uuid references profiles(id) on delete cascade,
  value smallint check (value in (-1, 1)),
  primary key (queue_item_id, user_id)
);

/* chat */
create table if not exists messages (
  id bigint generated always as identity primary key,
  room_id uuid references rooms(id) on delete cascade,
  user_id uuid references profiles(id),
  body text not null,
  reply_to bigint,
  created_at timestamptz default now()
);
create index if not exists messages_room_idx on messages (room_id, created_at desc);

/* history */
create table if not exists plays (
  id bigint generated always as identity primary key,
  room_id uuid references rooms(id) on delete cascade,
  song_id uuid references songs(id),
  started_at timestamptz default now(),
  skipped boolean default false
);

/* social */
create table if not exists favorites (
  user_id uuid references profiles(id) on delete cascade,
  song_id uuid references songs(id) on delete cascade,
  created_at timestamptz default now(),
  primary key (user_id, song_id)
);

create table if not exists follows (
  follower_id uuid references profiles(id) on delete cascade,
  followee_id uuid references profiles(id) on delete cascade,
  primary key (follower_id, followee_id)
);

/* safety */
create table if not exists reports (
  id bigint generated always as identity primary key,
  reporter_id uuid references profiles(id),
  target_type text check (target_type in ('message','user','song','room')),
  target_id text not null,
  reason text,
  status text default 'open',
  created_at timestamptz default now()
);

/* search and quota bookkeeping */
create table if not exists search_cache (
  query_norm text primary key,
  result jsonb not null,
  created_at timestamptz default now()
);

create table if not exists quota_log (
  day date primary key,
  youtube_searches int default 0,
  youtube_units int default 0
);

-- Row Level Security enabled everywhere. Service role bypasses RLS for room logic.
-- Table-specific policies are added in Phase 5/7; for now authenticated users can read
-- public data (rooms) and manage only their own profile.
alter table profiles enable row level security;
alter table songs enable row level security;
alter table song_sources enable row level security;
alter table artist_tags enable row level security;
alter table user_taste enable row level security;
alter table rooms enable row level security;
alter table room_members enable row level security;
alter table queue_items enable row level security;
alter table votes enable row level security;
alter table messages enable row level security;
alter table plays enable row level security;
alter table favorites enable row level security;
alter table follows enable row level security;
alter table reports enable row level security;
alter table search_cache enable row level security;
alter table quota_log enable row level security;

create policy "profiles are readable by everyone" on profiles
  for select using (true);
create policy "users insert own profile" on profiles
  for insert with check (auth.uid() = id);
create policy "users update own profile" on profiles
  for update using (auth.uid() = id);

create policy "public rooms are readable by everyone" on rooms
  for select using (is_public = true);
create policy "songs are readable by everyone" on songs
  for select using (true);
create policy "song_sources are readable by everyone" on song_sources
  for select using (true);
create policy "messages are readable by everyone" on messages
  for select using (true);
create policy "favorites readable by owner" on favorites
  for select using (auth.uid() = user_id);
create policy "favorites managed by owner" on favorites
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "user_taste readable by owner" on user_taste
  for select using (auth.uid() = user_id);
create policy "user_taste managed by owner" on user_taste
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
