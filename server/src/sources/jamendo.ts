import { randomUUID } from 'node:crypto';
import type { ResolvedSong } from './youtube.js';
import { config } from '../config.js';
import { cacheGet, cacheSet, clearSearchStoreForTests } from './searchStore.js';

/**
 * Optional Jamendo source. Uses the official Jamendo API v3.0
 * (api.jamendo.com) with the app's client id. Tracks play through HTML5 audio.
 */
const API_BASE = 'https://api.jamendo.com/v3.0';
const SEARCH_TTL_MS = 10 * 60 * 1000;
const TRACK_TTL_MS = 6 * 60 * 60 * 1000;
const SEARCH_LIMIT = 8;
const REQUEST_TIMEOUT_MS = 10_000;

export class JamendoError extends Error {
  constructor(
    message: string,
    readonly code: 'not_found' | 'api_error' | 'invalid_url' | 'not_configured',
  ) {
    super(message);
    this.name = 'JamendoError';
  }
}

export type JamendoSearchResult = {
  id: string;
  title: string;
  artist: string;
  durationMs: number;
  thumbnailUrl: string | null;
  /** Public Jamendo page, accepted by the add-by-link flow. */
  url: string;
  /** Direct audio stream URL. */
  streamUrl: string;
};

type JamendoTrack = {
  id?: string | number;
  name?: string;
  duration?: number;
  artist_name?: string;
  image?: string;
  audio?: string;
  audiodownload?: string;
  shareurl?: string;
};

export function jamendoEnabled(clientId = config.JAMENDO_CLIENT_ID): boolean {
  return Boolean(clientId);
}

/** Clear cached searches (used by tests). */
export function clearJamendoCache(): void {
  clearSearchStoreForTests();
}

export function isJamendoLink(input: string): boolean {
  const raw = input.trim();
  if (!raw) return false;
  try {
    const url = new URL(raw.startsWith('http') ? raw : `https://${raw}`);
    const host = url.hostname.toLowerCase().replace(/^www\./, '');
    return host === 'jamendo.com' || host.endsWith('.jamendo.com');
  } catch {
    return false;
  }
}

export function extractJamendoTrackId(input: string): string | null {
  const raw = input.trim();
  if (!raw) return null;
  try {
    const url = new URL(raw.startsWith('http') ? raw : `https://${raw}`);
    const match = url.pathname.match(/\/track\/(\d+)/i);
    if (match?.[1]) return match[1];
    if (url.hostname.toLowerCase().endsWith('jamendo.com')) {
      const id = url.searchParams.get('id');
      if (id && /^\d+$/.test(id)) return id;
    }
  } catch {
    return null;
  }
  return null;
}

function toResult(track: JamendoTrack): JamendoSearchResult | null {
  const id = track.id === undefined || track.id === null ? '' : String(track.id);
  const streamUrl = track.audio || track.audiodownload || '';
  if (!id || !track.name || !streamUrl) return null;
  const durationMs = Math.round((track.duration ?? 0) * 1000);
  if (!Number.isFinite(durationMs) || durationMs <= 0) return null;
  return {
    id,
    title: track.name,
    artist: track.artist_name?.trim() || 'Unknown artist',
    durationMs,
    thumbnailUrl: track.image || null,
    url: track.shareurl || `https://www.jamendo.com/track/${id}`,
    streamUrl,
  };
}

async function jamendoGet<T>(
  path: string,
  params: Record<string, string>,
  clientId = config.JAMENDO_CLIENT_ID,
): Promise<T> {
  if (!clientId) {
    throw new JamendoError(
      'Jamendo is not configured. Add JAMENDO_CLIENT_ID to server/.env.',
      'not_configured',
    );
  }
  const url = new URL(`${API_BASE}${path}`);
  url.searchParams.set('client_id', clientId);
  url.searchParams.set('format', 'json');
  for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);

  let res: Response;
  try {
    res = await fetch(url, {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
  } catch {
    throw new JamendoError('Could not reach Jamendo right now', 'api_error');
  }
  if (!res.ok) {
    throw new JamendoError(`Jamendo request failed (${res.status})`, 'api_error');
  }
  try {
    return (await res.json()) as T;
  } catch {
    throw new JamendoError('Jamendo returned an invalid response', 'api_error');
  }
}

export async function searchJamendoSongs(
  rawQuery: string,
  clientId = config.JAMENDO_CLIENT_ID,
): Promise<JamendoSearchResult[]> {
  const query = rawQuery.trim().replace(/\s+/g, ' ').slice(0, 120);
  if (!query) throw new JamendoError('Type something to search for', 'invalid_url');
  if (!clientId) {
    throw new JamendoError(
      'Jamendo is not configured. Add JAMENDO_CLIENT_ID to server/.env.',
      'not_configured',
    );
  }

  const cacheKey = `jamendo:search:${query.toLowerCase()}`;
  const cached = await cacheGet<JamendoSearchResult[]>(cacheKey, SEARCH_TTL_MS);
  if (cached) return cached;

  const body = await jamendoGet<{ results?: JamendoTrack[] }>(
    '/tracks/',
    {
      search: query,
      limit: String(SEARCH_LIMIT),
      audioformat: 'mp32',
      imagesize: '300',
    },
    clientId,
  );

  const results: JamendoSearchResult[] = [];
  const seen = new Set<string>();
  for (const track of body.results ?? []) {
    const result = toResult(track);
    if (!result || seen.has(result.id)) continue;
    seen.add(result.id);
    results.push(result);
  }

  await cacheSet(cacheKey, results);
  return results;
}

function toResolved(result: JamendoSearchResult): ResolvedSong {
  return {
    song: {
      id: randomUUID(),
      artist: result.artist,
      title: result.title,
      mbid: null,
      language: null,
      genres: [],
      blocked: false,
    },
    source: {
      source: 'jamendo',
      sourceId: result.id,
      durationMs: result.durationMs,
      embeddable: true,
      streamUrl: result.streamUrl,
      thumbnailUrl: result.thumbnailUrl,
    },
  };
}

/** Resolve an "Artist Title" query to the first streamable Jamendo track. */
export async function resolveSongFromJamendo(
  query: string,
  clientId = config.JAMENDO_CLIENT_ID,
): Promise<ResolvedSong> {
  const results = await searchJamendoSongs(query, clientId);
  const first = results[0];
  if (!first) throw new JamendoError('No streamable Jamendo track matched that song', 'not_found');
  return toResolved(first);
}

/** Resolve a public jamendo.com/track/<id> URL through the official API. */
export async function resolveJamendoFromLink(
  input: string,
  clientId = config.JAMENDO_CLIENT_ID,
): Promise<ResolvedSong> {
  const id = extractJamendoTrackId(input);
  if (!id) {
    throw new JamendoError('That does not look like a Jamendo track link', 'invalid_url');
  }
  const cacheKey = `jamendo:track:${id}`;
  const cached = await cacheGet<JamendoSearchResult>(cacheKey, TRACK_TTL_MS);
  if (cached) return toResolved(cached);

  const body = await jamendoGet<{ results?: JamendoTrack[] }>(
    '/tracks/',
    { id, audioformat: 'mp32', imagesize: '300' },
    clientId,
  );
  const result = (body.results ?? []).map(toResult).find((entry): entry is JamendoSearchResult => Boolean(entry));
  if (!result) throw new JamendoError('Jamendo track not found', 'not_found');
  await cacheSet(cacheKey, result);
  return toResolved(result);
}
