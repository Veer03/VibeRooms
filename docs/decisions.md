# Decisions

Locked on 2026-12-16; updated 2026-12-17 for v1 implementation status.

- **Branches:** work on `veer`; ask before every commit; never push unless explicitly asked. `main` left untouched unless Veer says otherwise.
- **Rooms:** user-created public rooms that strangers can discover/join; private rooms via code/link. No system/auto rooms in v1 (optional cold-start fallback only if ever needed).
- **Guests / v1 scope:** guest-first — no accounts or login in v1. Guests can create/join rooms, chat, and add songs with limits. Favorites and play history are local to the browser (`localStorage`). Supabase Auth, deployment, monitoring, and cross-room taste profiles are deferred.
- **Styling:** Tailwind CSS v4.
- **Monorepo:** npm workspaces: `shared/`, `server/`, `client/`.
- **DB/Auth:** Supabase Postgres + RLS; service key server-only. v1 uses snapshot JSON persistence in `room_snapshots` (migration `0002_room_snapshots.sql`) with in-memory fallback; Auth is deferred.
- **Realtime:** Node + Express + Socket.io.
- **Playback:** YouTube IFrame Player API (official, no key, no quota). Player stays visible (>=200x200, recommend 480x270), no overlays, no custom controls covering it.
- **Song lookup:** YouTube Data API v3 (official, key in `server/.env`), budget-gated at 100 searches/day with 6-hour search cache. Prefer links and suggestions; fall back to the official Audius API (`api.audius.co`) when YouTube is unconfigured, over quota, or returns no playable match. Audius tracks play via HTML5 `<audio>`.
- **No unofficial resolvers** (youtubei.js, ytmusicapi, Piped, Invidious) — YouTube policies prohibit undocumented APIs.
- **30-day rule:** permanent song metadata lives in `songs`; YouTube-specific fields live only in `song_sources` and are refreshed by a daily job (Phase 4; deferred beyond v1).
- **Lobby:** has **Join a random room**, search, tag filter, and sort from Phase 1.
- **Errors to skip as broken embed:** 2, 5, 100, 101, 150, 153.
- **No background/locked-phone playback promise:** YouTube player must stay visible.
- **Moderation in v1:** host + moderator roles, kick, ban/unban, reports inbox with dismiss, chat deletion, host transfer, live room settings (who can add, songs per person, skip threshold, slow mode, mature keyword filter), and rate limits on chat/adds/reactions/reports.
- **Testing in v1:** Vitest unit/integration tests (server + client) plus Playwright end-to-end tests using a deterministic offline harness (`e2e/harness.ts`) that runs the real registry/engine/socket/REST/ticker with a fake catalog and local WAV audio.
