# VibeRooms v1 — full manual test script

VibeRooms v1 is **guest-first**: no accounts or login. Every browser profile gets a local guest id and nickname; favorites and history live in that browser's `localStorage`. Rooms, queue, votes, chat, settings, reports, and bans live on the server (in memory, or in Supabase when configured).

This document walks through **every shipped feature** in one pass. Work on branch `veer`; do not commit or push without asking.

---

## 0. Automated checks (run first)

```bash
npm install
npx playwright install chromium   # one-time, only needed for e2e
npm run typecheck                # server + client + e2e typecheck
npm test                         # server 139 tests + client 17 tests
npm run build                    # production build
npm run test:e2e                 # 5 offline Playwright tests
```

Expected:
- Typecheck passes across `shared`, `server`, `client`, and `e2e`.
- `npm test`: **139 server tests, 17 client tests**.
- `npm run build`: client builds (~283 kB JS / ~89 kB gzip).
- `npm run test:e2e`: **5 passed**. The e2e suite uses a deterministic offline harness (`e2e/harness.ts`) on ports `4100` (server) and `5174` (client) with a fake music catalog, local WAV audio, and a mocked `/api/search` (+ `/api/search/providers`); it never calls YouTube, Audius, Jamendo, or Supabase. Tests cover:
  1. Lobby create/search/filter/sort, private rooms, random join, and creator host.
  2. Two guests chatting live, refresh keeping history, reactions, and reconnect/rejoin.
  3. Suggestions, search, pasted links, votes, removal, skip vote, favorites, history, library, and reload persistence.
  4. Search source tabs (All/YouTube/Audius/Jamendo), quota note, and the animated audio stage.
  5. Host settings, slow mode, mature filter, mods, mod pause/resume, reports, message deletion, kick, ban/unban, and host transfer.

---

## 1. Setup for manual testing

### 1.1 Environment
1. Copy env files (never commit them):
   ```bash
   copy .env.example server\.env
   copy .env.example client\.env
   ```
2. In `server/.env`:
   - `YOUTUBE_API_KEY` — required for live YouTube search and link resolution.
   - Optional: `AUDIUS_APP_NAME` (defaults to `VibeRooms`) for the official `api.audius.co` fallback.
   - Optional: `JAMENDO_CLIENT_ID` — free Jamendo API client id; when set, the Jamendo search tab and fallback are enabled. When blank, Jamendo is hidden/disabled.
   - Optional room lifecycle: `ROOM_EMPTY_TTL_MINUTES` (default `120`) and `ROOM_LOBBY_EMPTY_GRACE_MINUTES` (default `5`).
   - Optional persistence: `SUPABASE_URL` + `SUPABASE_SERVICE_KEY`, and run all migrations in `supabase/migrations/` (`0001_init.sql`, `0002_room_snapshots.sql`, `0003_room_snapshots_grants.sql`, `0004_search_grants.sql`) in the Supabase SQL editor. Then run `supabase/verify.sql` and confirm every row is `PASS` (schema, RLS, policies, grants for `room_snapshots`, `search_cache`, `quota_log`, snapshot columns/index). See `docs/persistence.md`.
3. Start both apps:
   ```bash
   npm run dev
   ```
   - Client: http://localhost:5173
   - Health: http://localhost:4000/health → `{ "ok": true, ... }`

### 1.2 Browser setup
Open **three separate profiles** so each has its own guest id:
- **A** — normal Chrome window (host).
- **B** — incognito/private window (second listener).
- **C** — a different browser or profile (third listener).

Do not test multi-user behavior with two tabs in the same profile: they share one guest id and nickname. If you need a clean guest, clear site data for `localhost:5173`.

### 1.3 Before each run
- Use a unique room name per run (e.g. `Test <time>`), because e2e/previous test rooms persist while the server is running or when Supabase persistence is enabled.
- Keep the browser DevTools **Network** tab handy for the reconnect checks.

---

## 2. Lobby, room creation, and discovery

### 2.1 Guest nickname
1. In **A**, the lobby shows **Your nickname**. Change it to `Aman` and click elsewhere (blur).
2. Refresh the page: the nickname is still `Aman`.
3. Repeat in **B** (`Bela`) and **C** (`Chitra`).
- Expected: each profile keeps its own nickname and guest id in `localStorage`.

### 2.2 Create a public room
1. In **A**, click **Create a room**.
2. Enter:
   - Room name: unique, e.g. `Punjabi Night <time>`.
   - Genre: `Punjabi`; Language: `Punjabi`.
   - Keep **Public room** checked.
3. Click **Create and open room**.
4. Expected:
   - URL becomes `/room/<id>`.
   - Header shows the room name, `Punjabi · Punjabi`, listener count, `Connected`, and `Room id: <8 chars>`.
   - **Listeners (1)** lists `Aman (you)` with a `host` badge.
   - Because A is the creator/host, A sees **Room settings**, **Reports (0)**, **Banned (0)**, and **Invite / Copy room link**.
   - **Suggested for this room** shows Punjabi suggestions.
   - **Your library** is hidden until A has a favorite/history (expected).

### 2.3 Public lobby search, tag filter, and sort
1. In **A**, click **Back to lobby**.
2. Expected: the room card appears with the genre/language tags and listener count.
3. Use **Search rooms** (`Search rooms` label):
   - Search the room name → the card stays visible.
   - Search `no-such-room` → `No rooms match those filters.` appears; click **Clear filters**.
4. Use **Filter rooms by tag**: choose `Punjabi` (or the exact genre you used) → the card stays. Choose a tag that does not match → the card disappears.
5. Use **Sort rooms**: switch between **Most listeners**, **Newest**, and **Name A–Z**; the list reorders accordingly.
6. **Empty-room lifecycle**: an empty public room stays listed for 5 minutes after it becomes empty (`ROOM_LOBBY_EMPTY_GRACE_MINUTES`) and is then hidden from the lobby; it can still be opened by direct link. After 2 hours empty (`ROOM_EMPTY_TTL_MINUTES`) the 60s cleanup job deletes it from memory and Supabase. (To test quickly, set both env values low and restart the server.)

### 2.4 Private room
1. In **A**, click **Create a room** again.
2. Enter a unique name and **uncheck Public room**; create.
3. Expected: A enters the room as host and sees normal room UI.
4. Go back to the lobby → the private room is **not** listed publicly.
5. Copy the private room URL and open it in **B** → B joins successfully by link.
6. Private rooms still work with paste-link/id in **Join** (`Paste room link or id`): paste either a full `/room/<id>` URL or a raw room id.

### 2.5 Random join and join by code
1. In the lobby, click **Join a random room** → opens a random **public** room. (Private rooms are never chosen.)
2. With zero public rooms, it shows `No public rooms yet. Create the first one!`.
3. In the **Paste room link or id** field, paste a room URL and click **Join** → enters that room. Repeat with only the raw room id.
4. Open an invalid URL like `/room/does-not-exist` → the page shows a join error and a **Back to lobby** link.

---

## 3. Presence, chat, reactions, and reconnect

Use the public room from 2.2 (or create a fresh one in A). Keep A as host.

### 3.1 Join and member list
1. In **B**, open the same room URL.
2. Expected on both A and B:
   - Header says `Connected` and listener count is 2.
   - **Listeners (2)** lists `Aman (you)` host and `Bela`.
   - A/B without host/mod role does **not** see Room settings, Banned, or moderation buttons; the report inbox is visible to host/mod only.
   - Chat shows `Bela joined the room` system line.
3. Join from **C** → both A, B, C show **Listeners (3)** and `Chitra joined the room`.

### 3.2 Live chat
1. In **B**, type `hello from Bela` and press **Enter** (or click **Send**).
2. Expected: appears instantly in A, B, and C with bold nickname.
3. In **A**, send `hi back from Aman`; it appears in B and C.
4. In **C**, refresh the page → chat history (last 50 messages) is still there and C rejoins as a member. `Connected` returns.
5. Close C's tab → A and B update to **Listeners (2)** and skip math recalculates (see §5).
6. Reopen C later when needed.

### 3.3 Rate limits and slow mode
- **Chat burst limit**: send 6 messages rapidly as one guest. The first 5 succeed; the 6th shows a rate-limit error such as `You are sending messages too fast`. (There is a 5-message / 5-second limit per person.)
- **Empty message**: the **Send** button is disabled for blank input; pressing Enter does nothing.
- **Slow mode** (host adds this in §7): after setting slow mode to e.g. 5 seconds, send one message as B, then immediately send another → the second shows `Slow mode: wait <n>s`. Reset slow mode to `0` afterward so later tests are not blocked.

### 3.4 Reactions
1. In **A**, click **React 🔥** under the player.
2. Expected: A, B, and C briefly show a pill with `🔥 Aman` over the lower-right of the chat panel for ~4 seconds.
3. Click reactions rapidly (e.g. several in one second): only roughly one reaction per ~1.2s per client is broadcast (rate limit); extra clicks are ignored, not crashes.
4. Try ❤️, 😂, 🎉, 👏 — each works.

### 3.5 Reconnect banner and auto-rejoin
1. With A and B in the room, open **DevTools → Network** in **B** and switch to **Offline** (or disable the network adapter for B's connection).
2. Expected in B: header becomes `Connecting…`, an amber banner appears: `Reconnecting… playback and chat will resume automatically.`
3. While B is offline, send a chat from A.
4. Switch B back **Online**.
5. Expected: B auto-reconnects, the banner disappears, header returns to `Connected`, B automatically rejoins (`Listeners (2)`), missed state/chat is restored, and B can send a message that A sees.
6. If your connection detects the drop only after ping timeout, wait up to ~30–45 seconds or toggle offline once more; a browser refresh is the fallback if your network tool doesn't drop the WebSocket.

### 3.6 Toast notices
- When a mod changes role, kicks, bans, or unban happens, or a report is sent, a toast appears at the bottom; it auto-dismisses or can be closed with its × button. Errors appear as red toasts or inline red text.

---

## 4. Playback, search, links, suggestions, and Audius

Add two or three songs so the queue is exercised too.

### 4.1 Add by pasted YouTube link
1. In **A**, paste `https://www.youtube.com/watch?v=dQw4w9WgXcQ` (or another public, embeddable YouTube URL) into **Add a song by link** and click **Add**.
   - Also verify youtu.be, YouTube Music (`music.youtube.com`), Shorts, live, and embed URL shapes are accepted (parser unit tests cover all shapes).
2. Expected:
   - The first song starts playing immediately: **Now playing** shows the title/artist and source, the embedded YouTube IFrame player is visible (≥ 200×200, normal YouTube controls, never covered), and the player plays in A.
   - The default **Music** view shows the YouTube iframe in a compact visible frame beside the animated backdrop/title/equalizer. Use **View: Music / Video / Theater** below the player: **Video** shows a clean full-width iframe; **Theater** opens a fullscreen overlay with an **Exit theater** button (Escape also exits). The iframe must stay visible and un-covered in every view; changing views must not restart or hide playback.
   - B and C receive `playback:update`; they are synced by server time (`startedAtServerMs`) with drift checks every 2s (seek past 1.0s drift) and on focus/tab return.
   - If the browser blocks unmuted autoplay, a **Tap to play** button appears below/beside the player (never over it). Click it.
3. Refresh B (or open the room in C after playback has started): C should seek to the current position within ~1–2 seconds, not restart the song.
4. Add a second valid public YouTube song: it appears in **Up next (1)** with title, artist, source, adder nickname, duration, and vote score `0`.
5. Paste a non-URL / nonsense string → shows an error, not queued.
6. Paste a private/removed/non-embeddable YouTube URL → rejected before queueing (YouTube API returns not embeddable/not found).
7. **Broken embed auto-skip**: playback errors `2, 5, 100, 101, 150, 153` are reported by the player and the room skips to the next queue item automatically. If you don't have a known removed/embed-disabled video ID handy, note this is covered by unit tests (`playback.test.ts`) and the embed error handler in `Player.tsx`.

### 4.2 Search songs (YouTube Data API + Audius + optional Jamendo)
1. In **A**, enter a query in **Search songs** (e.g. `arijit singh`) and click **Search**.
2. Expected:
   - Source tabs show **All**, **YouTube**, **Audius**, and **Jamendo** (Jamendo only when `JAMENDO_CLIENT_ID` is configured). The active tab is highlighted and searches only that source.
   - Results list title, artist, duration, and source (`YouTube` / `Audius` / `Jamendo`); thumbnails appear when available.
   - The top-right note shows `YouTube searches left today: <n>/89`. Weighted budget: `search.list`=100 + `videos.list`=1 units, 10,000 units/day, 1,000 units reserved for link lookups → 89 searches/day, reset midnight Pacific, persisted in `quota_log` when Supabase is configured.
   - Results are public and embeddable only. Searches are cached 6h per query in `search_cache` (persistent with migration `0004`; repeated searches spend no quota). Video details are cached 6h.
   - Search requests are rate-limited per IP: 20 per minute (21st shows `Too many searches. Wait a minute and try again.`).
3. Click **Add** on a result → it moves into the queue (or starts playing if idle) and disappears from the result list. Any error appears inline in red.
4. Search for gibberish → `No playable results. Try another search or a direct link.`
5. **Audius fallback**: if YouTube is unavailable/unconfigured/quota-exhausted or returns no playable match, `/api/search` falls back to official `api.audius.co`; results marked `· Audius` appear. Adding one plays through the animated **Audius audio** stage. To test deliberately, switch to the **Audius** tab, or temporarily blank `YOUTUBE_API_KEY` in `server/.env`, restart the server, search for a track that exists on Audius (or paste an `https://audius.co/...` track/link), then restore the key.
6. **Jamendo (optional)**: with `JAMENDO_CLIENT_ID` set, the **Jamendo** tab searches official `api.jamendo.com/v3.0`; adding one plays via HTML5 audio with the animated **Jamendo audio** stage. If YouTube and Audius both fail/return empty, the All tab falls back to Jamendo; pasting a `https://www.jamendo.com/track/<id>` link also resolves. Without a client id the Jamendo tab is hidden and links return a clear configuration error.
7. **Animated audio stage**: while Audius/Jamendo audio plays, the stage shows an animated aurora backdrop, artwork (if available), floating art, equalizer bars, title, artist, and source label; bars freeze when paused. With OS reduced-motion enabled, animations are disabled. The HTML5 `<audio>` element stays hidden and playback stays synced.
8. Paste an Audius or Jamendo track/play link in **Add a song by link** → resolves via the official API and plays on the matching animated stage.
9. Invalid/expired link → inline error in the add-by-link box.

### 4.3 Suggested songs
1. In a room tagged **Punjabi** / **Punjabi** (e.g. A's room), **Suggested for this room** shows ~6 seed-catalog suggestions matching the tags (or curated fallback for untagged rooms), one per artist.
2. Click **Add** on a suggestion → it resolves through official search and queues/starts; it disappears from suggestions.
3. The active song and queued songs never appear in suggestions; suggestions refresh as queue/playback changes.
4. Create a **Lo-fi** room and verify suggestions change to lo-fi; create an untagged room and verify curated fallback order.
5. Add a favorite or play a song in a room, then return to a room: suggestions get a light boost for artists in your local library (taste-aware suggestions; no account/cross-room profile).

### 4.4 Playback controls
1. With A or a mod/host in the room, click **Pause** → **Now playing** changes to `Paused` in A, B, and C; players pause.
2. Click **Resume** → all resume from the paused position; header returns to `Now playing`.
3. B (regular listener) has no **Pause/Resume** buttons.
4. **Listener local pause guard**: while the room is playing a YouTube song, B clicks the embedded player's own pause button. The player immediately snaps back to the room position with a toast: regular listener sees `Only hosts/mods can pause the room`; a mod sees `Use the room Pause button to pause for everyone`. (For Audius/Jamendo the audio element is hidden, so listeners use the room controls only.)
5. Clicking a reaction works as in §3.4.
6. Backgrounding a tab and returning should re-sync the player (focus/visibility handler); drift checks run every 2s with a 1.0s threshold.

---

## 5. Queue, votes, and skipping

### 5.1 Queue rules
1. Add 3 songs as **A** (suggestions/search/links): **Up next** lists all queued songs; each row shows votes, duration, and a star for favorites.
2. With default **Songs per person = 3**, A's 4th queued song is rejected with `You can only have 3 songs in the queue at once`.
   - Note: the currently playing song is no longer in the queue, so with one playing A may add up to 3 queued songs.
3. B sees a ✕ (remove) only on B's own queued songs; A (host/mod) sees ✕ on all queued songs.
4. Click a song's ✕ to remove it; removal broadcasts to all clients.
5. Queue limit is 100 songs total (server-side).

### 5.2 Voting
1. In **B**, click ▲ (**Upvote**) on a queued song → score becomes `1` in B and A; click again toggles the vote off (score `0`).
2. Click ▲ then ▼ (**Downvote**) as the same person → vote is replaced, score becomes `-1`.
3. Multiple listeners voting accumulate: C can upvote the same song, score becomes 2 (or 0 if one up and one down).
4. Add songs with different scores and skip/remove to verify the next song played is the highest-vote queued item; ties break by queue order (earliest added first).
5. Quick double-clicking vote buttons does not crash; each person has at most one active vote per song.

### 5.3 Skip vote
1. With 2 listeners (A and B) and default skip threshold 50%: needed = `floor(2 * 0.5) + 1 = 2`. Skip button reads `Skip (0/2)`.
2. B clicks **Skip** → `Skip (1/2)` on both. B's second click does not add a second vote.
3. A clicks **Skip** → threshold reached, playback immediately advances to the next queued song (if none, idle/`Nothing yet`), and counters reset.
4. If a listener leaves, needed recalculates (e.g. 3 listeners → needed `floor(3*0.5)+1 = 2`; 1 listener → `floor(1*0.5)+1 = 1`), so one person can skip alone when alone.
5. With a threshold changed to 90% and 3 listeners, needed = `floor(3*0.9)+1 = 3`, shown in the button.

### 5.4 Auto-advance
- Let a playing song finish naturally → server ticker advances to the highest-vote queued song (or goes idle with `Nothing yet` when queue is empty) and broadcasts the new playback state to all clients.
- Skipping to an empty queue stops playback (no auto-radio in v1; suggestions are manual adds).

---

## 6. Favorites, history, library, and reload persistence

1. While a song is playing, click the star button in **Now playing** (`Save current song to favorites`) → it becomes `Remove current song from favorites`, and **Your library** appears with **Favorites (1)**.
   - The star on the song's queue row (`Toggle favorite for ...`) toggles the same favorite state.
2. Remove the favorite (click the star in **Now playing** or the `Remove <title> from favorites` star in the library) → Favorites (0); the library section remains if history exists, else hides.
3. **History**: every song that becomes the active song is added to **Recent** automatically. Confirm the **Recent (<n>)** tab shows played songs (most recent first).
4. Use **Add** on a favorite or recent entry → it resolves `artist title` via search/fallback and queues it (or plays if idle). Errors appear inline.
5. In **Recent**, click **Clear history** → Recent (0), Favorites unchanged.
6. Reload the page → favorites and history persist in `localStorage`; a different browser profile does not see them (guest-local by design).
7. Limits: up to 200 favorites and 50 history entries per browser.

---

## 7. Moderation, settings, and host tools

Use a fresh public room with A (host), B, and C. Most controls appear only for host/mod.

### 7.1 Host settings
Open **Room settings** in A:
1. **Who can add songs**:
   - `Everyone` (default): B can add.
   - `Members`: B (joined) can add; a non-joined viewer cannot.
   - `Host only`: B's suggestion/search/link Add buttons fail with a permission error; A can still add. Reset to `Everyone`.
2. **Songs per person** (1–10): set to `1`; B adds one queued song, then a second is rejected. Reset to `3`.
3. **Skip threshold** (30–90%): slider; verify the Skip counter on all clients updates to `floor(listeners * threshold) + 1`. Reset to 50%.
4. **Slow mode (seconds)** (0–120): set to `5`; B sends a message then a second quickly → `Slow mode: wait <n>s`. Reset to `0`.
5. **Mature filter**: enable it; adding a song whose artist/title contains a blocklisted word (e.g. `NSFW After Dark` or another keyword in `isMature`) is rejected with `The mature filter blocked that song`. Disable it afterward if desired.
6. Settings changes propagate live to all connected clients (non-hosts never see the settings panel itself, but enforced behavior changes for everyone; `room:settingsUpdated` updates state).

### 7.2 Moderators
1. In A, **Listeners** row for B has **Mod** and **Host** buttons; B's row also has **Kick** and **Ban**.
2. Click **Mod** on B → B's row badge becomes `mod` on all clients; the button reads **Unmod**.
3. B now sees **Reports (n)** panel and can:
   - Pause/Resume playback and remove any queued song (✕).
   - Delete non-system chat messages (hover a message → 🗑).
   - Kick regular members (not the host or other mods); B cannot see **Ban**, **Mod**, **Host** controls on C or ban anyone; B cannot kick A (host).
   - View and dismiss reports.
4. Click **Unmod** on B → B returns to regular member and loses mod controls.
5. Re-promote B to mod for the report tests.

### 7.3 Reports and chat deletion
1. In B or C, hover your own or someone else's chat message → click ⚑ (`Report this message`). A browser prompt asks why; enter `spam test` (min 3 chars) and accept. (Empty/short reason cancels.)
2. Expected:
   - Reporter sees a toast `Report sent to the host`.
   - A and B (host/mod) see the report in **Reports (1)** with the reason `spam test`.
   - Reports are rate-limited to 1 per 10 seconds per socket.
3. In B (mod), click **Dismiss** on the report → all host/mod clients see **Reports (0)** / `No open reports.`
4. Send a message as C; in B (mod) or A (host) hover it and click 🗑 (`Delete this message`) → the message disappears for A, B, and C, including on reloaded clients (system messages are not deletable).

### 7.4 Kick, ban, unban
1. In B (mod) or A (host), click **Kick** on C → C is sent to the lobby with a notice (`You were removed from this room.`). C can rejoin with the link.
2. Rejoin C as a regular member.
3. In A (host), click **Ban** on C → C is sent to the lobby and cannot rejoin: opening `/room/<id>` shows `You are banned from this room`.
4. A sees **Banned (1)** with C's nickname and an **Unban** button.
5. In A, click **Unban** → **Banned (0)**; C can rejoin.
6. Host cannot be kicked/banned by mods; mods cannot kick mods or the host.
7. Duplicate/last-person edge: no host action on yourself.

### 7.5 Host transfer
1. In A, click **Host** on B's row; confirm the browser dialog (`Make this person the host? You will become a moderator.`).
2. Expected:
   - B's row becomes `host`; B now sees **Room settings**, **Banned**, and host-only buttons (Ban, Mod, Host) on others.
   - A becomes `mod` (badge `mod`), loses Room settings/Banned, keeps **Reports** and mod powers.
3. Transfer host back to A (or continue with B as host and reset for next runs).

### 7.6 Rate limits (spot checks)
- **Chat**: 5 messages / 5 seconds per person → 6th fails with a rate-limit error.
- **Queue adds**: 8 / minute per person → after 8 rapid adds, the next fails with `You are adding songs too fast` (also bounded by per-person queue limit 3).
- **Reactions**: 1 / 1.2 seconds per socket.
- **Reports**: 1 / 10 seconds per socket.
- **Search**: 20 requests / minute per IP → 21st shows `Too many searches. Wait a minute and try again.`

### 7.7 Host leaves: 60s handoff grace
1. With A (host) and B (regular member, or a mod) in a room, make B a mod to test mod-first promotion, or leave B as a member to test member fallback.
2. Close A's tab (or navigate away). Expected on B:
   - Listener list drops A; a notice says `Host left. A new host will be picked in 60s unless they return.`
   - A is **not** immediately replaced. Reopen the room as A within 60s → A keeps the host role and the handoff is cancelled.
3. Close A again and wait ~60s. Expected on B:
   - Oldest remaining mod (else oldest member) becomes `host`; listeners update and a notice shows `<nickname> is now the host`.
   - The new host sees Room settings, Banned, and host controls.
4. Empty-room handoff: if the host leaves an empty room, the role is cleared after the grace window so the next person who joins (or the restored room after restart, if nobody reconnects within 60s) becomes host.

---

## 8. Persistence across restart (optional Supabase)

Complete this only if the Supabase migrations (`0002_room_snapshots.sql`, `0003_room_snapshots_grants.sql`, and `0004_search_grants.sql`) are applied and `SUPABASE_URL` + `SUPABASE_SERVICE_KEY` are in `server/.env`. Without Supabase, everything stays in memory and resets on restart (expected).

1. Start server, confirm log: `[server] supabase configured: yes` and `[server] restored 0 room(s) from Supabase` (or prior rooms).
2. Create a public room in A, join in B, send chat messages, add 2 songs, set a distinctive setting (e.g. slow mode `7` or mature filter on), promote B to mod, have B send a message and have C? report it, ban a guest (use a separate C profile), then **wait ~15 seconds** (snapshot interval) or stop the server cleanly with Ctrl+C to flush.
3. Restart the server.
4. Open the lobby → the room is listed again. Open it in A/B:
   - Chat history (last 50) and system lines are restored.
   - Queue items and votes are restored; the current song is re-queued and **starts from the beginning** (expected; old wall-clock position would be stale).
   - Settings (slow mode/mature filter/etc.), bans, and reports are restored.
   - Listeners list is empty until people rejoin. Host identity (`hostId`) is preserved with a 60s reconnect grace: if A rejoins within ~60s of restart, A regains host and host panels; otherwise the oldest mod/member who is present is promoted (or, if still empty, `hostId` is cleared so the next joiner becomes host).
   - Banned C still cannot join until unbanned.
5. Stop and restart again → data still there.
6. **Search cache/quota persistence** (needs `0004_search_grants.sql`): perform a YouTube search, restart the server within 6 hours, repeat the same search → results come from `search_cache` (no extra YouTube call); `quota_log` should show `youtube_searches`/`youtube_units` for today (`day` = UTC-8 date label). If `0004` is missing, server logs a `[search-cache]`/`[search-budget]` warning once and falls back to memory.
7. **Empty-room cleanup**: leave a room empty; after `ROOM_EMPTY_TTL_MINUTES` (default 120) the 60s cleanup tick deletes it from memory and `room_snapshots`; check the server log `[cleanup] removed N expired empty room(s)`.
8. If `room_snapshots` or `search_cache`/`quota_log` grants are missing, the server logs a warning/error but keeps working. Rooms without Supabase reset on restart (expected).

---

## 9. Responsive and polish checks

1. Narrow the browser window to a phone width (~375px) on the lobby and room page:
   - Lobby header, search/filter/sort controls, room cards, create form, join form wrap without horizontal scrolling.
   - Room grid stacks into one column; player stays visible (YouTube iframe ≥ 200×200, not covered in Music/Video/Theater views); audio visualizer scales down cleanly; chat/member panels remain usable.
   - Search tabs wrap and stay tappable; quota note stays readable.
2. Theme/audio polish: animated audio stage shows aurora/equalizer; paused state freezes equalizer; `prefers-reduced-motion` disables animations; Theater overlay has Exit + Escape and leaves iframe visible and controls usable.
3. Toast notices and error text are legible and dismissible.
4. 404 page: open `/nonsense` → `404` with **Back to lobby** link works.
5. Health endpoint returns JSON; stopping the server shows lobby error/empty state gracefully.

---

## 10. Known v1 limits (expected, not bugs)

- **Guest-only**: no sign-in/accounts; guest id and nickname are localStorage-based, so clearing site data or using another browser makes a new guest. A ban can be bypassed by clearing storage (accounts would make bans durable).
- **No deployment**: runs locally only (Vercel/Render/Supabase production deploy is deferred).
- **No background/locked-phone playback promise**: YouTube's IFrame player must remain visible; mobile browsers pause when backgrounded/locked.
- **Sync is approximate**: server clock + 2s drift checks (>1.0s → seek) + focus/online resync; not sample-accurate. Ads/intros/outros on music videos can affect timing; broken/non-embeddable videos auto-skip. Listener pauses on the YouTube embed snap back immediately.
- **YouTube quota**: official Data API v3 weighted budget: `search.list`=100 + `videos.list`=1 units, 10,000 units/day, 1,000 units reserved for direct-link metadata → 89 searches/day; searches cache 6h (`search_cache`), video details cache 6h. Direct links and Audius/Jamendo fallback still work when quota/API is unavailable.
- **Search rate limit**: 20 search requests per minute per IP; extra requests get HTTP 429.
- **Jamendo is optional**: hidden/disabled unless `JAMENDO_CLIENT_ID` is set; attribution/credit page is still part of deferred legal pages.
- **Empty rooms & host handoff**: empty public rooms hide from the lobby after 5 min and are auto-deleted after 2 hours; host departure has a 60s grace before promoting oldest mod/member (or clearing host in an empty room).
- **Mature filter is keyword-based**, not a classifier.
- **No radio/auto-DJ**: when the queue is empty the room goes idle; suggestions are added manually.
- **Mod roles/permissions are per-session**: members and roles reset on restart; host identity, bans, reports, settings, queue, chat, and playback snapshot persist via Supabase.
- **Persistence requires the migrations**: without `0002_room_snapshots.sql` + `0003_room_snapshots_grants.sql` (+ `0004_search_grants.sql` for persistent search cache/quota) or Supabase keys, data falls back to memory and resets on restart.
- **Local library is per-browser**: favorites/history/taste suggestions are not synced across devices or rooms via accounts (deferred with accounts).
