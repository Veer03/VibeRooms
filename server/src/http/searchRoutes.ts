import { Router, type ErrorRequestHandler, type Request } from 'express';
import type { MusicSourceId } from '@viberooms/shared';
import { config } from '../config.js';
import { searchQuota, searchYouTubeSongs } from '../sources/youtubeSearch.js';
import { AudiusError, searchAudiusSongs } from '../sources/audius.js';
import { JamendoError, jamendoEnabled, searchJamendoSongs } from '../sources/jamendo.js';
import { YouTubeError } from '../sources/youtube.js';

export type SearchHit = {
  source: MusicSourceId;
  id: string;
  /** Canonical page link that the add-by-link flow understands. */
  url: string;
  title: string;
  artist: string;
  durationMs: number;
  thumbnailUrl: string | null;
};

export type SearchProviders = {
  youtube: boolean;
  audius: boolean;
  jamendo: boolean;
};

type SourceFilter = 'all' | MusicSourceId;

const RATE_LIMIT = { maxRequests: 20, windowMs: 60_000 };
const rateBuckets = new Map<string, number[]>();

export function resetSearchRateLimitForTests(): void {
  rateBuckets.clear();
}

function providers(): SearchProviders {
  return {
    youtube: Boolean(config.YOUTUBE_API_KEY),
    audius: true,
    jamendo: jamendoEnabled(),
  };
}

function parseSource(value: unknown): SourceFilter | null {
  if (value === undefined || value === '') return 'all';
  if (typeof value !== 'string') return null;
  const normalized = value.toLowerCase();
  if (normalized === 'all' || normalized === 'youtube' || normalized === 'audius' || normalized === 'jamendo') {
    return normalized;
  }
  return null;
}

function rateLimit(req: Request): boolean {
  const key = req.ip ?? req.socket.remoteAddress ?? 'unknown';
  const now = Date.now();
  const recent = (rateBuckets.get(key) ?? []).filter((time) => now - time < RATE_LIMIT.windowMs);
  if (recent.length >= RATE_LIMIT.maxRequests) {
    rateBuckets.set(key, recent);
    return false;
  }
  recent.push(now);
  rateBuckets.set(key, recent);
  // Opportunistically drop stale IP buckets.
  if (rateBuckets.size > 1_000) {
    for (const [ip, times] of rateBuckets) {
      if (times.every((time) => now - time >= RATE_LIMIT.windowMs)) rateBuckets.delete(ip);
    }
  }
  return true;
}

export function createSearchRouter(): Router {
  const router = Router();

  router.get('/providers', (_req, res) => {
    res.json({ providers: providers(), quota: searchQuota() });
  });

  router.get('/', async (req, res) => {
    if (!rateLimit(req)) {
      res.setHeader('Retry-After', '60');
      res.status(429).json({ error: 'Too many searches. Wait a minute and try again.' });
      return;
    }

    const q = typeof req.query.q === 'string' ? req.query.q : '';
    if (!q.trim()) {
      res.status(400).json({ error: 'Missing search query' });
      return;
    }
    if (q.length > 200) {
      res.status(400).json({ error: 'Search query is too long' });
      return;
    }
    const source = parseSource(req.query.source);
    if (!source) {
      res.status(400).json({ error: 'Unknown search source' });
      return;
    }

    const send = (
      results: SearchHit[],
      resultSource: SourceFilter,
      fallback: boolean,
    ) => {
      res.json({
        results,
        fallback,
        source: resultSource,
        quota: searchQuota(),
        providers: providers(),
      });
    };

    if (source === 'youtube') {
      const youtube = await searchYouTubeSongs(q);
      send(
        youtube.map((hit) => ({
          source: 'youtube',
          id: hit.videoId,
          url: `https://www.youtube.com/watch?v=${hit.videoId}`,
          title: hit.title,
          artist: hit.artist,
          durationMs: hit.durationMs,
          thumbnailUrl: hit.thumbnailUrl,
        })),
        'youtube',
        false,
      );
      return;
    }

    if (source === 'audius') {
      const audius = await searchAudiusSongs(q);
      send(
        audius.map((hit) => ({
          source: 'audius',
          id: hit.id,
          url: hit.url,
          title: hit.title,
          artist: hit.artist,
          durationMs: hit.durationMs,
          thumbnailUrl: hit.thumbnailUrl,
        })),
        'audius',
        true,
      );
      return;
    }

    if (source === 'jamendo') {
      const jamendo = await searchJamendoSongs(q);
      send(
        jamendo.map((hit) => ({
          source: 'jamendo',
          id: hit.id,
          url: hit.url,
          title: hit.title,
          artist: hit.artist,
          durationMs: hit.durationMs,
          thumbnailUrl: hit.thumbnailUrl,
        })),
        'jamendo',
        true,
      );
      return;
    }

    // "all": prefer YouTube, then Audius, then Jamendo (when configured).
    let youtubeError: unknown = null;
    let audiusError: unknown = null;
    let jamendoError: unknown = null;
    let anyProviderSucceeded = false;

    try {
      const youtube = await searchYouTubeSongs(q);
      anyProviderSucceeded = true;
      if (youtube.length > 0) {
        send(
          youtube.map((hit) => ({
            source: 'youtube',
            id: hit.videoId,
            url: `https://www.youtube.com/watch?v=${hit.videoId}`,
            title: hit.title,
            artist: hit.artist,
            durationMs: hit.durationMs,
            thumbnailUrl: hit.thumbnailUrl,
          })),
          'youtube',
          false,
        );
        return;
      }
    } catch (error) {
      youtubeError = error;
    }

    try {
      const audius = await searchAudiusSongs(q);
      anyProviderSucceeded = true;
      if (audius.length > 0) {
        send(
          audius.map((hit) => ({
            source: 'audius',
            id: hit.id,
            url: hit.url,
            title: hit.title,
            artist: hit.artist,
            durationMs: hit.durationMs,
            thumbnailUrl: hit.thumbnailUrl,
          })),
          'audius',
          true,
        );
        return;
      }
    } catch (error) {
      audiusError = error;
    }

    if (jamendoEnabled()) {
      try {
        const jamendo = await searchJamendoSongs(q);
        anyProviderSucceeded = true;
        if (jamendo.length > 0) {
          send(
            jamendo.map((hit) => ({
              source: 'jamendo',
              id: hit.id,
              url: hit.url,
              title: hit.title,
              artist: hit.artist,
              durationMs: hit.durationMs,
              thumbnailUrl: hit.thumbnailUrl,
            })),
            'jamendo',
            true,
          );
          return;
        }
      } catch (error) {
        jamendoError = error;
      }
    }

    if (anyProviderSucceeded) {
      send([], 'all', false);
      return;
    }
    if (youtubeError) throw youtubeError;
    if (audiusError) throw audiusError;
    if (jamendoError) throw jamendoError;
    send([], 'all', false);
  });

  const errorHandler: ErrorRequestHandler = (error, _req, res, _next) => {
    if (error instanceof YouTubeError) {
      const status =
        error.code === 'not_configured' ? 503 : error.code === 'invalid_url' ? 400 : 502;
      res.status(status).json({ error: error.message });
      return;
    }
    if (error instanceof AudiusError) {
      res.status(error.code === 'invalid_url' ? 400 : 502).json({ error: error.message });
      return;
    }
    if (error instanceof JamendoError) {
      const status =
        error.code === 'not_configured' ? 503 : error.code === 'invalid_url' ? 400 : 502;
      res.status(status).json({ error: error.message });
      return;
    }
    res.status(502).json({ error: 'Could not search right now' });
  };
  router.use(errorHandler);

  return router;
}
