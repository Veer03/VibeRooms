# Decisions

Locked on 2026-12-16:

- **Branches:** work on `dev`; ask before every commit. `main`/`veer` untouched unless Veer says otherwise.
- **Rooms:** user-created public rooms that strangers can discover/join; private rooms via code/link. No system/auto rooms in v1 (optional cold-start fallback only if ever needed).
- **Guests:** guests can join, chat, and add songs with limits; Google/email sign-in optional (Phase 5).
- **Styling:** Tailwind CSS v4.
- **Monorepo:** npm workspaces: `shared/`, `server/`, `client/`.
- **DB/Auth:** Supabase Postgres + Auth (RLS on every table; service key server-only).
- **Realtime:** Node + Express + Socket.io.
- **Playback:** YouTube IFrame Player API (official, no key, no quota). Player stays visible (>=200x200, recommend 480x270), no overlays, no custom controls covering it.
- **Song lookup:** YouTube Data API v3 (official, key in `server/.env`), budget-gated at 100 searches/day. Prefer library, links, playlists, charts.
- **No unofficial resolvers** (youtubei.js, ytmusicapi, Piped, Invidious) — YouTube policies prohibit undocumented APIs.
- **30-day rule:** permanent song metadata lives in `songs`; YouTube-specific fields live only in `song_sources` and are refreshed by a daily job (Phase 4).
- **Lobby:** has a "Join a random room" button from Phase 1.
- **Errors to skip as broken embed:** 2, 5, 100, 101, 150, 153.
- **No background/locked-phone playback promise:** YouTube player must stay visible.
