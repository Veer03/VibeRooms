# Phase 3 — Seed catalog + room suggestions

## What it does
- A curated catalog of 48 starter songs across **Punjabi, Bollywood, Hindi Pop, English Pop, Lo-fi, Hip Hop**.
- Every room gets **6 suggestions** ranked by its genre/language, with a light boost for artists already playing.
- Suggestions never include the current song or anything already queued, and show each artist once.
- "Add" resolves the suggestion through the official YouTube search (cached 6h) and queues the first playable result.
- Catalog entries are `artist + title`, not hard-coded video ids, so links never go stale.

## Automated
```bash
npm run typecheck
npm test
npm run build
```

Expected: **server 112 tests, client 17 tests**, plus 4 Playwright e2e tests. Phase 3 coverage:
- Recommendation ranking, tag normalization, exclusion, per-artist dedupe, limits.
- `GET /api/rooms/:id/suggestions` returns genre-matched suggestions and 404s unknown rooms, with the optional `artists` taste boost.
- `queue:addQuery` resolves and starts playback.

Newer additions (local library, Audius fallback, moderation, reconnect) are covered by the full manual script in `docs/v1-user-testing.md`.

## Manual
1. `npm run dev`, create a room with genre **Punjabi** and language **Punjabi**.
2. The room shows **Suggested for this room** with Punjabi songs.
3. Click **Add** on one: it starts playing (or joins the queue) and disappears from suggestions.
4. Add another; suggestions refresh and keep excluding active songs.
5. Create a **Lo-fi** room: suggestions switch to lo-fi tracks.
6. Create a room with no tags: suggestions fall back to the curated catalog order.
7. Add 3 songs as one person: suggestions still appear, but the 4th add is blocked by the per-person limit.

## Notes
- Each uncached suggestion add costs one `search.list` call (100/day). Results are cached per query for 6 hours.
- Suggestions are computed on the server from the live queue, so they stay correct after votes/removals.
- No taste profiles or cross-room history yet; that is the next layer once accounts exist.
