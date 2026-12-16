# VibeRooms: Full Blueprint

Working title. Rename it whenever you want.
Written: December 15, 2026.
Owner: Veer.

This file holds everything: the idea, the research, the music engine, every feature, the tech stack, the database, the build plan, and the risks. Free tier limits change often, so re-check any number here before you rely on it.

---

## Table of contents

1. The idea in one page
2. What the research found (and what it killed)
3. The music engine (how songs actually play)
4. The Radio engine (the next song is always there)
5. The song library (our own cloud database)
6. Features, all of them
7. Taste matching
8. Synced playback
9. Architecture and hosting
10. Database schema
11. Realtime protocol
12. Moderation, safety, legal
13. Build plan, phase by phase
14. Making people come back (stickiness)
15. Risks and fixes
16. Costs
17. Open decisions
18. Appendix A: code sketches
19. Appendix B: sources
20. Appendix C: repo layout and env vars
21. Appendix D: glossary

---

## 1. The idea in one page

A free web app. You open it, hit **Match me**, and land in a room full of people with taste like yours. Music plays for everyone at the same moment. There is a live chat beside it. Anyone can add songs. Everyone can vote on what plays next. When the queue runs dry, the room keeps going on its own with songs that fit the vibe.

Think of it as a personal Spotify Jam, but open to strangers, free for everyone, and no Premium plan needed.

### Why people would stay

- Something is always playing.
- Someone is always there to talk to.
- You never run out of songs.
- The room has a personality (a language, a genre, a mood).
- You get little rewards for showing up (streaks, badges, being the DJ).

### Design rules

1. **Free to run.** Every piece has a free tier, and the design survives hitting those limits.
2. **Official playback only.** Songs play through YouTube's own embedded player. No downloading, no ripping audio.
3. **Cache everything.** Search is the scarce resource. Playback is not. So we remember every song we ever resolve.
4. **Never silent.** If one source fails, another takes over.
5. **Keep the server small.** Rooms are just small state machines. That is cheap to run.
6. **Build in layers.** Rooms and chat first. Music second. Smart stuff last.

---

## 2. What the research found

### 2.1 Why Spotify is out

| Thing | What we found |
|---|---|
| Jam API | There is none. Spotify staff said Jam fits better in the playback SDKs than the Web API, so it will not show up there soon. |
| Hosting a Jam | Needs Premium. Free users can join and add songs, but Premium users start Jams and join remotely. |
| Developer account | Since Feb 2026 the account that owns a developer app must have Premium. |
| User cap | Development mode allows 5 allowlisted users per app. Limits were updated July 2026 (up to 25 client IDs, shared quota), but the 5 user cap stayed. |
| Going bigger | Extended quota is aimed at registered businesses (earlier rules mentioned 250,000 monthly users). Not realistic for a student project. |
| Discovery endpoints | Related artists and artist top tracks need extended quota. |

**Verdict:** Spotify cannot power this app. We may offer an optional "import my top artists" feature later for a few testers, but nothing depends on it.

### 2.2 YouTube is the engine

| Fact | Detail |
|---|---|
| Embedded player | Works without any login. Playback through it does not use the Data API quota. |
| Search quota | The default allows about 100 search calls per day. Other calls share 10,000 units per day. Quota resets at midnight Pacific time. |
| Quota belongs to the project | Not to the user. A Google login does NOT move the cost onto the user. |
| Extra quota | Possible, but you must pass a compliance audit first. |
| Cheap calls | Reading a playlist page (up to 50 songs) costs 1 unit. Reading details for up to 50 video IDs costs 1 unit. A chart of 50 popular videos costs 1 unit. |
| YouTube Music | No official API. YouTube Music playlists are normal YouTube playlists. |
| Unofficial tools | ytmusicapi, youtubei.js, Piped, Invidious exist. They are unofficial, can break, can get blocked, and raise terms questions. |

### 2.3 Rules we must respect (YouTube developer policies)

- Do not separate or isolate the audio from a video. Do not offer audio downloads. This kills yt-dlp style ideas.
- Content must be accessed through YouTube's player (or other explicitly authorized means).
- The embedded player must be at least 200 by 200 pixels and show its normal controls.
- Do not charge users to watch content in the embedded player. Do not gate videos behind extra actions beyond pressing play.
- Do not block or hide ads that YouTube places in the player.
- **Stored API data (the 30 day rule):** data you get from the API without user login can only be kept for up to 30 days. After that you must refresh it or delete it. More on this in section 5.

### 2.4 Other music sources

| Source | Catalog | Free limits | Use it? |
|---|---|---|---|
| YouTube embed | Almost everything | Search about 100 per day, playback not limited | Primary |
| Audius | Independent artists, no big labels | 10 requests per second, 500,000 per month on the free plan | Fallback |
| Jamendo | Creative Commons music | Free for non-commercial use, credit the artist and Jamendo, contact them above 500,000 hits | Filler |
| SoundCloud | Big | Access by application only, play caps (15,000 per day total, 1,000 per track per day) | Skip |
| Spotify | n/a | See 2.1 | No |

### 2.5 Free metadata and recommendation sources

| Source | Good for | Limits to respect |
|---|---|---|
| Last.fm | Similar tracks, tags, charts | Non-commercial only. Documented guidance is about 5 requests per second per IP, but the terms may say less (about 2 per second average, 50,000 per month). Assume the stricter one. Stored Last.fm data is capped (about 100 MB). |
| MusicBrainz | Canonical song and artist data, IDs | 1 request per second per IP, and a meaningful User-Agent header is required. |
| iTunes Search API | Song search suggestions, artwork | Apple documents about 20 calls per minute and asks you to cache. |
| Deezer (public search) | Song search suggestions | Not verified in this research. Test limits before relying on it. |

### 2.5b Free hosting facts

| Piece | Fact |
|---|---|
| Supabase free | 500 MB database, 5 GB bandwidth, 1 GB file storage, 50,000 monthly active users, 200 realtime connections, 2 active projects. Free projects pause after 1 week of inactivity. |
| Render free web service | Sleeps after 15 minutes with no traffic. Takes about a minute to wake. WebSocket messages now count as traffic and keep it awake. 750 free hours per month. |
| Cloudflare Workers plus Durable Objects | SQLite-backed Durable Objects are on the free plan. Sleeping WebSocket rooms (hibernation) cost nothing while idle. Free plan has daily row read and write limits. |
| Vercel Hobby | Not allowed for commercial use. Fine for a free project. |
| Neon (Postgres) | Free tier suspends after about 5 minutes idle but wakes on demand (no 7 day pause). Good Supabase alternative for just the database. |

### 2.6 What this means

- **yt-dlp is out.** Policy risk, breaks often, and cloud servers get blocked.
- **"Users pay with their own credits" is out.** Quota is per project. Login does not shift it.
- **Playback is effectively unlimited. Search is the bottleneck.** So the whole design is about avoiding searches.

---

## 3. The music engine

### 3.1 Playback

- Every room has one YouTube IFrame player.
- The server tells everyone which `videoId` to play and when it started.
- Clients seek to the right spot. See section 8.
- If a video refuses to embed (error codes 101 or 150), or is removed or private (100), or invalid (2 or 5), the client reports it. The server marks that song as bad and skips to the next one right away.

### 3.2 The resolve ladder

"Resolve" means turning "Artist, Title" into a playable `videoId`. We try the cheapest option first and only spend search quota last.

| Step | Method | Quota cost |
|---|---|---|
| 1 | Our own library (cache hit) | 0 |
| 2 | Library entry exists but its video ID is stale: re-check with a batch call | 1 unit per 50 |
| 3 | The user pasted a YouTube or YouTube Music link: read the ID | 0 |
| 4 | Song came from a user's imported playlist or a seeded chart/playlist: ID already known | 1 unit per 50 |
| 5 | Official YouTube search (budgeted, about 100 per day) | 1 search |
| 6 | Optional unofficial resolver on the backend (see 3.7, use at your own risk) | 0 official quota |
| 7 | Play a similar song from Audius or Jamendo instead, and tell the room | 0 |

Rule: the app always tracks how many searches are left today. When the budget is gone, steps 1 to 4 and 6 to 7 still work.

### 3.3 Search UX (what people see)

1. User types. We search our own library first (instant, free).
2. At the same time, we query a free metadata source for suggestions (iTunes, Last.fm, MusicBrainz). Debounce typing. Cache the answers.
3. Results show "Ready" (already in library, plays instantly) and "New" (needs one resolve).
4. When the user picks a "New" song, we run the resolve ladder once, then save the result for everybody.
5. If the search budget is empty, "New" songs show as "Try again tomorrow, or paste a link". Library songs keep working.
6. A paste box accepts YouTube links, YouTube Music links, and youtu.be links. We extract the video ID.

### 3.4 Songs the user paste as links

- Use a simple pattern to pull the 11 character video ID.
- Call the batch details endpoint (1 unit per 50 IDs) to check the video exists, can be embedded, and get its duration.
- Then save it to the library like any other song.

### 3.5 Fallback sources (adapter design)

Every music source plugs in the same way. That lets us add or swap sources without touching room code.

```ts
export type Playable = {
  source: 'youtube' | 'audius' | 'jamendo';
  sourceId: string;
  durationMs: number;
  embeddable: boolean;
};

export interface MusicSource {
  id: Playable['source'];
  resolve(q: { artist: string; title: string }): Promise<Playable | null>;
  health(): Promise<boolean>;
}
```

- YouTube plays in the IFrame player.
- Audius and Jamendo play in a plain HTML5 audio element (full tracks, simple).
- The room engine only knows "play this Playable". It does not care where it comes from.
- If the YouTube adapter says no (no quota or not embeddable), the engine asks the next adapter for a similar song.

### 3.6 Seeding the library cheaply

We do not have to wait for users to fill the library. Cheap official calls can stock it:

- **Charts:** one call returns up to 50 popular music videos for a region for about 1 unit. Do this for several regions and genres a day.
- **Playlists:** reading a public playlist costs 1 unit per page of 50 songs. A 10,000 song seed costs about 200 units total.
- **User imports:** if a user signs in with Google and allows it, we can read their own playlists and liked music at 1 unit per 50 songs. This also helps taste matching. (Needs Google OAuth. Public launch may require Google app verification.)
- **Crowd saves:** every song any user plays gets saved for everyone.

Use language and genre rooms to guide seeds. Examples: Punjabi, Bollywood, Hindi pop, English pop, hip hop, lo-fi, rock, K-pop, EDM, classics.

### 3.7 Optional: unofficial resolver (read this carefully)

Tools like youtubei.js, ytmusicapi, and Piped can find video IDs without using official search quota. Facts:

- They are unofficial. ytmusicapi imitates the web client, and Google does not support or endorse it.
- They break when YouTube changes things.
- Public Piped and Invidious instances come and go (one report in March 2026 counted about 15 working Piped instances and 3 for Invidious). Cloud server IPs get blocked.
- Using them may go against YouTube's terms, even if you only use them to find an ID.

If you ever use one:

- Use it only to find the ID. Playback still happens in the official embed.
- Keep it behind a switch so you can turn it off instantly.
- Put the official API first and use the unofficial one only as a fallback.
- Rate limit hard. Cache everything.
- Do not use it if you plan to apply for quota or monetize.

My suggestion: **do not build this in v1.** Ship with the official path plus library plus fallbacks. Add this later only if you really hit the wall, and accept the risk knowingly.

### 3.8 Quota budget (planning numbers, not facts)

Assumes 100 official searches per day, 3 song adds per daily user.

| Daily users | Adds per day | Library hit rate | Searches needed | Fits in 100? |
|---|---|---|---|---|
| 20 | 60 | 40% | 36 | Yes |
| 100 | 300 | 60% | 120 | Slightly over |
| 500 | 1,500 | 80% | 300 | No |
| 2,000 | 6,000 | 90% | 600 | No |

Things that change these numbers:

- Good seeding raises the hit rate.
- Radio picks come from the library, so they cost nothing.
- Imports and pasted links cost almost nothing.
- Ask YouTube for more quota once there are real users and a clean app (needs the audit).
- The fallback sources keep rooms alive when the budget is gone.

So honestly: at small scale this works free. At larger scale you will need the quota extension or paid help. That is a good problem to have.

---

## 4. The Radio engine (the next song is always there)

The goal: when a song ends, another good one starts. Nobody ever sits in silence.

### 4.1 Pick order

1. **Top of the voted queue.** Human picks always win.
2. **Similar songs.** Take the last 3 songs played. Ask for similar tracks (Last.fm track.getSimilar, cached for 7 days). Keep only the ones already in our library, because those cost 0 quota.
3. **Room pool.** Songs that were added or upvoted in this room before.
4. **Genre pool.** Seeded songs for this room's genre or language.
5. **Fallback source.** Audius trending or Jamendo by tag for this genre.

### 4.2 Scoring a candidate

```
score = 0.45 * taste_fit_with_room
      + 0.25 * similarity_to_recent_songs
      + 0.15 * room_popularity
      + 0.10 * freshness (not played recently)
      + 0.05 * random_exploration
```

Penalties:

- Same song played in the last 6 hours: skip it.
- Same artist within the last 3 songs: big penalty.
- Songs the room downvoted before: big penalty.
- Songs flagged as broken: never.

These weights are starting guesses. Tune them after you have real data.

### 4.3 Make auto picks visible

- Mark them "Auto pick" in the queue.
- Let people downvote or skip them like anything else.
- Use those votes as feedback for the next picks.

### 4.4 Cold start

A new room has no history. Seed each genre room with 300 to 500 songs from charts and playlists. As people use it, the room pool takes over.

---

## 5. The song library (our own cloud database)

You asked for your own database so a song is only looked up once and then lives forever. Good idea. Here is how to do it **and** respect the 30 day rule.

### 5.1 The 30 day rule, in plain words

YouTube's policy says data you get from the API without a user login may be stored only for a limited time (up to 30 days). After 30 days you must refresh it or delete it. Treat video IDs, titles, durations and similar items as covered. This is how I read the policy. Re-read the current developer policies before launch, and check what the audit form asks.

### 5.2 How we stay safe and still keep things forever

Split the data into two groups.

**Permanent (our own data):**
- Our song record: artist, title, genre tags, language, popularity inside our rooms, vote history, play counts.
- Canonical metadata from non-YouTube sources (MusicBrainz, Last.fm, iTunes): artist name, title, MusicBrainz ID.
- Our own choices (a song was skipped, upvoted, blocked).

**Refreshable (YouTube data):**
- `video_id`, `duration_ms`, `embeddable`, and a `verified_at` timestamp.
- A daily job re-checks rows older than about 20 to 25 days. It sends up to 50 IDs per call. That costs 1 unit per 50 songs.
- If a video is gone or not embeddable, mark it bad and re-resolve later.
- If a refresh keeps failing near day 29, delete the YouTube fields.

Rough math: a library of 100,000 songs refreshed over a 25 day cycle means about 4,000 songs a day, which is about 80 units a day. Cheap.

### 5.3 Where it lives

- In the cloud (Supabase Postgres or Neon), not on your laptop.
- Free Supabase gives 500 MB. A song row with indexes might be a few hundred bytes. That is plausibly hundreds of thousands of songs. Measure early to be sure.
- Back up with a scheduled export so a pause or mistake does not wipe you out.
- Supabase pauses free projects after a week of no activity. Add a small scheduled ping (a GitHub Action every 3 days works), or use Neon.

### 5.4 Library tables (short version)

See section 10 for the full schema. The key tables are `songs`, `song_sources`, `artist_tags`, `search_cache`, and `plays`.

### 5.5 Last.fm data note

Last.fm limits how much of its own data you can store. Store only what you need (tags, similar track IDs) in small amounts, and expire old cache entries.

---

## 6. Features, all of them

### A. Rooms and lobby

- Lobby listing public rooms: name, genre or language tag, listener count, now playing, vibe emoji.
- Create a room: public or private (invite link or code).
- Auto rooms: system rooms by genre, language, and mood, always online.
- **Match me** button: drops you into the room that fits you best. If none fit, it makes one.
- Room settings for the host: max people, who can add songs, who can skip, slow mode for chat, mature language filter on or off.
- Room page layout: player on top (or left), queue next to it, chat beside it, people list.
- Room codes and share links with a preview card.
- Room "theme" (colors, banner).
- Recently visited rooms.

### B. Taste matching

- Onboarding: pick favorite genres, languages, and artists from a built-in list (no search quota needed).
- Learns from what you add, upvote, and skip.
- Each person becomes a taste vector. Each room has an average vector. See section 7.
- "Taste match %" shown between you and the room, and between you and other listeners.
- "People like you" list.
- Optional: import your YouTube playlists and liked music.
- Optional: connect Last.fm for scrobble history.

### C. Queue and voting

- Anyone can add a song from search, a pasted link, or "Add to queue" from the library.
- Upvote and downvote. One vote per person per song.
- Highest score plays next. Ties go to whoever was added first.
- Per user limits: for example 3 songs in the queue at once.
- Vote to skip: skip when more than half of the listeners agree. The person who added the song can always skip their own.
- Duplicate guard: the same song cannot be added again within a set time.
- Queue shows who added each song.
- Host and moderators can remove songs or reorder.
- "Fair queue" mode: round robin between people so one person cannot flood it.
- "Play next" token: each person gets 1 jump the line per hour (optional).
- Reactions on the current song (fire, heart, mind blown).

### D. Synced playback

- Server holds the truth: current song, when it started, paused or not.
- Everyone follows it. See section 8.
- Late joiners jump straight in at the right second.
- Auto next song using the Radio engine.
- Visible "now playing" card with the cover art, title, artist, who added it.
- Broken videos auto skip.
- Volume is local only. Mute is local only.

### E. Chat

- Real time chat per room.
- Emoji, reactions, replies, mentions.
- System lines: "Veer added X", "Aman joined", song change notices.
- Typing indicator.
- Rate limits and slow mode.
- Message history on join (last 50).
- Profanity filter option.
- Link blocking for new accounts.
- Optional: GIFs later.

### F. Accounts and profiles

- Guest mode with a nickname (fast entry).
- Sign in with Google (through Supabase Auth) or email.
- Profile: avatar, bio, favorite genres and languages, top songs, top rooms.
- Favorites list: "save this song".
- Friends and follows. See which room your friends are in. Join them with one tap.
- Listening stats: hours listened, songs added, upvotes received.
- Settings: notifications, language, privacy (hide my room from friends).

### G. Moderation and safety

- Report message, report user, report song.
- Mute and block.
- Host powers: kick, ban, delete messages, lock the room.
- Moderator role the host can hand out.
- Global admin tools for you: ban list, song blocklist, room takedown.
- Rate limits on everything (messages, adds, votes, room creation).
- New account limits (cannot post links, lower add limit at first).
- Clear rules page and a simple terms and privacy page.

### H. Extras (later)

- Room themes and animated backgrounds.
- "DJ of the hour": whoever added the song now playing gets a badge.
- Weekly leaderboards: top added song, top upvoted song, most active room.
- Shareable "room recap" cards.
- Export a room's playlist as a list of links.
- Mobile first layout, then an installable web app (PWA).
- Lyrics panel (only if there is a legal source).
- Scheduled events: "Friday Punjabi night".
- Voice chat (much later, expensive in complexity).
- Dark and light mode.

---

## 7. Taste matching

### 7.1 The taste vector

Each user has a map of tags to weights:

```json
{ "punjabi": 0.8, "hip hop": 0.6, "bollywood": 0.4, "lofi": 0.2 }
```

Sources of signal, from strongest to weakest:

1. Songs they added.
2. Songs they upvoted.
3. Onboarding picks.
4. Imported playlists.
5. Songs they listened to for a long time.
6. Songs they skipped or downvoted (negative signal).

Tags come from Last.fm top tags per artist or track, plus our own language and genre labels. Cache tags in `artist_tags`.

### 7.2 Room vector

A room's vector is the average of the vectors of its current listeners, plus a small pull toward its set genre. Update it when people join or leave.

### 7.3 Match score

Use cosine similarity (code in Appendix A). Combine with other factors:

```
match = 0.7 * cosine(user, room)
      + 0.15 * language_overlap
      + 0.10 * room_activity   (more people and chat is better)
      + 0.05 * novelty         (a room you have not been in lately)
```

### 7.4 Match me flow

1. Compute the user's vector (or use onboarding picks for new users).
2. Score all public rooms with at least 1 listener and free space.
3. If the best score is above a threshold, join it.
4. If not, create a new room named after the user's strongest tag, or join an "open vibes" room.
5. Never put a user in a room they were just kicked from.

### 7.5 Cold start

New users have no history. Onboarding picks are the vector. Even 5 artists is enough to start.

---

## 8. Synced playback

### 8.1 Server state per room

```
nowPlaying: { songId, videoId, startedAtServerMs, durationMs }
status: 'playing' | 'paused'
pausedPositionMs: number | null
queue: [...]
```

### 8.2 Client logic

1. On join, the client gets the room state and the server time.
2. It estimates its clock offset (a few ping samples, use the median).
3. Target position = (serverNow - startedAt) / 1000 seconds.
4. Load the video and seek to the target position.
5. Every 5 to 10 seconds, compare the player's current time with the target.
6. If the drift is more than about 1.5 seconds, seek to fix it.
7. While buffering, pause drift correction until playing again.

### 8.3 Who advances the queue

The server, using `durationMs`. It does not wait for a client to say "ended". At `startedAt + durationMs` the server picks the next song (voted queue first, then Radio) and broadcasts it.

Add a short gap (about 1 to 2 seconds) so clients can load the next video.

### 8.4 Edge cases

- **Browser autoplay rules:** sound needs a user click first. The "Join room" button is that click.
- **Phone in background:** the tab may throttle. On return, re-sync immediately.
- **Host left:** the room keeps running. The server owns the clock, not the host.
- **Everyone left:** room goes idle. Stop the clock. Resume with the Radio engine when someone joins.
- **Pause:** only the host or a permission group. Keep `pausedPositionMs`.
- **Ads in the player:** they can desync one person. Drift correction handles it after the ad.
- **Slow connection:** allow the client to show a "re-syncing" label.

### 8.5 Later improvement

Use a hidden second player to preload the next song for a seamless transition. Only if it stays within YouTube's player rules.

---

## 9. Architecture and hosting

### 9.1 Plan A: easiest to build (recommended first)

| Piece | Tool |
|---|---|
| Frontend | React with Vite, hosted on Vercel (Hobby plan, non-commercial) |
| Realtime server | Node, Express, Socket.io, hosted on Render free |
| Database and auth | Supabase (Postgres, Auth, Row Level Security) |
| Cache of hot data | In memory first. Add Upstash Redis later if needed |
| Scheduled jobs | GitHub Actions or Supabase scheduled functions (refresh job, keep alive, seeding) |
| Error tracking | Free tier of Sentry (optional) |

Pros: very beginner friendly, lots of tutorials, works with what you learn at BCIT.
Cons: Render free sleeps after 15 minutes idle (about a minute to wake). WebSocket traffic keeps it awake, but an empty site will sleep. A free uptime pinger helps. Free Supabase pauses after a week idle, so add a keep alive.

### 9.2 Plan B: no sleeping, scales nicer

| Piece | Tool |
|---|---|
| Frontend | Cloudflare Pages or Vercel |
| Rooms | Cloudflare Workers with one Durable Object per room (SQLite-backed, free plan) |
| Database | Supabase or Neon for users and library, optionally D1 |

Pros: rooms sleep for free and wake on demand, great for a rooms app.
Cons: steeper learning curve, different mental model, free plan has daily read and write caps, and I have not verified a cap on open WebSockets.

### 9.3 My recommendation

Start with **Plan A**. Write the room logic as a plain, framework free module (`RoomEngine`) that takes events in and gives state out. Then moving to Plan B later is mostly a wrapper job, not a rewrite.

### 9.4 Diagram

```
Browser (React)
  |  WebSocket (rooms, chat, votes, playback)       HTTPS (search, library, auth)
  v                                                  v
Realtime server (Node + Socket.io)  <---->  API routes (Express)
  |                                              |
  |  RoomEngine (queue, votes, radio, clock)     |
  v                                              v
Supabase Postgres  (users, songs, library, rooms, messages, votes)
  ^
  |  scheduled jobs: refresh video IDs, seed charts, keep alive
  |
External: YouTube Data API, Last.fm, MusicBrainz, iTunes, Audius, Jamendo
```

### 9.5 Scaling notes

- One Node instance can hold many rooms. Rooms live in memory, persisted lightly.
- Persist the room's queue and now playing to the DB so a restart recovers.
- If one server is not enough, shard by room ID. That is far away.
- Supabase free allows 200 concurrent realtime connections, but we use our own Socket.io, so that limit only matters if you use Supabase Realtime.

---

## 10. Database schema

Postgres. Treat this as a starting point.

```sql
/* people */
create table profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  nickname text not null,
  avatar_url text,
  bio text,
  languages text[] default '{}',
  created_at timestamptz default now()
);

/* our own song records, kept permanently */
create table songs (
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

/* YouTube data, refreshed inside the 30 day limit */
create table song_sources (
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
create index on song_sources (verified_at);

/* tags per artist, from Last.fm and our own labels */
create table artist_tags (
  artist text primary key,
  tags jsonb not null,
  fetched_at timestamptz default now()
);

/* user taste */
create table user_taste (
  user_id uuid primary key references profiles(id) on delete cascade,
  vector jsonb not null default '{}',
  updated_at timestamptz default now()
);

/* rooms */
create table rooms (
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

create table room_members (
  room_id uuid references rooms(id) on delete cascade,
  user_id uuid references profiles(id) on delete cascade,
  role text default 'member' check (role in ('host','mod','member')),
  joined_at timestamptz default now(),
  banned boolean default false,
  primary key (room_id, user_id)
);

/* queue and votes */
create table queue_items (
  id uuid primary key default gen_random_uuid(),
  room_id uuid references rooms(id) on delete cascade,
  song_id uuid references songs(id),
  added_by uuid references profiles(id),
  is_auto boolean default false,
  score int default 0,
  created_at timestamptz default now(),
  played_at timestamptz
);
create index on queue_items (room_id, played_at, score desc);

create table votes (
  queue_item_id uuid references queue_items(id) on delete cascade,
  user_id uuid references profiles(id) on delete cascade,
  value smallint check (value in (-1, 1)),
  primary key (queue_item_id, user_id)
);

/* chat */
create table messages (
  id bigint generated always as identity primary key,
  room_id uuid references rooms(id) on delete cascade,
  user_id uuid references profiles(id),
  body text not null,
  reply_to bigint,
  created_at timestamptz default now()
);
create index on messages (room_id, created_at desc);

/* history */
create table plays (
  id bigint generated always as identity primary key,
  room_id uuid references rooms(id) on delete cascade,
  song_id uuid references songs(id),
  started_at timestamptz default now(),
  skipped boolean default false
);

/* social */
create table favorites (
  user_id uuid references profiles(id) on delete cascade,
  song_id uuid references songs(id) on delete cascade,
  created_at timestamptz default now(),
  primary key (user_id, song_id)
);

create table follows (
  follower_id uuid references profiles(id) on delete cascade,
  followee_id uuid references profiles(id) on delete cascade,
  primary key (follower_id, followee_id)
);

/* safety */
create table reports (
  id bigint generated always as identity primary key,
  reporter_id uuid references profiles(id),
  target_type text check (target_type in ('message','user','song','room')),
  target_id text not null,
  reason text,
  status text default 'open',
  created_at timestamptz default now()
);

/* search and quota bookkeeping */
create table search_cache (
  query_norm text primary key,
  result jsonb not null,
  created_at timestamptz default now()
);

create table quota_log (
  day date primary key,
  youtube_searches int default 0,
  youtube_units int default 0
);
```

Notes:

- Turn on Row Level Security for every table. Users should only edit their own rows. Server code uses the service key for room logic.
- `songs.title` and `songs.artist` should come from non-YouTube metadata where possible, so they can live forever.
- `song_sources` is the only table holding YouTube specific data. The refresh job treats it as expiring.
- `search_cache` entries also expire (keep them short, like a few days, and do not put YouTube result text in them for longer than the policy allows).

---

## 11. Realtime protocol

Socket.io events. Keep payloads small.

**Client to server**

| Event | Payload | What it does |
|---|---|---|
| `room:join` | `{ roomId }` | Join, get state |
| `room:leave` | `{ roomId }` | Leave |
| `chat:send` | `{ roomId, body, replyTo? }` | Send a message |
| `queue:add` | `{ roomId, songId }` or `{ roomId, link }` | Add a song |
| `queue:vote` | `{ queueItemId, value }` | Vote up or down |
| `queue:remove` | `{ queueItemId }` | Remove (owner, host, mod) |
| `playback:skipVote` | `{ roomId }` | Vote to skip |
| `playback:pause` / `playback:resume` | `{ roomId }` | If allowed |
| `playback:broken` | `{ roomId, songId, code }` | Report an embed error |
| `reaction:send` | `{ roomId, emoji }` | Short reaction |
| `report:create` | `{ targetType, targetId, reason }` | Report |
| `time:ping` | `{ t0 }` | Clock sync |

**Server to client**

| Event | Payload |
|---|---|
| `room:state` | Full state (song, queue, members, recent chat, server time) |
| `room:members` | Updated list |
| `chat:message` | One message |
| `queue:update` | New queue order and scores |
| `playback:update` | New song, start time, or pause state |
| `notice` | System line (song added, user joined, error) |
| `time:pong` | `{ t0, serverNow }` |

Rules for the server:

- Validate everything. Never trust the client.
- Rate limit per socket and per user.
- Check permissions on every action.
- Keep the room state authoritative on the server.

---

## 12. Moderation, safety, legal

### 12.1 Moderation

- Layered tools: user mute and block, host controls, global admin controls.
- Message rate limits and slow mode.
- Word filter, with an on and off setting for rooms.
- Block links from brand new accounts.
- Auto hide a message after several reports, then review it.
- Keep a simple admin page for reports. You can build it late.

### 12.2 Privacy

- Collect as little as possible.
- Do not show emails.
- Allow account and data deletion.
- Write a short, plain privacy page.
- Set a minimum age (many apps use 13 and up). Check the rules for where you launch.

### 12.3 Terms and policy checklist

- Playback only through the official embedded player, at a normal size, with its controls visible.
- No audio download or extraction.
- Do not charge people to watch content in the embedded player.
- Do not hide ads in the player.
- Respect the 30 day storage rule for YouTube API data.
- Last.fm, Jamendo, and Vercel Hobby are for non-commercial use. If you ever add ads or payments, re-check every service.
- Credit Jamendo (artist and Jamendo, with a link to the track page) and Last.fm where required.
- Check Audius terms and send an app name with requests.
- Keep a clear takedown contact for copyright complaints.

I am not a lawyer. For a hobby or portfolio project this is a reasonable starting checklist. If it grows, get proper advice.

---

## 13. Build plan, phase by phase

Rough pace for a student working part time. Adjust as you go.

### Phase 0: setup (1 to 2 days)

- [ ] Git repo, README, project board.
- [ ] Create Supabase project, Google Cloud project (YouTube Data API key), Last.fm key.
- [ ] Vite React app, Express and Socket.io server, shared types folder.
- [ ] `.env` files and a secrets checklist.

### Phase 1: rooms and chat (about 1 week)

- [ ] Lobby page with a list of rooms.
- [ ] Create and join a room.
- [ ] Live chat with history.
- [ ] Member list.
- [ ] Guest nicknames.

Done when: two browsers can chat in the same room.

### Phase 2: music and sync (about 1 week)

- [ ] YouTube IFrame player component.
- [ ] Server clock and room playback state.
- [ ] Add a song by pasted link.
- [ ] Late joiner sync and drift correction.
- [ ] Broken video handling (skip on 100, 101, 150, 2, 5).
- [ ] `songs` and `song_sources` tables with the first library rows.

Done when: two browsers hear the same song at the same second.

### Phase 3: search, queue, voting (about 1 week)

- [ ] Library search.
- [ ] Free metadata suggestions (iTunes or MusicBrainz first).
- [ ] Official YouTube search with a daily budget counter.
- [ ] Queue, votes, skip votes, per user limits.
- [ ] Search cache.

Done when: a person can type a song name, add it, and the room votes on it.

### Phase 4: Radio engine and seeding (about 1 week)

- [ ] Auto next song.
- [ ] Similar tracks from Last.fm, mapped to library songs.
- [ ] Seeding job from charts and public playlists.
- [ ] Refresh job (30 day rule).
- [ ] Fallback to Audius and Jamendo.

Done when: you can leave a room alone and it keeps playing decent songs for an hour.

### Phase 5: accounts and taste (about 1 week)

- [ ] Google sign in through Supabase.
- [ ] Profiles, favorites, history.
- [ ] Onboarding picks.
- [ ] Taste vectors.
- [ ] Optional playlist import.

### Phase 6: matching and system rooms (about 1 week)

- [ ] System rooms by genre and language.
- [ ] Room vectors.
- [ ] Match me button.
- [ ] Taste match percent display.

### Phase 7: safety, polish, deploy (about 1 to 2 weeks)

- [ ] Reports, mute, block, kick, ban.
- [ ] Rate limits and validation everywhere.
- [ ] RLS policies reviewed.
- [ ] Mobile layout.
- [ ] Terms, privacy, credits page.
- [ ] Deploy, keep alive pings, error tracking.
- [ ] Invite 10 friends and watch what breaks.

### Phase 8: growth features

See section 14.

### Testing

- Test sync with 3 browsers, including one on a phone on mobile data.
- Test a flaky connection (browser dev tools throttling).
- Test embed errors with known non-embeddable videos.
- Load test the room engine with fake sockets (a simple script).
- Write unit tests for the vote ordering, the radio scoring, and the cosine function.

---

## 14. Making people come back (stickiness)

A music room is only fun when it feels alive. Ideas, roughly from cheap to harder:

- **Always-on system rooms** with good starter songs, so the first visit is never empty.
- **Language and culture rooms** (Punjabi, Hindi, Bollywood, English, K-pop, Latin). These feel like home to the people who find them.
- **Streaks:** a small counter for days in a row you showed up.
- **Badges:** first song added, 100 upvotes, helped keep a room alive at 3 a.m.
- **DJ turns:** a round robin where each person gets a few minutes of control.
- **Song of the day** per room, chosen by votes.
- **Weekly recap:** your top song, your top room, people you matched with.
- **Friends and presence:** see who is online and hop into their room.
- **Events:** "Friday Punjabi night", "Study lo-fi hour", "Throwback Tuesday".
- **Reaction bursts** when a good song starts.
- **Dedications:** send a song to someone in the room with a short message.
- **Shareable cards** for rooms and recaps (great for social sharing).
- **Notifications** (opt in) when friends start a room.
- **Taste battles:** two people each pick 3 songs, the room votes.

Do not add all of them. Pick one or two after real users tell you what they like.

---

## 15. Risks and fixes

| Risk | How likely | Fix |
|---|---|---|
| YouTube search quota runs out | High at scale | Library, seeding, imports, links, fallback sources, later a quota extension |
| 30 day storage rule | Certain | Refresh job, keep our own metadata separate from YouTube fields |
| Videos that cannot be embedded | Common | Detect, skip, mark, pick a replacement |
| Sync drift or desync on phones | Medium | Drift correction, re-sync on tab focus |
| Free host sleeps (Render) | High | Uptime pinger, or move rooms to Plan B |
| Supabase pauses the project | Medium | Keep alive job, backups, or use Neon |
| Spam and trolls | High once public | Rate limits, reports, new account limits, slow mode |
| Empty rooms at the start | High | System rooms, bots that queue songs, invite friends first |
| Policy change (YouTube, Last.fm, others) | Medium | Adapter design, small coupling, keep the fallback sources working |
| Unofficial resolver gets blocked or breaks terms | If used | Do not depend on it. Keep it optional and off by default |
| Copyright complaints | Low but real | Official embeds only, takedown contact, blocklist tool |
| Scope creep | Certain | Follow the phases. Ship Phase 2 before dreaming about Phase 8 |

---

## 16. Costs

Target: **$0 per month** to start.

| Item | Free tier | When it might cost money |
|---|---|---|
| Vercel Hobby | Free, non-commercial | Selling things or ads |
| Render free web service | 750 hours a month, sleeps when idle | Always-on needs a paid plan (about $7 a month) |
| Supabase free | 500 MB DB, 50,000 monthly users, pauses when idle | More than 500 MB, no pausing, backups |
| YouTube Data API | Free default quota | Beyond quota needs approval, not a price list |
| Last.fm | Free, non-commercial | Commercial use needs an agreement |
| Audius | Free plan, 500,000 requests a month | Higher limits on request |
| Jamendo | Free, non-commercial | Above 500,000 hits, contact them |
| Domain name | Optional | Roughly a normal yearly domain price |
| Cloudflare Workers (Plan B) | Free tier | Past free limits, paid starts at a small monthly minimum |

The first things that would cost money if the app grows: always-on hosting, a bigger database, and more YouTube quota.

---

## 17. Open decisions

Fill these in as you decide.

1. App name and logo.
2. Plan A or Plan B hosting to start (suggestion: Plan A).
3. Guest mode allowed, or sign in required? (Suggestion: guests allowed with limits.)
4. Minimum age and where you will launch first.
5. Which genre and language system rooms ship first. (Suggestion: 6 to 8 rooms.)
6. Include the unofficial resolver or not. (Suggestion: no, at least not in v1.)
7. Will you ever monetize? That changes which free services you can use.
8. Open source the code on GitHub? (Good for your portfolio, but keep keys out of the repo.)

---

## 18. Appendix A: code sketches

These are starting points, not finished code.

### A.1 Cosine similarity

```js
/* both inputs are plain objects like { punjabi: 0.8, lofi: 0.2 } */
function cosine(a, b) {
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (const key in a) {
    normA += a[key] * a[key];
    if (b[key]) dot += a[key] * b[key];
  }
  for (const key in b) {
    normB += b[key] * b[key];
  }
  if (normA === 0 || normB === 0) return 0;
  return dot / Math.sqrt(normA * normB);
}
```

### A.2 Clock offset and target position (client)

```js
/* offset = serverTime - clientTime, using the median of a few pings */
function medianOffset(samples) {
  const sorted = samples.slice().sort((x, y) => x - y);
  return sorted[Math.floor(sorted.length / 2)];
}

function targetSeconds(state, offsetMs) {
  const serverNow = Date.now() + offsetMs;
  return Math.max(0, (serverNow - state.startedAtServerMs) / 1000);
}

/* run every few seconds while playing */
function correctDrift(player, state, offsetMs) {
  const target = targetSeconds(state, offsetMs);
  const current = player.getCurrentTime();
  if (Math.abs(current - target) > 1.5) {
    player.seekTo(target, true);
  }
}
```

### A.3 Queue ordering (server)

```js
/* highest score first, ties go to the song added earlier */
function pickNext(queue) {
  const waiting = queue.filter((item) => !item.playedAt);
  waiting.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return a.createdAt - b.createdAt;
  });
  return waiting[0] || null;
}
```

### A.4 Extract a YouTube video ID from a link

```js
function extractVideoId(input) {
  try {
    const url = new URL(input.trim());
    if (url.hostname === 'youtu.be') return url.pathname.slice(1, 12);
    if (url.searchParams.get('v')) return url.searchParams.get('v').slice(0, 11);
    const match = url.pathname.match(/\/(embed|shorts)\/([\w-]{11})/);
    return match ? match[2] : null;
  } catch (e) {
    return null;
  }
}
```

### A.5 Refresh job outline (runs daily)

```
1. Select song_sources where source = 'youtube'
   and verified_at < now() - interval '20 days'
   order by verified_at limit 2000.
2. Split the IDs into groups of 50.
3. For each group, call the video details endpoint (1 unit per call).
4. For every ID returned: update duration, embeddable, verified_at = now().
5. For every ID missing from the response: mark embeddable = false, fail_count + 1.
6. If a row is older than 28 days and still failing: clear the YouTube fields.
7. Log units used in quota_log.
```

### A.6 Resolve function outline

```js
async function resolveSong(artist, title, user) {
  /* 1. library */
  const hit = await library.find(artist, title);
  if (hit && hit.source && !hit.isStale) return hit;

  /* 2. stale entry: re-check in a batch later, but try to re-verify now */
  if (hit && hit.isStale) {
    const fresh = await youtube.verifyIds([hit.sourceId]);
    if (fresh[0]) return library.update(hit, fresh[0]);
  }

  /* 3. official search, only if budget is left */
  if (await quota.searchesLeft() > 0) {
    const found = await youtube.search(`${artist} ${title}`);
    if (found) return library.save(artist, title, found);
  }

  /* 4. fallback sources */
  for (const source of [audius, jamendo]) {
    const alt = await source.resolve({ artist, title });
    if (alt) return alt;
  }
  return null;
}
```

---

## 19. Appendix B: sources

Research done on December 15, 2026. Re-check these when you build.

**Spotify**
- TechCrunch, "Spotify changes developer mode API to require premium accounts, limits test users" (Feb 6, 2026).
- Spotify for Developers blog, "Web API quota updates for Development Mode" (July 23, 2026).
- Spotify Community threads on Jam and the Web API (staff reply that Jam fits the playback SDKs, not the Web API).
- Spotify Support, "remote group session" (Jam hosting and joining rules).

**YouTube**
- YouTube Data API, "determine quota cost" (developers.google.com/youtube/v3/determine_quota_cost).
- YouTube Data API, "Quota and Compliance Audits" (developers.google.com/youtube/v3/guides/quota_and_compliance_audits).
- YouTube API Services, Developer Policies (developers.google.com/youtube/terms/developer-policies), including the 30 day storage rule and the ban on separating audio.
- YouTube API Services, "Complying with YouTube's Developer Policies" (policy guide with examples).
- YouTube API Services, Required Minimum Functionality (embedded player size, referer identity).
- Google Cloud support answer: quota is per project, not per user.

**Unofficial YouTube tools**
- ytmusicapi on GitHub (unofficial, imitates the web client).
- "Free YouTube Search API in 2026: The Real Quota Maths" (apiserpent.com).
- "Invidious vs Piped" on DEV Community (instance counts, March 2026).
- iv-org/invidious issue about YouTube blocking instance IPs.

**Other music sources**
- Audius docs, JavaScript SDK (API plans: free 10 requests per second, 500,000 per month).
- Jamendo API listing (free for non-commercial, attribution, 500,000 hits).
- SoundCloud developer docs and rate limits (application only access, play caps).

**Metadata**
- Last.fm API terms and rate guidance (non-commercial, storage cap).
- MusicBrainz API rate limiting (1 request per second per IP).
- iTunes Search API guidance (about 20 calls per minute, cache results).

**Hosting**
- Supabase pricing and free tier limits (500 MB, pausing after 1 week).
- Render free tier docs and changelog (15 minute spin down, WebSocket messages count as traffic).
- Cloudflare Durable Objects pricing and limits (SQLite backed on the free plan).
- Best Free Hosting 2026 comparison (Vercel Hobby non-commercial rule).

---

## 20. Appendix C: repo layout and env vars

### Suggested layout

```
viberooms/
  client/                 React app (Vite)
    src/
      pages/              Lobby, Room, Profile, Onboarding
      components/         Player, Queue, Chat, MemberList, SearchBox
      lib/                socket client, sync helpers, api client
  server/                 Node, Express, Socket.io
    src/
      engine/             RoomEngine, radio, scoring, voting (pure logic)
      sources/            youtube.ts, audius.ts, jamendo.ts (adapters)
      library/            resolve, refresh job, seeding
      matching/           taste vectors, cosine, match me
      http/               REST routes
      sockets/            event handlers
      jobs/               scheduled tasks
  shared/                 types used by both sides
  supabase/               SQL migrations and RLS policies
  docs/                   this blueprint and decisions
  README.md
```

### Environment variables

```
YOUTUBE_API_KEY=
LASTFM_API_KEY=
MUSICBRAINZ_USER_AGENT=VibeRooms/0.1 (your-email@example.com)
AUDIUS_APP_NAME=VibeRooms
JAMENDO_CLIENT_ID=
SUPABASE_URL=
SUPABASE_ANON_KEY=
SUPABASE_SERVICE_KEY=
CLIENT_ORIGIN=
```

Never commit these. Put them in `.env` files, add `.env` to `.gitignore`, and set them in the hosting dashboards. The service key must stay on the server only.

---

## 21. Appendix D: glossary

- **Resolve:** turn "Artist, Title" into something playable (a video ID).
- **Quota:** how many API calls you are allowed per day.
- **Library:** our own database of songs we already resolved.
- **Adapter:** a small piece of code that lets one music source plug into the app.
- **Taste vector:** a list of tags with weights that describes what someone likes.
- **Cosine similarity:** a number from 0 to 1 that says how alike two vectors are.
- **RLS (Row Level Security):** database rules that decide who can read or edit each row.
- **Durable Object:** a Cloudflare feature that gives each room its own small server that sleeps when idle.
- **Drift:** how far a listener's playback has slipped from the room's clock.
- **Cold start:** a room or app with no data yet.

---

## Final note

The smartest move is to keep the first version small. Rooms, chat, one synced song, and a queue with votes. Once two friends can sit in a room and hear the same song at the same second, you have the hard part working. Everything else in this file is layers on top.
