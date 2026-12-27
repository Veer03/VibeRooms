# VibeRooms

Free live music rooms: create or join public rooms, listen together in sync through YouTube's official embedded player (with Audius and optional Jamendo audio as fallbacks), chat, add songs, vote on what plays next, and keep your own local library.

v1 is **guest-first**: no accounts or login. Rooms, queues, votes, chat, settings, reports, and bans live on the server and persist to Supabase when configured; favorites and history stay in each browser.

## Stack
- `client/` — React + Vite + TypeScript + Tailwind CSS v4
- `server/` — Node + Express + Socket.io + TypeScript
- `shared/` — shared types and socket event contracts
- `supabase/` — SQL migrations (Postgres + RLS; Auth is deferred)
- `e2e/` — offline deterministic Playwright harness + browser tests

## Setup
Requires Node 20+ (tested on Node 24).

```bash
npm install
cp .env.example server/.env   # Windows: copy .env.example server\.env
cp .env.example client/.env   # Windows: copy .env.example client\.env
npm run dev
```

For persistence, persistent search cache/quota, and feedback submissions, run all migrations in `supabase/migrations/` (`0001_init.sql`, `0002_room_snapshots.sql`, `0003_room_snapshots_grants.sql`, `0004_search_grants.sql`, `0005_feedback.sql`, `0006_feedback_feed.sql`) in the Supabase SQL editor, then add `SUPABASE_URL` + `SUPABASE_SERVICE_KEY` to `server/.env`. The feedback modal in the browser also needs `VITE_SUPABASE_URL` + `VITE_SUPABASE_ANON_KEY` in `client/.env` (the anon key is public by design; RLS keeps the `feedback` table insert-only and the `feedback_feed` view exposes only public columns). To verify the schema/RLS/grants, run `supabase/verify.sql` in the SQL editor (every row should show `PASS`).

Optional: add a free `JAMENDO_CLIENT_ID` in `server/.env` to enable the Jamendo search tab/fallback. Without it, Jamendo stays hidden and YouTube → Audius fallback still works.

- Client: http://localhost:5173
- Server health: http://localhost:4000/health

For browser tests, install Chromium once:

```bash
npx playwright install chromium
```

## What works today
- **Lobby & rooms**: create public or private rooms with genre/language tags; join by random, room link, or raw id; search/filter/sort public rooms; guest nicknames saved locally; copy room link. Empty public rooms stay visible briefly (`ROOM_LOBBY_EMPTY_GRACE_MINUTES=5`) and are auto-deleted after 2 hours empty (`ROOM_EMPTY_TTL_MINUTES=120`).
- **Live room**: member list with host/mod badges, join/leave system lines, chat history (last 50, rate limited, optional slow mode), emoji reactions, reconnect banner with automatic rejoin, and toasts for notices/errors. If the host leaves, they get a 60s grace period to return; otherwise the oldest mod/member is promoted (or the next joiner if the room emptied).
- **Sync playback**: YouTube IFrame Player (official, visible, `controls:1`, never covered) with server-clock sync, late-join seek, drift checks every 2s (seek past 1.0s), focus/online resync, listener local-pause snapback toast, autoplay fallback **Tap to play**, and auto-skip for broken/non-embeddable errors (`2, 5, 100, 101, 150, 153`). YouTube views: **Music** (compact visible iframe + animated backdrop), **Video** (full-width), **Theater** (fullscreen overlay, Exit/Escape).
- **Audio music mode**: Audius and Jamendo tracks play through an animated audio-first stage (aurora backdrop, artwork, equalizer bars, title/artist/source) with a hidden HTML5 `<audio>` element; respects `prefers-reduced-motion`.
- **Search & add songs**: official YouTube Data API v3 search with source tabs (All / YouTube / Audius / Jamendo), persistent 6h `search_cache`, weighted quota tracking in `quota_log` (`search.list`=100 + `videos.list`=1 units, 10,000/day, 1,000 reserved → 89 searches/day), per-IP search rate limit (20/min), and link resolution for YouTube (watch, youtu.be, music, shorts, live, embed), Audius, and Jamendo. YouTube → Audius → Jamendo fallback; add-by-paste-link.
- **Suggestions**: genre/language-aware suggestions from a curated 48-song seed catalog (Punjabi, Bollywood, Hindi Pop, English Pop, Lo-fi, Hip Hop), excluding active/queued songs and boosting artists from your local library.
- **Queue & votes**: add/remove (own songs or host/mod), upvote/downvote with toggle/replace, per-person queue limit (default 3, configurable 1–10), score-ordered next song, skip vote with live threshold math, host/mod pause/resume, automatic advance when a song ends.
- **Local library**: star favorites, automatic play history (last 50), add from library, clear history; stored per browser and powering taste-aware suggestions.
- **Moderation**: host/mod roles, kick, ban/unban with banned list and blocked rejoin, report inbox with dismiss, chat message deletion, host transfer, live room settings (who can add, songs per person, skip threshold, slow mode, mature keyword filter), and add/chat/reaction/report rate limits.
- **Persistence**: room snapshots (config, queue, votes, current song, chat, settings, bans, reports) saved to Supabase on change every ~15s and on shutdown, restored on restart; empty rooms cleaned up after 2h; falls back to memory when unconfigured. Search cache/quota persist via migration `0004_search_grants.sql` with memory fallback.
- **Feedback & bug reports**: a footer-triggered modal (category bug/feature/other, message, optional room id + current track) inserts directly into the Supabase `feedback` table via REST (`Prefer: return=minimal`) with client validation, a 60s local cooldown, HTTP 429 handling, and success/error toasts. A **Community feedback** modal reads the safe public `feedback_feed` view (newest first, refresh/retry, empty state) so people can see what others shared without exposing session ids, user ids, or room links. No socket traffic; the base table stays insert-only for clients.
- **Voice, cameras, screen share, and local video**: private rooms support host/mod policy controls for WebRTC voice, cameras, and screen sharing; hosts and mods can play a local video file peer-to-peer (streamed via WebRTC, never uploaded) in any room, capped at the host plus five remote viewers.
- **VibeRooms Sync**: private rooms generate one-time pairing codes for the companion browser extension (`extension/`), which syncs playback and adds a Shadow DOM chat/emoji overlay on `netflix.com` automatically and on other sites the user explicitly enables from the popup — including top-frame `<video>`, open shadow roots, and same- or cross-origin iframe players (the popup's **Embedded player** card enables each player origin, and disabling the parent site cleans linked access up) — with grouped chat bubbles, resizable panel, minimized message peek, and member count while voice stays in the VibeRooms tab. The **Watch night** dialog offers a free sideload ZIP (`/viberooms-netflix-sync.zip`) and an in-app install guide for Chrome, Edge, Brave, Opera, and Firefox — no browser store fee. Its entry point is shown only on laptop/desktop widths (`lg+`) and in the desktop room header; mobile browsers can't load extensions. The landing page has a dedicated VibeRooms Sync feature section, and the extension popup shows the installed version (`0.4.0` from `shared/src/extension.ts`) plus a “New version vX.Y.Z is ready” notice with a **Get latest ZIP** link when the server reports a newer one (unzip over the same folder + Reload keeps pairing). Other sites are opt-in per origin via the browser's host-permission prompt (or by pasting a link in the popup); Firefox AMO and Edge Add-ons submissions are prepared in `extension/PUBLISHING.md` with artwork in `extension/store-assets/`, and `/privacy` documents the extension's data use.

## Tests & checks
```bash
npm run typecheck    # shared + server + client + extension + e2e typecheck
npm test             # server + client + extension unit tests
npm run build        # production build (also packages the extension ZIP into client/public)
npm run test:e2e     # offline Playwright tests (ports 4100/5174)
```

E2E runs against `e2e/harness.ts`: real `RoomRegistry`, `RoomEngine`, Socket.io handlers, REST routes, and ticker, with a fake music catalog, local WAV audio, and mocked `/api/search` (+ `/api/search/providers`). It never calls YouTube, Audius, Jamendo, or Supabase.

## Manual testing
- `docs/v1-user-testing.md` — full v1 manual user-test script (every feature in one pass)

## Deploying (Vercel + Render)

The repo ships a root `vercel.json` (Vite build, `client/dist` output, SPA rewrite to `/index.html` for `/rooms`, `/room/:id`, and legal pages) and is ready for a Render web service.

**Frontend → Vercel**
1. Import the GitHub repo in Vercel with **Root Directory = repo root**. The root `vercel.json` runs `npm run build:shared && npm run build -w @viberooms/extension && npm run build -w @viberooms/client` and serves `client/dist` (including `/viberooms-netflix-sync.zip`, built with the same `VITE_SERVER_URL` so the extension talks to the deployed server).
2. Add environment variables (Production + Preview) and redeploy (Vite inlines `VITE_*` at build time):
   - `VITE_SERVER_URL` = `https://<your-render-service>.onrender.com` (no trailing slash) — also baked into the built `/viberooms-netflix-sync.zip`, so the downloadable extension talks to production
   - `VITE_SUPABASE_URL` = `https://<project-ref>.supabase.co` and `VITE_SUPABASE_ANON_KEY` = your project's anon/publishable key (public by design; required for the feedback modal, and the `feedback` migration must be applied first)
   - Optional: `VITE_LOVE_NOTE_EYEBROW`, `VITE_LOVE_NOTE_TITLE`, `VITE_LOVE_NOTE_MESSAGE`, `VITE_LOVE_NOTE_SIGNATURE` (see **Hidden love note** below)
3. Do **not** add `SUPABASE_SERVICE_KEY` to Vercel — it is server-only.

**Server → Render**
1. Create a **Web Service** from the repo (Root Directory = repo root, Runtime = Node, Instance Type = Free).
   - Build Command: `npm install --include=dev && npm run build:server` (Render sets `NODE_ENV=production`, so `--include=dev` is needed for TypeScript and type packages; the server build excludes `*.test.ts` so Vitest isn't required)
   - Start Command: `npm run start -w @viberooms/server`
   - Health Check Path: `/health`
   - Render injects `PORT` automatically; the server binds to it.
2. Environment variables:
   - `NODE_ENV=production`
   - `CLIENT_ORIGIN=https://<your-vercel-app>.vercel.app` — comma-separated list if you also want Vercel preview URLs, e.g. `https://viberooms.vercel.app,https://viberooms-git-veer.vercel.app`. Put the public production URL first: the first `http(s)` entry also serves the extension popup's **Get latest ZIP** link (`<origin>/viberooms-netflix-sync.zip`).
   - `TRUST_PROXY=1` (default in production; keeps per-IP rate limits correct behind Render's proxy)
   - `MAX_ROOMS=300`, `ROOM_EMPTY_TTL_MINUTES=120`, `ROOM_LOBBY_EMPTY_GRACE_MINUTES=5`, `ROOM_SNAPSHOT_MAX_AGE_DAYS=1`
   - `SUPABASE_URL`, `SUPABASE_SERVICE_KEY` (service role key, server-only; `SUPABASE_ANON_KEY` is optional)
   - Optional providers: `YOUTUBE_API_KEY`, `AUDIUS_APP_NAME`, `JAMENDO_CLIENT_ID`, `LASTFM_API_KEY`, `MUSICBRAINZ_USER_AGENT`
3. After deploy, open `https://<render-service>.onrender.com/health` and check the logs for `[server] supabase configured: yes` and `restored N room(s) from Supabase`.

**Keep the API at one instance.** Room state, Socket.IO rooms, host handoff, and rate-limit buckets are currently process-local. Scaling the Render API to multiple instances can split room membership and playback state between instances; Supabase snapshots do not provide live cross-instance coordination. Use one instance until a shared Socket.IO adapter and shared room-state/locking design are implemented.

**Render free-tier wake-up (already handled in the app)**
- Render free web services sleep after ~15 minutes without inbound traffic; the first request can take ~45–60 seconds while the instance boots.
- On page load (and when the browser comes back online), the client immediately sends `GET /health` to start the wake-up while opening the Socket.IO connection.
- Socket.IO connects with a **60 s timeout** and keeps retrying; active room sockets ping every 25 s (server `pingInterval`), so an open room stays awake.
- The room page shows a **“Waking up the server…”** status instead of a blank screen or error while connecting, and reconnects with a “Reconnecting…” banner if the server sleeps mid-session.
- The lobby and landing page retry their first `/api/rooms` load for ~80 s with a wake-up hint instead of flashing an error.
- `/health` is a plain 200 JSON response (no database or YouTube API calls, `Cache-Control: no-store`).
- Optional instant loads for a demo or sharing: point a free external monitor such as **UptimeRobot** or **Cron-job.org** at `https://<render-service>.onrender.com/health` every 10–14 minutes. Do not ping from inside the Render service itself — Render ignores internal traffic and the instance can still sleep.

## Supabase free-tier capacity & cleanup

VibeRooms stores JSON room snapshots (`room_snapshots`), cached provider lookups (`search_cache`), YouTube daily quota counters (`quota_log`), and user feedback submissions (`feedback`). There are no file uploads, so Supabase Storage is not used; artwork/audio are remote provider URLs. The unused Phase 0 tables from `0001_init.sql` stay empty.

The `feedback` table (migration `0005_feedback.sql`) is insert-only for `anon` and `authenticated`: RLS allows a guest to attach only `user_id = auth.uid()` (or leave it null and use `session_id`), and there are no client `SELECT`/`UPDATE`/`DELETE` policies or grants. The **Community feedback** list reads `feedback_feed` (migration `0006_feedback_feed.sql`), a read-only view exposing only `id`, `category`, `message`, `current_track`, and `created_at` — never `session_id`, `user_id`, or `room_id` (private room links stay private). Read/triage full submissions in the Supabase dashboard or SQL editor, which use the service role. Because the client writes directly with the public anon key, a determined visitor could bypass the browser cooldown; add Supabase API rate limiting or a CAPTCHA if abuse becomes a problem.

- Measured usage at the time of writing: ~26 MB database on a 500 MB free-tier database (mostly the 112 MB WAL / 168 MB system disk, ~15% of the 15 GB disk), ~2% CPU, ~56% memory, ~7/60 connections — comfortable headroom.
- Built-in guards keep it bounded: `MAX_ROOMS=300` caps in-memory/persisted rooms, empty rooms are deleted after `ROOM_EMPTY_TTL_MINUTES=120`, snapshots untouched for `ROOM_SNAPSHOT_MAX_AGE_DAYS=1` are deleted from Supabase at boot, snapshots are sanitized and capped on load (queue 100, chat 50, bans 500, reports 200), and `search_cache` entries older than 7 days are pruned at boot and daily.
- Manual cleanup anytime (Supabase SQL editor):
  ```sql
  delete from public.room_snapshots where updated_at < now() - interval '1 day';
  delete from public.search_cache where created_at < now() - interval '7 days';
  delete from public.quota_log where day < current_date - 30;
  delete from public.feedback where created_at < now() - interval '180 days';
  ```
  The server already prunes stale room snapshots at boot and old `search_cache` rows at boot + daily; these statements are only for an immediate manual cleanup.
- Re-run `supabase/verify.sql` after migrations to confirm every check is `PASS` (including that `room_snapshots`, `search_cache`, and `quota_log` have no client policies, that `feedback` is insert-only for clients, and that `feedback_feed` exposes only public columns read-only).

## Scripts
- `npm run dev` — run server + client together
- `npm run typecheck` — typecheck shared, server, client, and e2e
- `npm test` — run server + client unit/integration tests
- `npm run test:e2e` — run Playwright browser tests (offline harness)
- `npm run build` — build all workspaces

## Docs
- `viberooms-blueprint.md` — full product/tech blueprint
- `docs/v1-user-testing.md` — full v1 manual user-test script

## Env vars
See `.env.example`. Never commit `.env` files. `SUPABASE_SERVICE_KEY` must stay server-side only. `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` are baked into the browser bundle for the feedback modal; the anon key is public by design and the insert-only RLS policy keeps the table safe.

## Hidden love note
Unlock the secret overlay with **Ctrl+Shift**, then type `dumd`.

- **Locally**: write your own wording in `client/src/lib/loveNote.local.ts` (gitignored, never pushed). Blank fields fall back to the generic note in `client/src/lib/loveNote.ts`.
- **Deployed**: because the local file is not in GitHub, a host that builds from the repo (Vercel) cannot see it. Set `VITE_LOVE_NOTE_EYEBROW`, `VITE_LOVE_NOTE_TITLE`, `VITE_LOVE_NOTE_MESSAGE`, and `VITE_LOVE_NOTE_SIGNATURE` in the host's Environment Variables settings, then redeploy. `VITE_LOVE_NOTE_MESSAGE` takes one paragraph per line, blank lines between paragraphs, or literal `\n` escapes. Env values override the local file.
- `VITE_*` values are inlined into the client bundle at build time, so the note stays hidden behind the key sequence but is not encrypted — don't put anything in it you wouldn't want a determined visitor to find.
