import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { createApp } from '../app.js';
import { RoomRegistry } from '../rooms/RoomRegistry.js';
import { clearAudiusCache } from '../sources/audius.js';
import { clearSearchCache } from '../sources/youtubeSearch.js';

describe('search API', () => {
  beforeEach(() => {
    clearAudiusCache();
    clearSearchCache();
  });
  afterEach(() => vi.unstubAllGlobals());

  it('falls back to Audius when YouTube has no results', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = new URL(String(input));
        if (url.hostname.includes('youtube')) {
          return { ok: true, json: async () => ({ items: [] }) };
        }
        return {
          ok: true,
          json: async () => ({
            data: [
              {
                id: 'track-1',
                title: 'Fallback Song',
                duration: 180,
                permalink: '/artist/fallback-song',
                is_streamable: true,
                user: { name: 'Fallback Artist' },
              },
            ],
          }),
        };
      }),
    );

    const app = createApp(new RoomRegistry());
    const response = await request(app).get('/api/search').query({ q: 'fallback song' }).expect(200);
    expect(response.body.fallback).toBe(true);
    expect(response.body.results).toEqual([
      {
        source: 'audius',
        id: 'track-1',
        url: 'https://audius.co/artist/fallback-song',
        title: 'Fallback Song',
        artist: 'Fallback Artist',
        durationMs: 180_000,
        thumbnailUrl: null,
      },
    ]);
  });

  it('rejects an empty query', async () => {
    const app = createApp(new RoomRegistry());
    await request(app).get('/api/search').expect(400);
  });
});
