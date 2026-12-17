import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { createApp } from '../app.js';
import { RoomRegistry } from '../rooms/RoomRegistry.js';
import { clearAudiusCache } from '../sources/audius.js';
import { clearSearchCache } from '../sources/youtubeSearch.js';
import { resetSearchRateLimitForTests } from './searchRoutes.js';

function stubSearchFetch() {
  return vi.fn(async (input: RequestInfo | URL) => {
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
  });
}

describe('search API', () => {
  beforeEach(() => {
    clearAudiusCache();
    clearSearchCache();
    resetSearchRateLimitForTests();
  });
  afterEach(() => vi.unstubAllGlobals());

  it('falls back to Audius when YouTube has no results', async () => {
    vi.stubGlobal('fetch', stubSearchFetch());

    const app = createApp(new RoomRegistry());
    const response = await request(app).get('/api/search').query({ q: 'fallback song' }).expect(200);
    expect(response.body.fallback).toBe(true);
    expect(response.body.source).toBe('audius');
    expect(response.body.providers).toMatchObject({ audius: true });
    expect(response.body.quota).toMatchObject({ limit: 89 });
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

  it('searches only Audius when the source tab is audius', async () => {
    const fetchMock = stubSearchFetch();
    vi.stubGlobal('fetch', fetchMock);

    const app = createApp(new RoomRegistry());
    const response = await request(app)
      .get('/api/search')
      .query({ q: 'fallback song', source: 'audius' })
      .expect(200);
    expect(response.body.source).toBe('audius');
    expect(response.body.results[0]).toMatchObject({ source: 'audius', id: 'track-1' });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(String(fetchMock.mock.calls[0]?.[0])).toContain('api.audius.co');
  });

  it('returns provider availability and quota', async () => {
    const app = createApp(new RoomRegistry());
    const response = await request(app).get('/api/search/providers').expect(200);
    expect(response.body.providers).toEqual({
      youtube: expect.any(Boolean),
      audius: true,
      jamendo: expect.any(Boolean),
    });
    expect(response.body.quota).toMatchObject({ limit: 89, unitsLimit: 10_000, unitsReserved: 1_000 });
  });

  it('rejects an empty query and unknown source', async () => {
    const app = createApp(new RoomRegistry());
    await request(app).get('/api/search').expect(400);
    await request(app).get('/api/search').query({ q: 'song', source: 'spotify' }).expect(400);
  });

  it('rate limits search requests per IP', async () => {
    const fetchMock = stubSearchFetch();
    vi.stubGlobal('fetch', fetchMock);
    const app = createApp(new RoomRegistry());
    for (let i = 0; i < 20; i += 1) {
      await request(app).get('/api/search').query({ q: `song ${i}`, source: 'audius' }).expect(200);
    }
    const limited = await request(app)
      .get('/api/search')
      .query({ q: 'song 21', source: 'audius' })
      .expect(429);
    expect(limited.body.error).toMatch(/too many searches/i);
    expect(limited.headers['retry-after']).toBe('60');
  });
});
