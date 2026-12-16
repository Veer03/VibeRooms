# VibeRooms

Free live music rooms: match with people who share your taste, listen together in sync through YouTube's official embedded player, chat, add songs, and vote on what plays next.

## Stack
- `client/` — React + Vite + TypeScript + Tailwind CSS v4
- `server/` — Node + Express + Socket.io + TypeScript
- `shared/` — shared types and socket event contracts
- `supabase/` — SQL migrations (Postgres + Auth + RLS)

## Setup
Requires Node 20+ (tested on Node 24).

```bash
npm install
cp .env.example server/.env   # Windows: copy .env.example server\.env
cp .env.example client/.env   # Windows: copy .env.example client\.env
npm run dev
```

For persistence, run `supabase/migrations/0001_init.sql` and `0002_room_snapshots.sql` in the Supabase SQL editor, then add `SUPABASE_URL` + `SUPABASE_SERVICE_KEY` to `server/.env`. Details: `docs/persistence.md`.

- Client: http://localhost:5173
- Server health: http://localhost:4000/health

## What works today
- Create or join public rooms (random, by link, or by id), with guest nicknames.
- Live chat, member list, join/leave system lines, slow mode and rate limits.
- Paste a YouTube link or search songs (official YouTube Data API), then play in sync via the official IFrame player.
- Genre-aware **suggested songs** for each room from a curated 48-song seed catalog (Punjabi, Bollywood, Hindi pop, English pop, lo-fi, hip hop).
- Shared queue with up/down votes, per-person queue limit, host/owner removal, skip vote, host pause/resume, and emoji reactions.
- Automatic skip of broken/non-embeddable videos and server-clock drift correction.
- Moderation: host kick/ban, reports, mature filter, slow mode, add/reaction/report rate limits, and live room settings.

Rooms, queues, votes, and recent chat persist to Supabase when it is configured (see `docs/persistence.md`); otherwise they stay in memory.

## Scripts
- `npm run dev` — run server + client together
- `npm run typecheck` — typecheck all workspaces
- `npm test` — run server + client tests
- `npm run build` — build all workspaces

## Docs
- `viberooms-blueprint.md` — full product/tech blueprint
- `docs/decisions.md` — locked decisions
- `docs/phase-0-testing.md` — Phase 0 test steps
- `docs/phase-1-testing.md` — Phase 1 rooms + chat test steps
- `docs/phase-2-testing.md` — Phase 2 playback, search, queue, and vote test steps
- `docs/persistence.md` — Supabase room persistence setup and verification
- `docs/phase-3-testing.md` — seed catalog + suggestions test steps
- `docs/moderation.md` — host controls, reports, filters, and rate limits
- `C:\Users\veerp\.opencode\plan\viberooms-plan.md` — phase-by-phase implementation plan

## Env vars
See `.env.example`. Never commit `.env` files. `SUPABASE_SERVICE_KEY` must stay server-side only.
