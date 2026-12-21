import { randomUUID } from 'node:crypto';
import type { ResolvedSong } from './youtube.js';
import { config } from '../config.js';
import { cacheGet, cacheSet, clearSearchStoreForTests } from './searchStore.js';
import { httpsUrl, isHttpsDomainUrl } from './urls.js';

/**
 * Audius fallback source. We only use the official public API gateway
 * (api.audius.co); no scraping or unofficial resolvers.
 */
const API_BASE = 'https://api.audius.co/v1';
const SEARCH_TTL_MS = 10 * 60 * 1000;
const SEARCH_LIMIT = 8;
const REQUEST_TIMEOUT_MS = 10_000;

export const AUDIUS_APP_NAME = config.AUDIUS_APP_NAME ?? 'VibeRooms';

export class AudiusError extends Error {
  constructor(
    message: string,
    readonly code: 'not_found' | 'api_error' | 'invalid_url',
  ) {
    super(message);
    this.name = 'AudiusError';
  }
}

export type AudiusSearchResult = {
  id: string;
  title: string;
  artist: string;
  durationMs: number;
  thumbnailUrl: string | null;
  /** Public Audius page, accepted by the add-by-link flow. */
  url: string;
};

type AudiusTrack = {
  id?: string;
  title?: string;
  duration?: number;
  permalink?: string;
  is_streamable?: boolean;
  is_delete?: boolean;
  user?: { name?: string };
  artwork?: { '150x150'?: string; '480x480'?: string };
};

/** Clear cached searches (used by tests). */
export function clearAudiusCache(): void {
  clearSearchStoreForTests();
}

export function audiusStreamUrl(trackId: string, appName = AUDIUS_APP_NAME): string {
  return `${API_BASE}/tracks/${encodeURIComponent(trackId)}/stream?app_name=${encodeURIComponent(appName)}`;
}

export function isAudiusLink(input: string): boolean {
  return Boolean(isHttpsDomainUrl(input, 'audius.co'));
}

function toResult(track: AudiusTrack): AudiusSearchResult | null {
  if (!track.id || !track.title || track.is_delete === true || track.is_streamable === false) {
    return null;
  }
  const durationMs = Math.round((track.duration ?? 0) * 1000);
  if (!Number.isFinite(durationMs) || durationMs <= 0) return null;
  const permalink =
    typeof track.permalink === 'string' && /^\/[A-Za-z0-9/_-]*$/.test(track.permalink)
      ? track.permalink
      : `/tracks/${encodeURIComponent(track.id)}`;
  return {
    id: track.id,
    title: track.title,
    artist: track.user?.name?.trim() || 'Unknown artist',
    durationMs,
    thumbnailUrl: httpsUrl(track.artwork?.['150x150']) ?? httpsUrl(track.artwork?.['480x480']),
    url: `https://audius.co${permalink}`,
  };
}

async function audiusGet<T>(path: string, params: Record<string, string>): Promise<T> {
  const url = new URL(`${API_BASE}${path}`);
  for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);

  let res: Response;
  try {
    res = await fetch(url, {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
  } catch {
    throw new AudiusError('Could not reach Audius right now', 'api_error');
  }
  if (!res.ok) {
    throw new AudiusError('Could not reach Audius right now', 'api_error');
  }
  try {
    return (await res.json()) as T;
  } catch {
    throw new AudiusError('Audius returned an invalid response', 'api_error');
  }
}

export async function searchAudiusSongs(
  rawQuery: string,
  appName = AUDIUS_APP_NAME,
): Promise<AudiusSearchResult[]> {
  const query = rawQuery.trim().replace(/\s+/g, ' ').slice(0, 120);
  if (!query) throw new AudiusError('Type something to search for', 'invalid_url');

  const cacheKey = `audius:search:${query.toLowerCase()}`;
  const cached = await cacheGet<AudiusSearchResult[]>(cacheKey, SEARCH_TTL_MS);
  if (cached) return cached;

  const body = await audiusGet<{ data?: AudiusTrack[] }>('/tracks/search', {
    query,
    app_name: appName,
    limit: String(SEARCH_LIMIT),
  });

  const results: AudiusSearchResult[] = [];
  const seen = new Set<string>();
  for (const track of body.data ?? []) {
    const result = toResult(track);
    if (!result || seen.has(result.id)) continue;
    seen.add(result.id);
    results.push(result);
  }

  await cacheSet(cacheKey, results);
  return results;
}

function toResolved(track: AudiusTrack): ResolvedSong {
  const result = toResult(track);
  if (!result) throw new AudiusError('That Audius track cannot be streamed', 'not_found');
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
      source: 'audius',
      sourceId: result.id,
      durationMs: result.durationMs,
      embeddable: true,
      streamUrl: audiusStreamUrl(result.id),
      thumbnailUrl: result.thumbnailUrl,
    },
  };
}

/** Resolve an "Artist Title" query to the first streamable Audius track. */
export async function resolveSongFromAudius(
  query: string,
  appName = AUDIUS_APP_NAME,
): Promise<ResolvedSong> {
  const results = await searchAudiusSongs(query, appName);
  const first = results[0];
  if (!first) throw new AudiusError('No streamable Audius track matched that song', 'not_found');

  return {
    song: {
      id: randomUUID(),
      artist: first.artist,
      title: first.title,
      mbid: null,
      language: null,
      genres: [],
      blocked: false,
    },
    source: {
      source: 'audius',
      sourceId: first.id,
      durationMs: first.durationMs,
      embeddable: true,
      streamUrl: audiusStreamUrl(first.id, appName),
      thumbnailUrl: first.thumbnailUrl,
    },
  };
}

/** Resolve a public audius.co track URL through the official resolve endpoint. */
export async function resolveAudiusFromLink(
  input: string,
  appName = AUDIUS_APP_NAME,
): Promise<ResolvedSong> {
  const raw = input.trim();
  const parsed = isHttpsDomainUrl(raw, 'audius.co');
  if (!parsed) {
    throw new AudiusError('That does not look like an Audius link', 'invalid_url');
  }
  const normalized = `https://${parsed.hostname.toLowerCase().replace(/^www\./, '')}${parsed.pathname}${parsed.search}`;
  const body = await audiusGet<{ data?: AudiusTrack }>('/resolve', {
    url: normalized,
    app_name: appName,
  });
  if (!body.data) throw new AudiusError('Audius track not found', 'not_found');
  return toResolved(body.data);
}
