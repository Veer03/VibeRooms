# Decisions

Locked on 2026-12-16; updated 2026-12-17 for v1 implementation status (Batches 6–8: room lifecycle, search cache/quota/Jamendo, music & theater views).

- **Branches:** work on `veer`; ask before every commit; never push unless explicitly asked. `main` left untouched unless Veer says otherwise.
- **Rooms:** user-created public rooms that strangers can discover/join; private rooms via code/link. No system/auto rooms in v1 (optional cold-start fallback only if ever needed).
- **Room lifecycle:** public rooms with no listeners are hidden from the lobby after a short fresh-room grace (`ROOM_LOBBY_EMPTY_GRACE_MINUTES=5`) and auto-deleted from memory + Supabase after `ROOM_EMPTY_TTL_MINUTES=120` (cleanup tick every 60s). If the host leaves a non-empty room they get a 60s grace period to return; then the oldest remaining mod (else oldest member) becomes host. If the room is empty when the grace ends, `hostId` is cleared so the next joiner becomes host.
- **Guests / v1 scope:** guest-first — no accounts or login in v1. Guests can create/join rooms, chat, and add songs with limits. Favorites and play history are local to the browser (`localStorage`). Supabase Auth, deployment, monitoring, and cross-room taste profiles are deferred.
- **Styling:** Tailwind CSS v4.
- **Monorepo:** npm workspaces: `shared/`, `server/`, `client/`.
- **DB/Auth:** Supabase Postgres + RLS; service key server-only. v1 uses snapshot JSON persistence in `room_snapshots` (migrations `0002_room_snapshots.sql`, `0003_room_snapshots_grants.sql`); search cache + quota use `search_cache`/`quota_log` (migration `0004_search_grants.sql`); in-memory fallback when Supabase is not configured; Auth is deferred.
- **Realtime:** Node + Express + Socket.io.
- **Playback:** YouTube IFrame Player API (official, no key, no quota). Player stays visible (>=200x200, recommend 480x270) with `controls:1`; no overlays or custom controls ever cover the iframe. YouTube gets Music (compact visible iframe + animated backdrop), Video (full-width), and Theater (fullscreen overlay with Exit/Escape) views. Audius/Jamendo use an animated audio-first visualizer stage with a hidden `<audio>` element. Sync checks drift every 2s and seeks past 1.0s; a listener pausing a playing YouTube embed locally snaps back with a toast. No background/locked-phone playback promise.
- **Song lookup:** YouTube Data API v3 (official, key in `server/.env`), weighted quota guard: `search.list`=100 units + `videos.list`=1 unit, 10,000 units/day, 1,000 units reserved for direct-link lookups → 89 searches/day (resets midnight Pacific, persisted in `quota_log`). Search results cached 6h in `search_cache`; video details cached 6h (`yt:video:<id>`). Per-IP search rate limit 20/min. Source tabs: All, YouTube, Audius, Jamendo (optional, only shown when `JAMENDO_CLIENT_ID` is set). Fallback order for queries: YouTube → official Audius (`api.audius.co`) → Jamendo (`api.jamendo.com/v3.0`, official). Audius/Jamendo tracks play via HTML5 `<audio>`.
- **No unofficial resolvers** (youtubei.js, ytmusicapi, Piped, Invidious) — YouTube policies prohibit undocumented APIs.
- **30-day rule:** permanent song metadata lives in `songs`; YouTube-specific fields live only in `song_sources` and are refreshed by a daily job (Phase 4; deferred beyond v1).
- **Lobby:** has **Join a random room**, search, tag filter, and sort from Phase 1.
- **Errors to skip as broken embed:** 2, 5, 100, 101, 150, 153.
- **Moderation in v1:** host + moderator roles, kick, ban/unban, reports inbox with dismiss, chat deletion, host transfer, live room settings (who can add, songs per person, skip threshold, slow mode, mature keyword filter), and rate limits on chat/adds/reactions/reports.
- **Testing in v1:** Vitest unit/integration tests (server + client) plus Playwright end-to-end tests using a deterministic offline harness (`e2e/harness.ts`) that runs the real registry/engine/socket/REST/ticker with a fake catalog and local WAV audio.
