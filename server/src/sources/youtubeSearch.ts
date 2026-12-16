import { randomUUID } from 'node:crypto';
import { config } from '../config.js';
import {
  parseIsoDuration,
  splitArtistTitle,
  YouTubeError,
  type ResolvedSong,
} from './youtube.js';

/** A lightweight search hit the client can queue by video id. */
export type SearchResult = {
  videoId: string;
  title: string;
  artist: string;
  durationMs: number;
  thumbnailUrl: string | null;
};

type CacheEntry = { at: number; results: SearchResult[] };

const CACHE_TTL_MS = 6 * 60 * 60 * 1000; // 6 hours
const MAX_RESULTS = 10;
/** YouTube gives 100 search.list calls per day by default. */
export const SEARCH_CALLS_PER_DAY = 100;

const cache = new Map<string, CacheEntry>();

let quotaDay = '';
let searchCalls = 0;

function todayPt(): string {
  // Quota resets at midnight Pacific; approximate with the UTC-8 date label.
  return new Date(Date.now() - 8 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

function registerSearchCall(): void {
  const day = todayPt();
  if (day !== quotaDay) {
    quotaDay = day;
    searchCalls = 0;
  }
  if (searchCalls >= SEARCH_CALLS_PER_DAY) {
    throw new YouTubeError('Daily YouTube search limit reached. Try a direct link instead.', 'api_error');
  }
  searchCalls += 1;
}

export function searchQuota(): { used: number; limit: number; day: string } {
  const day = todayPt();
  return { used: day === quotaDay ? searchCalls : 0, limit: SEARCH_CALLS_PER_DAY, day };
}

/** Clear cached results (used by tests). */
export function clearSearchCache(): void {
  cache.clear();
  quotaDay = '';
  searchCalls = 0;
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

  const cacheKey = query.toLowerCase();
  const cached = cache.get(cacheKey);
  if (cached && Date.now() - cached.at < CACHE_TTL_MS) {
    return cached.results;
  }

  registerSearchCall();

  const searchUrl = new URL('https://www.googleapis.com/youtube/v3/search');
  searchUrl.searchParams.set('part', 'snippet');
  searchUrl.searchParams.set('type', 'video');
  searchUrl.searchParams.set('videoEmbeddable', 'true');
  searchUrl.searchParams.set('safeSearch', 'moderate');
  searchUrl.searchParams.set('maxResults', String(MAX_RESULTS));
  searchUrl.searchParams.set('q', query);
  searchUrl.searchParams.set('key', apiKey);

  const searchRes = await fetch(searchUrl, { headers: { Accept: 'application/json' } });
  if (!searchRes.ok) throw new YouTubeError(`YouTube search failed (${searchRes.status})`, 'api_error');

  const searchBody = (await searchRes.json()) as { items?: SearchApiItem[] };
  const items = (searchBody.items ?? []).filter((item) => item.id?.videoId);
  if (items.length === 0) return [];

  const ids = items.map((item) => item.id!.videoId!).join(',');
  const videosUrl = new URL('https://www.googleapis.com/youtube/v3/videos');
  videosUrl.searchParams.set('id', ids);
  videosUrl.searchParams.set('part', 'contentDetails,status');
  videosUrl.searchParams.set('fields', 'items(id,contentDetails(duration),status(embeddable,privacyStatus))');
  videosUrl.searchParams.set('key', apiKey);

  const videosRes = await fetch(videosUrl, { headers: { Accept: 'application/json' } });
  const videosBody = videosRes.ok
    ? ((await videosRes.json()) as { items?: VideosApiItem[] })
    : { items: [] as VideosApiItem[] };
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

  cache.set(cacheKey, { at: Date.now(), results });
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
    },
  };
}
