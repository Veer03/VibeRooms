# Moderation & safety

## What exists
- **Host role** — the person who creates the room. Hosts can:
  - **Kick** a listener (they can rejoin).
  - **Ban** a listener (rejoin is refused; survives restart via the room snapshot).
  - **Pause / resume** playback and remove any queued song.
  - **Change room settings**: who can add, songs per person (1–10), skip threshold (30–90%), slow mode (0–120s), mature filter.
- **Mature filter** — when enabled, blocks songs whose artist/title contains a small blocklist. This is a first pass, not a classifier.
- **Reports** — anyone in the room can report a chat message. The reporter gets a confirmation; the host gets a notice; the server logs the report. Reports are in-memory for now (not in the snapshot).
- **Rate limits**:
  - Chat: 5 messages / 5 seconds per person (plus optional slow mode).
  - Queue adds: 8 / minute per person, plus the per-person queue limit.
  - Reactions: 1 / 1.2 seconds per socket.
  - Reports: 1 / 10 seconds per socket.
- **Safe search** — YouTube search always uses `safeSearch=moderate` and only public, embeddable videos.

## Automated
```bash
npm run typecheck
npm test
npm run build
```

Expected: **server 95 tests, client 11 tests**. New coverage:
- Settings: host-only, clamping, mature-filter blocking, snapshot exposure.
- Kick: can rejoin. Ban: cannot rejoin, host cannot be banned.
- Report validation and queue-add rate limiting.
- Bans and settings survive a persistence round-trip.
- Sockets: host kicks/bans, `room:kicked` broadcast, report ack.

## Manual (two browsers)
1. Create a room in A (A becomes host). Join in B.
2. In A, open **Room settings**:
   - Set **Songs per person** to 1; B can add only one song.
   - Set **Skip threshold** to 90%; check the skip counter matches.
   - Enable **Mature filter**; try adding a title from the blocklist — it is rejected.
   - Turn on **Slow mode** (5s); B's second quick chat message is blocked.
3. In the member list, click **Kick** on B: B is removed and sees a notice.
4. Let B rejoin, then click **Ban**: B is ejected and cannot rejoin.
5. Restart the server (with persistence configured): the ban and settings are still in effect.
6. Hover a chat message and click **⚑**, enter a reason: B sees "Report sent", A gets a host notice, and the server logs it.
7. Rapidly click a reaction: only one every ~1.2s is broadcast.

## Limits / next steps
- Reports are not yet stored in Supabase or shown in a moderator inbox.
- The mature filter is keyword-based; a proper classifier or allow/deny lists come later.
- There are no mods (only one host) and no host transfer yet.
- Guest identity is a browser-local id, so a ban can be bypassed by clearing storage. Accounts (Phase 5) make bans durable.
