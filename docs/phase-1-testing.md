# Phase 1 — Rooms + live chat testing

Phase 1 rooms are stored **in memory**. Restarting the server clears rooms; Supabase persistence comes when keys are added.

## Automated
```bash
npm run typecheck
npm test
npm run build
```

Expected: all suites pass (see `docs/phase-2-testing.md` for current counts). Phase 1 coverage:
- RoomEngine: join/leave, host role, full room, nickname/message validation, 50-message history cap, 5-messages/5-seconds rate limit, slow mode, system join/leave lines, snapshot.
- RoomRegistry: create/list/random/private filtering.
- REST: create/list/get/random room, invalid payloads, 404s.
- Sockets: two clients join, membership updates, chat broadcast, unknown room rejection, disconnect updates members.
- Client: lobby lists rooms, empty state, 404, guest identity persistence.

## Manual (two browsers)
1. `npm run dev` from repo root.
2. Open http://localhost:5173 in two normal/incognito windows.
3. Set different nicknames in each.
4. Window A: **Create a room** (e.g. "Test Room"), fill genre/language, create.
5. Copy the room URL from A's address bar; open it in B.
6. Check:
   - Member list shows both people.
   - Chat from A appears in B instantly, and vice versa.
   - System lines show joins.
   - Refreshing B keeps chat history (last 50) and shows it as joined.
   - Closing B removes them from A's member list.
7. Back in the lobby: room card shows the listener count; **Join a random room** opens a public room.
8. Join-by-code accepts a full room URL or raw room id.

## Known Phase 1 limits (expected)
- Rooms are lost on server restart unless Supabase persistence is configured (`docs/persistence.md`).
- Moderation/host powers now exist (see `docs/moderation.md`); music/queue exists (see `docs/phase-2-testing.md`). The complete current manual pass is `docs/v1-user-testing.md`.
