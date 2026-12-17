# Moderation & safety

## What exists
- **Host role** — the person who creates the room (or receives host transfer). Hosts can:
  - **Kick** a listener or mod (they can rejoin).
  - **Ban** a listener (rejoin is refused; survives restart via the room snapshot).
  - **Unban** from the Banned panel.
  - **Promote / demote moderators** and **transfer host** (the previous host becomes a mod).
  - **Pause / resume** playback, remove any queued song, and delete chat messages.
  - **Change room settings**: who can add, songs per person (1–10), skip threshold (30–90%), slow mode (0–120s), mature filter.
- **Moderator role** — promoted by the host. Mods can:
  - Kick regular members (not the host or other mods).
  - Pause / resume playback and remove any queued song.
  - Delete non-system chat messages.
  - View and dismiss the report inbox.
- **Reports inbox** — anyone can report a chat message. The reporter gets a confirmation; all hosts/mods get a notice and can review the report in the room sidebar (with a **Dismiss** action). Reports and bans persist in room snapshots.
- **Chat deletion** — hosts/mods can delete user messages; the deletion is broadcast to everyone in the room.
- **Mature filter** — when enabled, blocks songs whose artist/title contains a small blocklist. This is a first pass, not a classifier.
- **Rate limits**:
  - Chat: 5 messages / 5 seconds per person (plus optional slow mode).
  - Queue adds: 8 / minute per person, plus the per-person queue limit.
  - Reactions: 1 / 1.2 seconds per socket.
  - Reports: 1 / 10 seconds per socket.
- **Safe search** — YouTube search always uses `safeSearch=moderate` and only public, embeddable videos. If YouTube is unavailable, Audius results are used as a fallback.

## Automated
```bash
npm run typecheck
npm test
npm run build
```

Expected: **server 112 tests, client 17 tests**. Coverage includes:
- Settings: host-only, clamping, mature-filter blocking, snapshot exposure.
- Kick: can rejoin. Ban: cannot rejoin, host cannot be banned. Unban allows rejoin.
- Reports: validation, mod-only inbox, dismiss, persistence, socket flow.
- Mods: promotion/demotion, kick scope, pause/resume, message deletion, host transfer.
- Queue-add and chat rate limiting.
- Bans, reports, and settings survive a persistence round-trip.
- Sockets: host kicks/bans/promotes, `room:kicked`, `chat:delete`, `mod:changed`, report ack.

## Manual (two browsers)
For the complete v1 end-to-end pass (lobby, playback, library, moderation, persistence), use `docs/v1-user-testing.md`. Focused moderation steps:
1. Create a room in A (A becomes host). Join in B.
2. In A, open **Room settings**:
   - Set **Songs per person** to 1; B can add only one song.
   - Set **Skip threshold** to 90%; check the skip counter matches.
   - Enable **Mature filter**; try adding a title from the blocklist — it is rejected.
   - Turn on **Slow mode** (5s); B's second quick chat message is blocked.
3. In A's member list, click **Mod** on B. B now sees the **Reports** panel and can pause/resume, remove any queued song, kick other regular members, and delete messages (hover a message → 🗑).
4. As B (mod), send a message; as A, report it (⚑). B sees the report in **Reports** and can **Dismiss** it.
5. In A, click **Kick** on B: B is removed and sees a notice. Let B rejoin, then click **Ban**: B is ejected and cannot rejoin, and appears in A's **Banned** panel.
6. Click **Unban** on B; B can rejoin.
7. With B back in the room, click **Host** on B and confirm: B becomes host, A becomes mod, and B now sees settings and the banned list.
8. Restart the server (with persistence configured): bans, reports, and settings are still in effect.
9. Rapidly click a reaction: only one every ~1.2s is broadcast.

## Limits / next steps
- The mature filter is keyword-based; a proper classifier or allow/deny lists come later.
- Moderator roles are per-session (members are not persisted across restarts); only the host identity, bans, reports, and settings persist.
- Guest identity is a browser-local id, so a ban can be bypassed by clearing storage. Accounts make bans durable.
