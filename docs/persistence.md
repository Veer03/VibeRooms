# Room persistence (Phase 2.5)

Rooms, their queue, votes, recent chat, and the current song are saved to Supabase so they survive a server restart. Guests still need no account.

## One-time setup
1. Open your Supabase project → **SQL Editor**.
2. Run `supabase/migrations/0002_room_snapshots.sql`.
3. Run `supabase/migrations/0003_room_snapshots_grants.sql` (grants `service_role` access to `room_snapshots`).
4. Run `supabase/migrations/0004_search_grants.sql` (grants `service_role` access to `search_cache` and `quota_log` for persistent search cache + quota tracking).
5. (If not already applied) run `supabase/migrations/0001_init.sql`; ignore `policy ... already exists` errors if you previously ran it.
6. Run `supabase/verify.sql`; every row should show `PASS` (includes the grant checks for `room_snapshots`, `search_cache`, and `quota_log`).
7. Make sure `server/.env` has `SUPABASE_URL` and `SUPABASE_SERVICE_KEY` (the service key stays server-side).
8. Restart the server. You should see:
   ```
   [server] restored 0 room(s) from Supabase
   [server] supabase configured: yes
   ```

If Supabase is not configured, the app keeps working in memory and skips persistence. If the table is missing, the server logs `[persistence] failed to save room …` but keeps running.

If the server logs `permission denied for table room_snapshots`, `service_role` is missing Postgres table grants. Postgres checks table privileges before RLS, so the service role needs them even though it bypasses RLS. Run `supabase/migrations/0003_room_snapshots_grants.sql` in the Supabase SQL editor (or `grant select, insert, update, delete on table public.room_snapshots to service_role;`) and restart the server. This is not a key mismatch: both `sb_secret_…` (service) and `sb_publishable_…` (anon) keys work with `@supabase/supabase-js` 2.x. Just make sure `SUPABASE_SERVICE_KEY` holds the secret key; `SUPABASE_ANON_KEY` is not used by the server in v1.

For search cache/quota, a similar warning appears once if `service_role` lacks grants on `search_cache`/`quota_log`:
`[search-cache] Supabase cache unavailable; using in-memory cache. Did you run supabase/migrations/0004_search_grants.sql?`
The app keeps working with in-memory cache/quota until `0004_search_grants.sql` is applied.

## How it works
- Each room is stored as one JSON snapshot in `room_snapshots` (`id` = room id, `state` = snapshot).
- Settings, bans, and reports (plus queue, votes, chat, and current song) are part of the saved room snapshot.
- Snapshots are written when a room is created and every **15 seconds** for rooms that changed, plus one final flush on `SIGINT`/`SIGTERM` (Ctrl+C).
- Writes per room are serialized, and every change has a revision so a save cannot clear a newer unsaved change.
- RLS is enabled with **no policies**: only the service role (the server) can read or write.
- Members/listeners are intentionally not restored. Chat system join/leave lines are kept.
- On restart the current song is re-queued and playback starts from the beginning (the old wall-clock position would be stale).
- **Host handoff after restore:** a restored room's host keeps a 60s grace window to reconnect. If the host rejoins in time they keep the host role; otherwise the oldest remaining mod/member becomes host, or if the room is still empty `hostId` is cleared so the next joiner becomes host.
- **Empty room lifecycle:** empty public rooms stay in the lobby for `ROOM_LOBBY_EMPTY_GRACE_MINUTES` (default 5) after becoming empty, then are hidden. A cleanup job running every 60s deletes rooms that have been empty for `ROOM_EMPTY_TTL_MINUTES` (default 120) from memory and `room_snapshots`.

## Manual verification
1. Apply the migrations and restart the server.
2. Create a room, join, send a chat message, and add 2 songs.
3. Wait ~15 seconds (or press Ctrl+C to flush), then restart the server.
4. Open the lobby: the room is listed again.
5. Open the room: chat history and the queue are back; one song is playing.
6. Stop the server and confirm the data is still there after another restart.
7. Optional search persistence check: search a song, restart the server within 6 hours, and repeat the same search — it should come from `search_cache` without spending YouTube quota (check `quota_log` rows).

## Housekeeping
Empty rooms are auto-deleted after 2 hours by the server cleanup job. To manually prune old snapshots:

```sql
delete from room_snapshots where updated_at < now() - interval '30 days';
```

Stale search cache rows older than 7 days are pruned best-effort at server startup; cached search/video entries are ignored after their 6-hour/10-minute TTLs.
