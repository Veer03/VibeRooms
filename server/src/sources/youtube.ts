import { randomUUID } from 'node:crypto';
import type { Playable, Song } from '@viberooms/shared';
import { config } from '../config.js';
import { cacheGet, cacheSet } from './searchStore.js';
import { QuotaExceededError, reserveYouTubeLookup } from './searchBudget.js';

const VIDEO_CACHE_TTL_MS = 6 * 60 * 60 * 1000;

const YT_VIDEO_ID = /^[A-Za-z0-9_-]{11}$/;

export type ResolvedSong = {
  song: Song;
  source: Playable;
};

export class YouTubeError extends Error {
  constructor(
    message: string,
    readonly code: 'not_configured' | 'invalid_url' | 'not_found' | 'not_embeddable' | 'api_error',
  ) {
    super(message);
    this.name = 'YouTubeError';
  }
}

/** Pull an 11-character video id out of common YouTube / YouTube Music URL shapes. */
export function extractVideoId(input: string): string | null {
  const raw = input.trim();
  if (!raw) return null;
  if (YT_VIDEO_ID.test(raw)) return raw;

  let url: URL;
  try {
    url = new URL(raw.startsWith('http') ? raw : `https://${raw}`);
  } catch {
    return null;
  }

  const host = url.hostname.toLowerCase().replace(/^www\./, '').replace(/^m\./, '');
  if (host === 'youtu.be') {
    const id = url.pathname.split('/').filter(Boolean)[0] ?? '';
    return YT_VIDEO_ID.test(id) ? id : null;
  }

  if (host === 'youtube.com' || host === 'music.youtube.com' || host === 'youtube-nocookie.com') {
    const v = url.searchParams.get('v');
    if (v && YT_VIDEO_ID.test(v)) return v;
    const match = url.pathname.match(/\/(?:embed|shorts|live)\/([A-Za-z0-9_-]{11})/);
    if (match) return match[1] ?? null;
  }

  return null;
}

export function parseIsoDuration(value: string): number {
  const match = value.match(/^P(?:(\d+)D)?T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+(?:\.\d+)?)S)?$/);
  if (!match) return 0;
  const days = Number(match[1] ?? 0);
  const hours = Number(match[2] ?? 0);
  const minutes = Number(match[3] ?? 0);
  const seconds = Number(match[4] ?? 0);
  return Math.round((((days * 24 + hours) * 60 + minutes) * 60 + seconds) * 1000);
}

/** Turn a video title like "Artist - Song (Official Video)" into artist/title fields. */
export function splitArtistTitle(videoTitle: string, channelTitle: string): { artist: string; title: string } {
  let title = videoTitle.replace(/\s+/g, ' ').trim();
  title = title.replace(/\((?:official\s*)?(?:music\s*)?(?:video|audio|lyrics?|visualizer|lyric video)\)/gi, '').trim();
  title = title.replace(/\[(?:official\s*)?(?:music\s*)?(?:video|audio|lyrics?|visualizer)\]/gi, '').trim();
  title = title.replace(/\s*[|｜]\s*(?:official|lyrics?|audio|video).*$/gi, '').trim();

  const dash = title.split(/\s+[-–—]\s+/);
  if (dash.length >= 2 && dash[0] && dash[1]) {
    return { artist: dash[0].trim(), title: dash.slice(1).join(' - ').trim() };
  }

  const channelArtist = channelTitle.replace(/\s*-\s*Topic$/i, '').trim();
  return { artist: channelArtist || 'Unknown artist', title: title || videoTitle };
}

type YouTubeVideoItem = {
  id: string;
  snippet?: {
    title?: string;
    channelTitle?: string;
    thumbnails?: { high?: { url?: string }; medium?: { url?: string } };
  };
  contentDetails?: { duration?: string };
  status?: { embeddable?: boolean; privacyStatus?: string };
};

export type YouTubeVideoDetails = {
  videoId: string;
  title: string;
  artist: string;
  durationMs: number;
  embeddable: boolean;
  thumbnailUrl: string | null;
};

export async function fetchVideoDetails(
  videoId: string,
  apiKey = config.YOUTUBE_API_KEY,
): Promise<YouTubeVideoDetails> {
  if (!apiKey) {
    throw new YouTubeError(
      'YouTube is not configured. Add YOUTUBE_API_KEY to server/.env.',
      'not_configured',
    );
  }

  const cacheKey = `yt:video:${videoId}`;
  const cached = await cacheGet<YouTubeVideoDetails>(cacheKey, VIDEO_CACHE_TTL_MS);
  if (cached) return cached;

  try {
    await reserveYouTubeLookup();
  } catch (error) {
    if (error instanceof QuotaExceededError) {
      throw new YouTubeError(error.message, 'api_error');
    }
    throw error;
  }

  const url = new URL('https://www.googleapis.com/youtube/v3/videos');
  url.searchParams.set('id', videoId);
  url.searchParams.set('part', 'snippet,contentDetails,status');
  url.searchParams.set('fields', 'items(id,snippet(title,channelTitle,thumbnails),contentDetails(duration),status(embeddable,privacyStatus))');
  url.searchParams.set('key', apiKey);

  let res: Response;
  try {
    res = await fetch(url, {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(10_000),
    });
  } catch {
    throw new YouTubeError('Could not reach YouTube right now', 'api_error');
  }
  if (!res.ok) {
    throw new YouTubeError('YouTube API request failed', 'api_error');
  }

  let body: { items?: YouTubeVideoItem[] };
  try {
    body = (await res.json()) as { items?: YouTubeVideoItem[] };
  } catch {
    throw new YouTubeError('YouTube returned an invalid response', 'api_error');
  }
  const item = body.items?.[0];
  if (!item) throw new YouTubeError('Video not found or removed', 'not_found');

  const durationMs = parseIsoDuration(item.contentDetails?.duration ?? '');
  if (!durationMs) throw new YouTubeError('Video duration unavailable', 'api_error');

  const embeddable = item.status?.embeddable === true && item.status?.privacyStatus === 'public';
  const { artist, title } = splitArtistTitle(item.snippet?.title ?? '', item.snippet?.channelTitle ?? '');
  const thumbnailUrl =
    item.snippet?.thumbnails?.high?.url ?? item.snippet?.thumbnails?.medium?.url ?? null;
  const details: YouTubeVideoDetails = { videoId, title, artist, durationMs, embeddable, thumbnailUrl };
  await cacheSet(cacheKey, details);
  return details;
}

export async function resolveSongFromLink(input: string): Promise<ResolvedSong> {
  const videoId = extractVideoId(input);
  if (!videoId) {
    throw new YouTubeError('That does not look like a YouTube link.', 'invalid_url');
  }

  const details = await fetchVideoDetails(videoId);
  if (!details.embeddable) {
    throw new YouTubeError('That video cannot be played in an embedded player.', 'not_embeddable');
  }

  return {
    song: {
      id: randomUUID(),
      artist: details.artist,
      title: details.title,
      mbid: null,
      language: null,
      genres: [],
      blocked: false,
    },
    source: {
      source: 'youtube',
      sourceId: details.videoId,
      durationMs: details.durationMs,
      embeddable: true,
      thumbnailUrl: details.thumbnailUrl,
    },
  };
}
