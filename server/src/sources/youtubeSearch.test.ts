import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  SEARCH_CALLS_PER_DAY,
  clearSearchCache,
  searchQuota,
  searchYouTubeSongs,
} from './youtubeSearch.js';
import { SEARCH_COST_UNITS } from './searchBudget.js';

function mockFetch() {
  return vi.fn(async (input: RequestInfo | URL) => {
    const url = new URL(String(input));
    if (url.pathname.endsWith('/search')) {
      return {
        ok: true,
        json: async () => ({
          items: [
            {
              id: { videoId: 'vid-one' },
              snippet: {
                title: 'Artist - Song One (Official Video)',
                channelTitle: 'Artist',
                thumbnails: { medium: { url: 'https://img/one.jpg' } },
              },
            },
            {
              id: { videoId: 'vid-bad' },
              snippet: { title: 'Blocked - Song', channelTitle: 'Blocked' },
            },
          ],
        }),
      };
    }
    return {
      ok: true,
      json: async () => ({
        items: [
          {
            id: 'vid-one',
            contentDetails: { duration: 'PT3M33S' },
            status: { embeddable: true, privacyStatus: 'public' },
          },
          {
            id: 'vid-bad',
            contentDetails: { duration: 'PT2M' },
            status: { embeddable: false, privacyStatus: 'public' },
          },
        ],
      }),
    };
  });
}

describe('searchYouTubeSongs', () => {
  beforeEach(() => clearSearchCache());
  afterEach(() => vi.unstubAllGlobals());

  it('returns only public, embeddable results with durations', async () => {
    vi.stubGlobal('fetch', mockFetch());
    const results = await searchYouTubeSongs('Artist Song', 'test-key');
    expect(results).toEqual([
      {
        videoId: 'vid-one',
        title: 'Song One',
        artist: 'Artist',
        durationMs: 213_000,
        thumbnailUrl: 'https://img/one.jpg',
      },
    ]);
  });

  it('caches repeated searches without spending more quota', async () => {
    const fetchMock = mockFetch();
    vi.stubGlobal('fetch', fetchMock);
    await searchYouTubeSongs('lo-fi', 'test-key');
    await searchYouTubeSongs('LO-FI', 'test-key');
    expect(fetchMock).toHaveBeenCalledTimes(2); // search + videos once
    expect(searchQuota().used).toBe(1);
  });

  it('requires a query and an API key', async () => {
    await expect(searchYouTubeSongs('   ', 'test-key')).rejects.toThrow(/search for/i);
    await expect(searchYouTubeSongs('song', '')).rejects.toThrow(/not configured/i);
  });

  it('tracks weighted units against the daily search cap', async () => {
    vi.stubGlobal('fetch', mockFetch());
    await searchYouTubeSongs('one', 'test-key');
    const quota = searchQuota();
    expect(quota.used).toBe(1);
    expect(quota.limit).toBe(SEARCH_CALLS_PER_DAY);
    expect(quota.unitsUsed).toBe(SEARCH_COST_UNITS);
  });
});
