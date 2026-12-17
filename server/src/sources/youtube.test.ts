import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  extractVideoId,
  fetchVideoDetails,
  parseIsoDuration,
  resolveSongFromLink,
  splitArtistTitle,
} from './youtube.js';
import { clearSearchCache } from './youtubeSearch.js';

describe('extractVideoId', () => {
  it.each([
    ['dQw4w9WgXcQ', 'dQw4w9WgXcQ'],
    ['https://www.youtube.com/watch?v=dQw4w9WgXcQ', 'dQw4w9WgXcQ'],
    ['https://youtu.be/dQw4w9WgXcQ?t=42', 'dQw4w9WgXcQ'],
    ['https://music.youtube.com/watch?v=dQw4w9WgXcQ&feature=share', 'dQw4w9WgXcQ'],
    ['https://www.youtube.com/embed/dQw4w9WgXcQ', 'dQw4w9WgXcQ'],
    ['https://www.youtube.com/shorts/dQw4w9WgXcQ', 'dQw4w9WgXcQ'],
    ['https://www.youtube.com/live/dQw4w9WgXcQ', 'dQw4w9WgXcQ'],
    ['youtube.com/watch?v=dQw4w9WgXcQ', 'dQw4w9WgXcQ'],
  ])('extracts from %s', (input, expected) => {
    expect(extractVideoId(input)).toBe(expected);
  });

  it.each([
    [''],
    ['not a link'],
    ['https://example.com/watch?v=dQw4w9WgXcQ'],
    ['https://www.youtube.com/watch?v=short'],
    ['https://www.youtube.com/watch?v=bad!id12345'],
  ])('rejects %s', (input) => {
    expect(extractVideoId(input)).toBeNull();
  });
});

describe('parseIsoDuration', () => {
  it.each([
    ['PT3M33S', 213_000],
    ['PT1H2M3S', 3_723_000],
    ['PT45S', 45_000],
    ['P1DT1S', 86_401_000],
    ['PT1.5S', 1_500],
  ])('parses %s', (input, expected) => {
    expect(parseIsoDuration(input)).toBe(expected);
  });

  it('returns 0 for invalid durations', () => {
    expect(parseIsoDuration('nope')).toBe(0);
  });
});

describe('splitArtistTitle', () => {
  it('splits dash titles and strips video suffixes', () => {
    expect(splitArtistTitle('Artist - Song (Official Video)', 'Artist - Topic')).toEqual({
      artist: 'Artist',
      title: 'Song',
    });
  });

  it('uses the Topic channel artist when the title has no dash', () => {
    expect(splitArtistTitle('Song Name (Lyrics)', 'Some Artist - Topic')).toEqual({
      artist: 'Some Artist',
      title: 'Song Name',
    });
  });

  it('falls back to unknown artist', () => {
    expect(splitArtistTitle('Just A Song', '')).toEqual({
      artist: 'Unknown artist',
      title: 'Just A Song',
    });
  });
});

describe('fetchVideoDetails', () => {
  beforeEach(() => clearSearchCache());
  afterEach(() => vi.unstubAllGlobals());

  it('maps a public embeddable video', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({
        ok: true,
        json: async () => ({
          items: [
            {
              id: 'dQw4w9WgXcQ',
              snippet: { title: 'Rick Astley - Never Gonna Give You Up', channelTitle: 'Rick Astley' },
              contentDetails: { duration: 'PT3M33S' },
              status: { embeddable: true, privacyStatus: 'public' },
            },
          ],
        }),
      })),
    );

    await expect(fetchVideoDetails('dQw4w9WgXcQ', 'test-key')).resolves.toMatchObject({
      videoId: 'dQw4w9WgXcQ',
      artist: 'Rick Astley',
      title: 'Never Gonna Give You Up',
      durationMs: 213_000,
      embeddable: true,
    });
  });

  it('marks non-public or non-embeddable videos', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({
        ok: true,
        json: async () => ({
          items: [
            {
              id: 'dQw4w9WgXcQ',
              snippet: { title: 'A - B', channelTitle: 'A' },
              contentDetails: { duration: 'PT1M' },
              status: { embeddable: false, privacyStatus: 'public' },
            },
          ],
        }),
      })),
    );

    await expect(fetchVideoDetails('dQw4w9WgXcQ', 'test-key')).resolves.toMatchObject({
      embeddable: false,
    });
  });

  it('throws when the key is missing', async () => {
    await expect(fetchVideoDetails('dQw4w9WgXcQ', '')).rejects.toThrow(/not configured/i);
  });

  it('throws when the video is missing', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({ ok: true, json: async () => ({ items: [] }) })),
    );
    await expect(fetchVideoDetails('dQw4w9WgXcQ', 'test-key')).rejects.toThrow(/not found/i);
  });

  it('rejects non-embeddable links before queueing', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({
        ok: true,
        json: async () => ({
          items: [
            {
              id: 'dQw4w9WgXcQ',
              snippet: { title: 'A - B', channelTitle: 'A' },
              contentDetails: { duration: 'PT1M' },
              status: { embeddable: false, privacyStatus: 'public' },
            },
          ],
        }),
      })),
    );

    await expect(resolveSongFromLink('https://youtu.be/dQw4w9WgXcQ')).rejects.toThrow(/embedded player/i);
  });

  it('caches video details so link lookups do not repeat API calls', async () => {
    const fetchMock = vi.fn(async () => ({
      ok: true,
      json: async () => ({
        items: [
          {
            id: 'dQw4w9WgXcQ',
            snippet: {
              title: 'Rick Astley - Never Gonna Give You Up',
              channelTitle: 'Rick Astley',
              thumbnails: { high: { url: 'https://img/high.jpg' } },
            },
            contentDetails: { duration: 'PT3M33S' },
            status: { embeddable: true, privacyStatus: 'public' },
          },
        ],
      }),
    }));
    vi.stubGlobal('fetch', fetchMock);
    const first = await fetchVideoDetails('dQw4w9WgXcQ', 'test-key');
    const second = await fetchVideoDetails('dQw4w9WgXcQ', 'test-key');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(second).toEqual(first);
    expect(second.thumbnailUrl).toBe('https://img/high.jpg');
  });
});
