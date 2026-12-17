import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  clearJamendoCache,
  extractJamendoTrackId,
  isJamendoLink,
  jamendoEnabled,
  resolveJamendoFromLink,
  resolveSongFromJamendo,
  searchJamendoSongs,
} from './jamendo.js';

const tracks = [
  {
    id: 42,
    name: 'Sunny Day',
    duration: 185,
    artist_name: 'Free Artist',
    image: 'https://img/jamendo.jpg',
    audio: 'https://stream/jamendo-42.mp3',
    shareurl: 'https://www.jamendo.com/track/42/sunny-day',
  },
  {
    id: 43,
    name: 'No audio',
    duration: 120,
    artist_name: 'Broken',
  },
  {
    id: 44,
    name: 'Zero duration',
    duration: 0,
    artist_name: 'Broken',
    audio: 'https://stream/jamendo-44.mp3',
  },
];

function stubJamendo(results: unknown[] = tracks) {
  const fetchMock = vi.fn(async (_input: RequestInfo | URL) => ({
    ok: true,
    json: async () => ({ results }),
  }));
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

describe('Jamendo source', () => {
  beforeEach(() => clearJamendoCache());
  afterEach(() => vi.unstubAllGlobals());

  it('is only enabled when a client id is configured', () => {
    expect(jamendoEnabled('client-id')).toBe(true);
    expect(jamendoEnabled('')).toBe(false);
  });

  it('normalises search hits and drops unplayable tracks', async () => {
    stubJamendo();
    const results = await searchJamendoSongs('Sunny Day', 'client-id');
    expect(results).toEqual([
      {
        id: '42',
        title: 'Sunny Day',
        artist: 'Free Artist',
        durationMs: 185_000,
        thumbnailUrl: 'https://img/jamendo.jpg',
        url: 'https://www.jamendo.com/track/42/sunny-day',
        streamUrl: 'https://stream/jamendo-42.mp3',
      },
    ]);
  });

  it('uses the official API endpoint with the client id and caches searches', async () => {
    const fetchMock = stubJamendo();
    await searchJamendoSongs('Sunny Day', 'client-id');
    await searchJamendoSongs('sunny day', 'client-id');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const url = new URL(String(fetchMock.mock.calls[0]?.[0]));
    expect(url.origin).toBe('https://api.jamendo.com');
    expect(url.pathname).toBe('/v3.0/tracks/');
    expect(url.searchParams.get('client_id')).toBe('client-id');
    expect(url.searchParams.get('format')).toBe('json');
    expect(url.searchParams.get('audioformat')).toBe('mp32');
  });

  it('rejects searches without a client id', async () => {
    await expect(searchJamendoSongs('Sunny Day', '')).rejects.toThrow(/not configured/i);
  });

  it('resolves a Jamendo track to a playable stream source', async () => {
    stubJamendo();
    const resolved = await resolveSongFromJamendo('Sunny Day', 'client-id');
    expect(resolved.source).toMatchObject({
      source: 'jamendo',
      sourceId: '42',
      durationMs: 185_000,
      embeddable: true,
      streamUrl: 'https://stream/jamendo-42.mp3',
      thumbnailUrl: 'https://img/jamendo.jpg',
    });
    expect(resolved.song.artist).toBe('Free Artist');
  });

  it('recognises Jamendo links and extracts track ids', () => {
    expect(isJamendoLink('https://www.jamendo.com/track/42/sunny-day')).toBe(true);
    expect(isJamendoLink('jamendo.com/track/42')).toBe(true);
    expect(isJamendoLink('https://youtu.be/dQw4w9WgXcQ')).toBe(false);
    expect(extractJamendoTrackId('https://www.jamendo.com/track/42/sunny-day')).toBe('42');
    expect(extractJamendoTrackId('https://www.jamendo.com/?id=99')).toBe('99');
    expect(extractJamendoTrackId('https://www.jamendo.com/artist/42')).toBeNull();
  });

  it('resolves Jamendo links through the official API', async () => {
    stubJamendo();
    const resolved = await resolveJamendoFromLink(
      'https://www.jamendo.com/track/42/sunny-day',
      'client-id',
    );
    expect(resolved.source).toMatchObject({ source: 'jamendo', sourceId: '42' });
    expect(resolved.song.title).toBe('Sunny Day');
  });

  it('reports a missing track link clearly', async () => {
    await expect(resolveJamendoFromLink('https://www.jamendo.com/artist/42', 'client-id')).rejects.toThrow(
      /Jamendo track link/i,
    );
  });
});
