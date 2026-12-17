# Phase 2 — Synced playback, search, queue features

Rooms persist to Supabase when configured (migration `0002_room_snapshots.sql`), otherwise they stay in memory. See `docs/persistence.md`.

## Automated
```bash
npm run typecheck
npm test
npm run build
```

Current expected (all suites): **server 112 tests, client 17 tests**. Playwright E2E adds **4 browser tests** (`npm run test:e2e`). See `docs/v1-user-testing.md` for the complete manual pass.

Covered:
- Playback clock: position math, pause/resume, duration + gap completion, idle/paused never "finish".
- Queue: FIFO with score priority, per-person limit, remove (own songs or host), votes (one per person, toggle/replace).
- Playback: auto-start first song, advance on finish, skip on broken video, skip vote threshold, host-only pause/resume.
- YouTube: link parsing (watch, youtu.be, music, shorts, live, embed), ISO duration, artist/title splitting, `videos.list` mapping, non-embeddable rejection.
- Search: `search.list` + batched `videos.list`, public/embeddable filtering, 6-hour cache, daily quota counter, missing key/query errors.
- Sockets: join/chat/members, link add → synced playback, broken-video skip, vote broadcast, remove broadcast, disconnect.
- Client: median clock offset, target seconds, resync threshold.

## Manual (two browsers)
1. `npm run dev` from repo root.
2. Open http://localhost:5173 in two windows and set different nicknames.
3. Create a room in A; open the room URL in B.
4. In A: **Search songs** for e.g. `arijit singh`, click **Add** on a result.
   - A and B should start the same video within ~1–2 seconds.
   - `Now playing` shows the title/artist. The player is compact and visible.
5. In B: add another song via the search box or a pasted link.
   - It appears under **Up next**.
   - Upvote in B; A sees the score change.
   - Add 2 more songs as the same person; the 3rd should be rejected with the queue-limit message.
6. With 2 people, click **Skip**. It needs 2 votes; both clicking skips the song.
7. Add 3+ songs, then (as the room creator/host) use **Pause** and **Resume**; both windows follow.
8. Click a reaction emoji; it appears briefly in the other window.
9. Paste a non-embeddable/private link — it is rejected before queueing.
10. Close B; A's listener list updates and the skip threshold recalculates.

## Notes and limits
- YouTube search uses the official Data API (`search.list`, 100 calls/day). Results are cached for 6 hours per query; the quota counter resets at Pacific midnight. Add direct links if search is exhausted.
- Playback is synchronized via a server clock plus periodic drift correction. It is not sample-accurate and does not play with the phone locked or in the background (YouTube embed limitation).
- Only public, embeddable videos are allowed. Broken embed errors (2, 5, 100, 101, 150, 153) skip automatically.
- The room creator is the host. Later batches added moderator roles, host transfer, chat deletion, reports, ban/unban, room settings, and rate limits — see `docs/moderation.md`.
- Persistence is snapshot-based every ~15 seconds (plus Ctrl+C). Without the migration or Supabase keys, rooms reset on restart.
