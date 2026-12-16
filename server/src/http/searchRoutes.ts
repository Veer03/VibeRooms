import { Router, type ErrorRequestHandler } from 'express';
import { searchQuota, searchYouTubeSongs } from '../sources/youtubeSearch.js';
import { AudiusError, searchAudiusSongs } from '../sources/audius.js';
import { YouTubeError } from '../sources/youtube.js';

export type SearchHit = {
  source: 'youtube' | 'audius';
  id: string;
  /** Canonical page link that the add-by-link flow understands. */
  url: string;
  title: string;
  artist: string;
  durationMs: number;
  thumbnailUrl: string | null;
};

export function createSearchRouter(): Router {
  const router = Router();

  router.get('/', async (req, res) => {
    const q = typeof req.query.q === 'string' ? req.query.q : '';
    if (!q.trim()) {
      res.status(400).json({ error: 'Missing search query' });
      return;
    }

    let youtubeError: unknown = null;
    try {
      const youtube = await searchYouTubeSongs(q);
      if (youtube.length > 0) {
        const results: SearchHit[] = youtube.map((hit) => ({
          source: 'youtube',
          id: hit.videoId,
          url: `https://www.youtube.com/watch?v=${hit.videoId}`,
          title: hit.title,
          artist: hit.artist,
          durationMs: hit.durationMs,
          thumbnailUrl: hit.thumbnailUrl,
        }));
        res.json({ results, fallback: false, quota: searchQuota() });
        return;
      }
    } catch (error) {
      youtubeError = error;
    }

    try {
      const audius = await searchAudiusSongs(q);
      const results: SearchHit[] = audius.map((hit) => ({
        source: 'audius',
        id: hit.id,
        url: hit.url,
        title: hit.title,
        artist: hit.artist,
        durationMs: hit.durationMs,
        thumbnailUrl: hit.thumbnailUrl,
      }));
      res.json({ results, fallback: true, quota: searchQuota() });
      return;
    } catch (audiusError) {
      if (!youtubeError) throw audiusError;
      throw youtubeError;
    }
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
    res.status(502).json({ error: 'Could not search right now' });
  };
  router.use(errorHandler);

  return router;
}
