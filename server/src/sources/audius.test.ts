import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  audiusStreamUrl,
  clearAudiusCache,
  isAudiusLink,
  resolveAudiusFromLink,
  resolveSongFromAudius,
  searchAudiusSongs,
} from './audius.js';
import {
  resolveSongFromLinkWithFallback,
  resolveSongFromQueryWithFallback,
} from './musicResolver.js';

const tracks = [
  {
    id: 'abc123',
    title: 'Blinding Lights',
    duration: 200,
    permalink: '/weeknd/blinding-lights',
    is_streamable: true,
    user: { name: 'The Weeknd' },
    artwork: { '150x150': 'https://img/cover.jpg' },
  },
  {
    id: 'deleted',
    title: 'Deleted track',
    duration: 100,
    is_streamable: true,
    is_delete: true,
    user: { name: 'Nobody' },
  },
  {
    id: 'locked',
    title: 'Locked track',
    duration: 100,
    is_streamable: false,
    user: { name: 'Nobody' },
  },
  { id: 'noduration', title: 'No duration', duration: 0, user: { name: 'Nobody' } },
];

function stubAudius(data: unknown[] = tracks, resolved = tracks[0]) {
  const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
    const url = new URL(String(input));
    if (url.pathname.endsWith('/resolve')) {
      return { ok: true, json: async () => ({ data: resolved }) };
    }
    return { ok: true, json: async () => ({ data }) };
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

describe('Audius source', () => {
  beforeEach(() => clearAudiusCache());
  afterEach(() => vi.unstubAllGlobals());

  it('normalises search hits and drops unplayable tracks', async () => {
    stubAudius();
    const results = await searchAudiusSongs('Blinding Lights');
    expect(results).toEqual([
      {
        id: 'abc123',
        title: 'Blinding Lights',
        artist: 'The Weeknd',
        durationMs: 200_000,
        thumbnailUrl: 'https://img/cover.jpg',
        url: 'https://audius.co/weeknd/blinding-lights',
      },
    ]);
  });

  it('caches searches case-insensitively', async () => {
    const fetchMock = stubAudius();
    await searchAudiusSongs('Blinding Lights');
    await searchAudiusSongs('blinding lights');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('resolves a query to a playable Audius source with a stream URL', async () => {
    stubAudius();
    const resolved = await resolveSongFromAudius('Blinding Lights');
    expect(resolved.source).toMatchObject({
      source: 'audius',
      sourceId: 'abc123',
      durationMs: 200_000,
      embeddable: true,
      streamUrl: audiusStreamUrl('abc123'),
    });
    expect(resolved.song.artist).toBe('The Weeknd');
  });

  it('recognises Audius links and resolves them through the API', async () => {
    stubAudius();
    expect(isAudiusLink('https://audius.co/weeknd/blinding-lights')).toBe(true);
    expect(isAudiusLink('https://youtu.be/dQw4w9WgXcQ')).toBe(false);

    const resolved = await resolveAudiusFromLink('https://audius.co/weeknd/blinding-lights');
    expect(resolved.source.source).toBe('audius');
    expect(resolved.song.title).toBe('Blinding Lights');
  });

  it('falls back to Audius when YouTube is unavailable', async () => {
    stubAudius();
    const resolved = await resolveSongFromQueryWithFallback('Blinding Lights');
    expect(resolved.source.source).toBe('audius');
  });

  it('routes pasted Audius links through the fallback resolver', async () => {
    stubAudius();
    const resolved = await resolveSongFromLinkWithFallback('audius.co/weeknd/blinding-lights');
    expect(resolved.source).toMatchObject({ source: 'audius', sourceId: 'abc123' });
  });
});
