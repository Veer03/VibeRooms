import { randomUUID } from 'node:crypto';
import { config } from '../config.js';
import {
  parseIsoDuration,
  splitArtistTitle,
  YouTubeError,
  type ResolvedSong,
} from './youtube.js';
import { cacheGet, cacheSet, clearSearchStoreForTests } from './searchStore.js';
import {
  QuotaExceededError,
  SEARCH_CALLS_PER_DAY,
  reserveYouTubeSearch,
  resetSearchBudgetForTests,
  searchQuota,
} from './searchBudget.js';

export { SEARCH_CALLS_PER_DAY, searchQuota };

/** A lightweight search hit the client can queue by video id. */
export type SearchResult = {
  videoId: string;
  title: string;
  artist: string;
  durationMs: number;
  thumbnailUrl: string | null;
};

const CACHE_TTL_MS = 6 * 60 * 60 * 1000; // 6 hours
const MAX_RESULTS = 10;

/** Clear cached results + quota counters (used by tests). */
export function clearSearchCache(): void {
  clearSearchStoreForTests();
  resetSearchBudgetForTests();
}

type SearchApiItem = {
  id?: { videoId?: string };
  snippet?: {
    title?: string;
    channelTitle?: string;
    thumbnails?: { medium?: { url?: string }; default?: { url?: string } };
  };
};

type VideosApiItem = {
  id: string;
  contentDetails?: { duration?: string };
  status?: { embeddable?: boolean; privacyStatus?: string };
};

export async function searchYouTubeSongs(
  rawQuery: string,
  apiKey = config.YOUTUBE_API_KEY,
): Promise<SearchResult[]> {
  const query = rawQuery.trim().replace(/\s+/g, ' ').slice(0, 120);
  if (!query) throw new YouTubeError('Type something to search for', 'invalid_url');
  if (!apiKey) {
    throw new YouTubeError(
      'YouTube search is not configured. Add YOUTUBE_API_KEY to server/.env, or paste a direct link.',
      'not_configured',
    );
  }

  const cacheKey = `yt:search:${query.toLowerCase()}`;
  const cached = await cacheGet<SearchResult[]>(cacheKey, CACHE_TTL_MS);
  if (cached) return cached;

  try {
    await reserveYouTubeSearch();
  } catch (error) {
    if (error instanceof QuotaExceededError) {
      throw new YouTubeError(error.message, 'api_error');
    }
    throw error;
  }

  const searchUrl = new URL('https://www.googleapis.com/youtube/v3/search');
  searchUrl.searchParams.set('part', 'snippet');
  searchUrl.searchParams.set('type', 'video');
  searchUrl.searchParams.set('videoEmbeddable', 'true');
  searchUrl.searchParams.set('safeSearch', 'moderate');
  searchUrl.searchParams.set('maxResults', String(MAX_RESULTS));
  searchUrl.searchParams.set('q', query);
  searchUrl.searchParams.set('key', apiKey);

  let searchRes: Response;
  try {
    searchRes = await fetch(searchUrl, {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(10_000),
    });
  } catch {
    throw new YouTubeError('Could not reach YouTube right now', 'api_error');
  }
  if (!searchRes.ok) {
    if (searchRes.status === 403) {
      throw new YouTubeError(
        'YouTube search quota is exhausted or the API key is restricted. Try Audius/Jamendo or a direct link.',
        'api_error',
      );
    }
    throw new YouTubeError('YouTube search failed', 'api_error');
  }

  let searchBody: { items?: SearchApiItem[] };
  try {
    searchBody = (await searchRes.json()) as { items?: SearchApiItem[] };
  } catch {
    throw new YouTubeError('YouTube returned an invalid response', 'api_error');
  }
  const items = (searchBody.items ?? []).filter((item) => item.id?.videoId);
  if (items.length === 0) {
    await cacheSet(cacheKey, []);
    return [];
  }

  const ids = items.map((item) => item.id!.videoId!).join(',');
  const videosUrl = new URL('https://www.googleapis.com/youtube/v3/videos');
  videosUrl.searchParams.set('id', ids);
  videosUrl.searchParams.set('part', 'contentDetails,status');
  videosUrl.searchParams.set('fields', 'items(id,contentDetails(duration),status(embeddable,privacyStatus))');
  videosUrl.searchParams.set('key', apiKey);

  let videosRes: Response | null = null;
  try {
    videosRes = await fetch(videosUrl, {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(10_000),
    });
  } catch {
    videosRes = null;
  }
  let videosBody: { items?: VideosApiItem[] } = { items: [] };
  if (videosRes?.ok) {
    try {
      videosBody = (await videosRes.json()) as { items?: VideosApiItem[] };
    } catch {
      videosBody = { items: [] };
    }
  }
  const details = new Map((videosBody.items ?? []).map((item) => [item.id, item]));

  const results: SearchResult[] = [];
  for (const item of items) {
    const videoId = item.id!.videoId!;
    const meta = details.get(videoId);
    const durationMs = parseIsoDuration(meta?.contentDetails?.duration ?? '');
    const playable = meta?.status?.embeddable === true && meta?.status?.privacyStatus === 'public';
    if (!playable || durationMs <= 0) continue;

    const { artist, title } = splitArtistTitle(item.snippet?.title ?? '', item.snippet?.channelTitle ?? '');
    results.push({
      videoId,
      title,
      artist,
      durationMs,
      thumbnailUrl:
        item.snippet?.thumbnails?.medium?.url ?? item.snippet?.thumbnails?.default?.url ?? null,
    });
  }

  await cacheSet(cacheKey, results);
  return results;
}

/** Resolve a catalog suggestion ("Artist Title") into a queueable song. */
export async function resolveSongFromQuery(
  query: string,
  apiKey = config.YOUTUBE_API_KEY,
): Promise<ResolvedSong> {
  const results = await searchYouTubeSongs(query, apiKey);
  const first = results[0];
  if (!first) {
    throw new YouTubeError('No playable video matched that song', 'not_found');
  }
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
      source: 'youtube',
      sourceId: first.videoId,
      durationMs: first.durationMs,
      embeddable: true,
      thumbnailUrl: first.thumbnailUrl,
    },
  };
}
