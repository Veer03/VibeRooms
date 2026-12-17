# VibeRoom Redesign Plan

## Goal
Transform VibeRoom from a generic AI-dashboard look to a warm, confident music community — paper landing → charcoal app split, persimmon accent, editorial typography, Fibonacci rhythm. Preserve all working backend contracts, playback sync, queue, chat, and E2E selectors.

---

## Decisions (Resolved)

| Decision | Choice |
|----------|--------|
| Fonts | Bundled: `@fontsource/instrument-serif` (400), `@fontsource/instrument-sans` (400/500/600), `@fontsource/ibm-plex-mono` (400/500) |
| Lobby nowPlaying | Add `nowPlaying` summary to `PublicRoom` via small backend change |
| Report reason | Styled in-app modal (update E2E report test in same change) |
| Pressed accent | `#B24A28` fill + bone text (`#F2EBDD`) — passes WCAG AA |
| Baseline commit | **Commit current uncommitted work on `veer` branch first** as rollback checkpoint; redesign work stays uncommitted until user approval |
| Branch | `veer` only |
| Env files | Never read `.env`; use `.env.example` if needed |

---

## Route Split

| Old | New |
|-----|-----|
| `/` → `LobbyPage` | `/` → **New `LandingPage`** (paper theme) |
| — | `/rooms` → `LobbyPage` (ink theme, restyled) |
| `/room/:id` → `RoomPage` | `/room/:id` → `RoomPage` (ink theme, restyled) |
| `*` → `NotFound` | `*` → `NotFound` (paper theme) |

**Kicked/banned users** → `navigate('/')` lands on paper landing; E2E regex `/\/$/` still passes.

---

## Backend Changes

### 1. `nowPlaying` on `PublicRoom` (shared + server)
- `shared/src/types.ts`: Add optional `nowPlaying?: { title, artist, source, thumbnailUrl? } | null` to `PublicRoom`
- `server/src/engine/RoomEngine.ts`: `toPublicRoom()` derives from `this.playback`:
  ```ts
  nowPlaying: this.playback.song && this.playback.source
    ? { title: this.playback.song.title, artist: this.playback.song.artist, source: this.playback.source.source, thumbnailUrl: this.playback.source.thumbnailUrl ?? null }
    : null
  ```
- No persistence change (derived, not stored).
- Tests: `RoomEngine.test.ts` add assertion; `roomsRoutes.test.ts`/`RoomRegistry.test.ts` use partial matching — no break.

### 2. Chat timestamps
- `ChatMessage.createdAt` exists — render mono 13px HH:MM next to nickname. No backend change.

---

## Frontend Implementation Batches

### Batch 0: Baseline Commit
```bash
git add -A && git commit -m "chore: baseline before redesign (Jamendo/search batches)"
```
Creates rollback point. **No further commits until user approval.**

---

### Batch 1: Design Tokens + Primitives + Fonts
**Files:** `client/src/index.css`, `client/src/main.tsx`, `client/package.json`
- Install fonts: `npm i @fontsource/instrument-serif @fontsource/instrument-sans @fontsource/ibm-plex-mono`
- Import in `main.tsx`:
  ```ts
  import '@fontsource/instrument-serif/400.css'
  import '@fontsource/instrument-sans/400.css'
  import '@fontsource/instrument-sans/500.css'
  import '@fontsource/instrument-sans/600.css'
  import '@fontsource/ibm-plex-mono/400.css'
  import '@fontsource/ibm-plex-mono/500.css'
  ```
- `index.css` → full Tailwind v4 `@theme` with all tokens:
  - **Colors** (Warm Paper, Warm Ink, Semantic, Focus/Disabled/Selection)
  - **Spacing** (Fibonacci: `--spacing-2`…`--spacing-377`)
  - **Radius** (`--radius-tiny:3`, `--radius-control:5`, `--radius-panel:8`, `--radius-feature:13`)
  - **Typography** (`--font-serif`, `--font-sans`, `--font-mono`; `--text-meta:13`, `--text-body:16`, `--text-h3:21`, `--text-h2:34`, `--text-h1:55`, `--text-display:89`)
  - **Breakpoints** (`--breakpoint-xs:610px` for 2-col lobby)
  - **Motion** (`--motion-fast:120ms`, `--motion-normal:200ms`)
  - Reduced-motion block, focus-visible global, selection, grain utility (paper landing only)
- Primitives: `Button` (primary/secondary/ghost/icon), `Input`, `Card`, `Section`, `Tabs` (underline), `Badge`, `Toast`, `Modal` (for report reason)

**Verify:** `npm run typecheck && npm run test && npm run build`

---

### Batch 2: Landing Page (`/`) + Route Split
**Files:** New `client/src/pages/LandingPage.tsx`, update `App.tsx`, `App.test.tsx`
- **Landing (paper):**
  - Wordmark (serif, clamp 55–89px), tagline: "Find a room. Drop a track. Stay for the conversation."
  - Live room preview: fetch `/api/rooms`, show up to 3 with listener count + nowPlaying artwork (if available), click → `saveNickname` + navigate to room
  - Nickname field + **primary CTA "Enter the lobby"** (persimmon, dark ink text, 55px h, radius 5)
  - Secondary: invite link/code entry
  - Entry card max 377px, radius 13, padding 34/21; asymmetric 1.618:1 split
  - Grain texture (`--grain-opacity:0.025`) on paper background only
- **Routes:** `/` = Landing, `/rooms` = Lobby, `/room/:id` = Room, `*` = 404 (paper)
- **Unit test updates:**
  - Lobby tests → `initialEntries={['/rooms']}`, expect heading "Open rooms"
  - Empty state text: "No rooms on air yet. Open the first one."
  - Add landing test: at `/`, expect wordmark + "Enter the lobby" button

**Verify:** unit tests pass

---

### Batch 3: Lobby (`/rooms`) Restyle
**Files:** `LobbyPage.tsx`, `LobbyPage` components (if any extracted)
- Heading "Open rooms" + subtitle
- Actions: "Join a random room", "Create a room", join-by-link (inline expand, no modal)
- Create panel expands inline
- Search/tag/sort controls: 34px h, aria-labels preserved
- **Room cards:** title/topic first, listener count second, nowPlaying + artwork **only if real data** (no placeholders)
- Grid: 1 col mobile, 2 at 610px (`min-[610px]:grid-cols-2`), 3 at 987px (`min-[987px]:grid-cols-3`)
- Empty/loading/error states with tokens
- Max width 987px
- **E2E updates:** `createRoom` helper → `page.goto('/rooms')`; "Back to lobby" link → expects `/rooms`; heading regex `/Open rooms/`

**Verify:** E2E lobby test passes

---

### Batch 4: Room Stage (The Anchor)
**Files:** `RoomPage.tsx`, new merged `StageCard.tsx`, `Player.tsx`, `MusicVisualizer.tsx`, `PlaybackControls.tsx`, `RoomHeader.tsx`
- **RoomHeader:** back link, room name, tags, listener count, connection status ("Connected"/"Reconnecting…"), room id, **Copy room link** button (moved from rail)
- **Merged Stage Card** (surface, radius 8): NowPlaying + Player + Transport in one flat panel
  - **YouTube:** Music (compact iframe max 377px, ≥200×200), Video (full width), Theater (solid `--night`, Exit/Escape, stable wrapper — no backdrop-blur)
  - **Audio (Audius/Jamendo):** flat stage with artwork tile, title, artist, "Audius audio"/"Jamendo audio" label, 13-bar equalizer (single accent color `#D85B32`, animate only while playing)
  - **Transport:** Skip, Pause/Resume (host/mod), reactions (emoji chips, circular, `aria-label="React 🔥"`)
  - **Sync status:** keep "Connected"/"Reconnecting…" — no fake "In sync" indicator
- **Min control height:** 34px desktop, larger touch targets mobile
- **Idle copy:** "Nothing playing yet. Search or paste a link to start the room."
- **Preserve E2E selectors:** h2 song title, "Now playing"/"Paused", "Audius audio"/"Jamendo audio", Skip/Pause/Resume buttons, reaction buttons

**Verify:** playback sync, skip vote, reactions, queue ops

---

### Batch 5: Add Music + Queue + Chat + Rail Panels
**Files:** `SongSearch.tsx`, `AddSongLink.tsx` → merged into one card, `QueuePanel.tsx`, `ChatPanel.tsx`, `MemberList.tsx`, `Suggestions.tsx`, `MyLibrary.tsx`, `ReportInbox.tsx`, `BanList.tsx`, `SettingsPanel.tsx`, `Toasts.tsx`
- **Add Music:** Search + Link grouped into one card (preserve exact labels/placeholders/aria)
- **Queue:** clear "Now playing" distinction in stage; queue = "Up next"; votes/favorites/remove compact but usable; `span.w-6` for scores preserved
- **Chat:** readable spacing, **timestamps rendered** (mono 13px HH:MM next to nickname), moderation actions visible at low opacity by default, full on hover/focus, always on touch; `p.group` wrapper preserved
- **Toasts:** flat surface, 3px status bar (accent/danger), radius 5, no blur/glow
- **Theater:** solid `--night`, no backdrop-blur, iframe never covered
- **Rail panels:** Listeners, Library, Suggestions, Reports, Banned, Settings, Invite (only Copy link moved to header)
- **Private badge:** show in RoomHeader when `!isPublic`

**Verify:** all panel interactions, moderation, toasts

---

### Batch 6: Responsive Layout (Single DOM, CSS Order)
**Files:** `RoomPage.tsx` (restructure grid), `index.css` (utilities)
- **Desktop (≥1024px / `lg`):** two-column grid `grid-cols-[minmax(0,987px)_377px]` gap 21px
  - Col 1 (main): Stage, AddMusic, Queue, Suggestions
  - Col 2 (rail): Chat, Listeners, Reports, Banned, Library, Settings, Invite
- **Mobile:** **Single flat grid** — all sections direct children with `order-*`:
  1. Stage (`order-1`)
  2. Chat (`order-2`)
  3. AddMusic (`order-3`)
  4. Queue (`order-4`)
  5. Suggestions (`order-5`)
  6. Listeners (`order-6`)
  7. Secondary panels (`order-7` — tie = DOM order)
- Each rail item: `lg:col-start-2`; main items: `lg:col-start-1`
- No duplicated DOM; CSS-only reorder

---

### Batch 7: Cleanup + Purge Legacy Visuals
**Files:** sweep all `.tsx`/`.css`
- Remove: `vr-aurora`, `vr-float`, `vr-drift`, `MusicBackdrop` (fuchsia/indigo/cyan blobs + blur), rainbow gradients on equalizer
- Equalizer: 13 bars, single accent, reduced-motion freeze
- Purge grep: `indigo|fuchsia|cyan|purple|violet|backdrop-blur|gradient|shadow-2xl|animate-pulse|vr-aurora|vr-float|vr-drift|vr-eq` (keep equalizer bars only)
- Focus rings: 2px accent + 2px offset (`--focus-paper`/`--focus-dark`)
- Disabled: 45% opacity, `cursor:not-allowed`, `aria-disabled`
- Contrast audit: all tokens pre-checked; verify in browser at each size

---

### Batch 8: Verification
```bash
npm run typecheck
npm run test           # unit (client + server)
npm run build
npm run test:e2e       # full Playwright suite
```
**Summarize:** changed files, any product behavior not preserved (none expected).

---

## E2E Test Updates (Exact)

| Test / Selector | Change |
|-----------------|--------|
| `createRoom` helper | `page.goto('/rooms')` instead of `/` |
| "Back to lobby" click | `toHaveURL('/rooms')` |
| Heading `/Public rooms/` | `/Open rooms/` |
| Lobby empty text | "No rooms on air yet. Open the first one." |
| Kicked URL regex `/\/$/` | **No change** (navigate `/` → landing) |
| Report dialog | Replace `page.once('dialog')` with modal fill/click |
| Chat timestamps | New — no conflict |
| All other selectors | **Preserved exactly** (p.group, span.rounded-full, span.w-6, Connected/Now playing/Paused, Up next (n), Listeners (n), Your library, Suggested for this room, Reports (n), Banned (n), Room settings, search tabs, quota note, Audius audio, Jamendo audio, etc.) |

---

## Unit Test Updates

| File | Change |
|------|--------|
| `App.test.tsx` | Lobby tests → `initialEntries: ['/rooms']`; expect "Open rooms" heading; empty state text update; add landing test at `/` |

---

## Risks & Mitigations

| Risk | Mitigation |
|------|------------|
| E2E selectors break | Preserve all listed selectors; update tests in same batch |
| nowPlaying missing in E2E | Harness returns `thumbnailUrl: null` — cards show text-only; no assertion conflicts |
| Mobile layout regressions | Test at 375/414/768/1024/1440px; single DOM with CSS order |
| Playback sync visual glitches | Don't touch Player sync logic; only restyle wrapper |
| Font loading flash | Bundle locally, preload in HTML |
| Contrast failures | Tokens pre-checked; verify in browser |

---

## Out of Scope
- Friend system / social graph (no backend)
- Drag-reorder queue (score-ordered only)
- Real "In sync" drift indicator (not exposed)
- Room cover images (use nowPlaying thumbnail only)
- Gradient/glass/blur/aurora anywhere

---

## Validation Checklist
- [ ] Baseline commit on `veer`
- [ ] Tokens + primitives + fonts build
- [ ] Landing at `/` works, nickname + CTA → `/rooms`
- [ ] Lobby at `/rooms`: cards, search, create, random join
- [ ] Room: stage, queue, chat, rail, mobile order
- [ ] All unit tests pass
- [ ] All E2E tests pass
- [ ] No indigo/fuchsia/cyan/purple in built CSS
- [ ] Reduced-motion respected
- [ ] Contrast OK at all sizes

---

## Implementation Order
1. Baseline commit (user-requested)
2. Batch 1: Tokens + primitives + fonts
3. Batch 2: Landing + route split + unit test updates
4. Batch 3: Lobby restyle + E2E helper updates
5. Batch 4: Room stage merge
6. Batch 5: Panels + chat timestamps + report modal
7. Batch 6: Responsive CSS order
8. Batch 7: Purge legacy visuals
9. Batch 8: Full verification + summary

**No commits after Batch 0 until user says "commit".**