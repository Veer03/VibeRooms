# VibeRooms

Free live music rooms: create or join public rooms, listen together in sync through YouTube's official embedded player (with Audius audio as a fallback), chat, add songs, vote on what plays next, and keep your own local library.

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

For persistence, run all migrations in `supabase/migrations/` (`0001_init.sql`, `0002_room_snapshots.sql`, `0003_room_snapshots_grants.sql`) in the Supabase SQL editor, then add `SUPABASE_URL` + `SUPABASE_SERVICE_KEY` to `server/.env`. To verify the schema/RLS/grants, run `supabase/verify.sql` in the SQL editor (every row should show `PASS`). Details: `docs/persistence.md`.

- Client: http://localhost:5173
- Server health: http://localhost:4000/health

For browser tests, install Chromium once:

```bash
npx playwright install chromium
```

## What works today
- **Lobby & rooms**: create public or private rooms with genre/language tags; join by random, room link, or raw id; search/filter/sort public rooms; guest nicknames saved locally; copy room link.
- **Live room**: member list with host/mod badges, join/leave system lines, chat history (last 50, rate limited, optional slow mode), emoji reactions, reconnect banner with automatic rejoin, and toasts for notices/errors.
- **Sync playback**: YouTube IFrame Player (official, visible, no overlays) with server-clock sync, late-join seek, drift correction, focus/online resync, autoplay fallback **Tap to play**, and auto-skip for broken/non-embeddable errors (`2, 5, 100, 101, 150, 153`).
- **Search & add songs**: official YouTube Data API v3 search (6h cache, 100/day budget guard) with links (watch, youtu.be, music, shorts, live, embed); official `api.audius.co` fallback for search/links with an HTML5 audio player; add-by-paste-link.
- **Suggestions**: genre/language-aware suggestions from a curated 48-song seed catalog (Punjabi, Bollywood, Hindi Pop, English Pop, Lo-fi, Hip Hop), excluding active/queued songs and boosting artists from your local library.
- **Queue & votes**: add/remove (own songs or host/mod), upvote/downvote with toggle/replace, per-person queue limit (default 3, configurable 1–10), score-ordered next song, skip vote with live threshold math, host/mod pause/resume, automatic advance when a song ends.
- **Local library**: star favorites, automatic play history (last 50), add from library, clear history; stored per browser and powering taste-aware suggestions.
- **Moderation**: host/mod roles, kick, ban/unban with banned list and blocked rejoin, report inbox with dismiss, chat message deletion, host transfer, live room settings (who can add, songs per person, skip threshold, slow mode, mature keyword filter), and add/chat/reaction/report rate limits.
- **Persistence**: room snapshots (config, queue, votes, current song, chat, settings, bans, reports) saved to Supabase on change every ~15s and on shutdown, restored on restart; falls back to memory when unconfigured.

## Tests & checks
```bash
npm run typecheck    # shared + server + client + e2e typecheck
npm test             # server 112 tests + client 17 tests
npm run build        # production build
npm run test:e2e     # 4 offline Playwright tests (ports 4100/5174)
```

E2E runs against `e2e/harness.ts`: real `RoomRegistry`, `RoomEngine`, Socket.io handlers, REST routes, and ticker, with a fake music catalog, local WAV audio, and mocked `/api/search`. It never calls YouTube, Audius, or Supabase.

## Manual testing
- `docs/v1-user-testing.md` — full v1 manual user-test script (every feature in one pass)
- `docs/moderation.md` — moderation details and focused manual steps
- `docs/persistence.md` — Supabase setup and restart verification

## Scripts
- `npm run dev` — run server + client together
- `npm run typecheck` — typecheck shared, server, client, and e2e
- `npm test` — run server + client unit/integration tests
- `npm run test:e2e` — run Playwright browser tests (offline harness)
- `npm run build` — build all workspaces

## Docs
- `viberooms-blueprint.md` — full product/tech blueprint
- `docs/decisions.md` — locked decisions and v1 scope
- `docs/v1-user-testing.md` — full v1 manual user-test script
- `docs/moderation.md` — host controls, reports, filters, and rate limits
- `docs/persistence.md` — Supabase room persistence setup and verification
- `docs/phase-0-testing.md` — Phase 0 test steps
- `docs/phase-1-testing.md` — Phase 1 rooms + chat test steps
- `docs/phase-2-testing.md` — Phase 2 playback, search, queue, and vote test steps
- `docs/phase-3-testing.md` — seed catalog + suggestions test steps
- `C:\Users\veerp\.opencode\plan\viberooms-plan.md` — phase-by-phase implementation plan and progress

## Env vars
See `.env.example`. Never commit `.env` files. `SUPABASE_SERVICE_KEY` must stay server-side only.
