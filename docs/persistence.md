# Room persistence (Phase 2.5)

Rooms, their queue, votes, recent chat, and the current song are saved to Supabase so they survive a server restart. Guests still need no account.

## One-time setup
1. Open your Supabase project → **SQL Editor**.
2. Run `supabase/migrations/0002_room_snapshots.sql`.
3. Run `supabase/migrations/0003_room_snapshots_grants.sql` (grants `service_role` access to `room_snapshots`).
4. (If not already applied) run `supabase/migrations/0001_init.sql`; ignore `policy ... already exists` errors if you previously ran it.
5. Run `supabase/verify.sql`; every row should show `PASS`.
6. Make sure `server/.env` has `SUPABASE_URL` and `SUPABASE_SERVICE_KEY` (the service key stays server-side).
7. Restart the server. You should see:
   ```
   [server] restored 0 room(s) from Supabase
   [server] supabase configured: yes
   ```

If Supabase is not configured, the app keeps working in memory and skips persistence. If the table is missing, the server logs `[persistence] failed to save room …` but keeps running.

If the server logs `permission denied for table room_snapshots`, `service_role` is missing Postgres table grants. Postgres checks table privileges before RLS, so the service role needs them even though it bypasses RLS. Run `supabase/migrations/0003_room_snapshots_grants.sql` in the Supabase SQL editor (or `grant select, insert, update, delete on table public.room_snapshots to service_role;`) and restart the server. This is not a key mismatch: both `sb_secret_…` (service) and `sb_publishable_…` (anon) keys work with `@supabase/supabase-js` 2.x. Just make sure `SUPABASE_SERVICE_KEY` holds the secret key; `SUPABASE_ANON_KEY` is not used by the server in v1.

## How it works
- Each room is stored as one JSON snapshot in `room_snapshots` (`id` = room id, `state` = snapshot).
- Settings, bans, and reports (plus queue, votes, chat, and current song) are part of the saved room snapshot.
- Snapshots are written when a room is created and every **15 seconds** for rooms that changed, plus one final flush on `SIGINT`/`SIGTERM` (Ctrl+C).
- Writes per room are serialized, and every change has a revision so a save cannot clear a newer unsaved change.
- RLS is enabled with **no policies**: only the service role (the server) can read or write.
- Members/listeners are intentionally not restored. Chat system join/leave lines are kept.
- On restart the current song is re-queued and playback starts from the beginning (the old wall-clock position would be stale).

## Manual verification
1. Apply the migration and restart the server.
2. Create a room, join, send a chat message, and add 2 songs.
3. Wait ~15 seconds (or press Ctrl+C to flush), then restart the server.
4. Open the lobby: the room is listed again.
5. Open the room: chat history and the queue are back; one song is playing.
6. Stop the server and confirm the data is still there after another restart.

## Housekeeping
Old rooms are never auto-deleted in v1. To prune rooms unused for 30 days:

```sql
delete from room_snapshots where updated_at < now() - interval '30 days';
```
