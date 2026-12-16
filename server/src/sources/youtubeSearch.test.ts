import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clearSearchCache, searchQuota, searchYouTubeSongs } from './youtubeSearch.js';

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

  it('caches repeated searches', async () => {
    const fetchMock = mockFetch();
    vi.stubGlobal('fetch', fetchMock);
    await searchYouTubeSongs('lo-fi', 'test-key');
    await searchYouTubeSongs('LO-FI', 'test-key');
    expect(fetchMock).toHaveBeenCalledTimes(2); // search + videos once
  });

  it('requires a query and an API key', async () => {
    await expect(searchYouTubeSongs('   ', 'test-key')).rejects.toThrow(/search for/i);
    await expect(searchYouTubeSongs('song', '')).rejects.toThrow(/not configured/i);
  });

  it('tracks the daily quota', async () => {
    vi.stubGlobal('fetch', mockFetch());
    await searchYouTubeSongs('one', 'test-key');
    expect(searchQuota().used).toBe(1);
  });
});
