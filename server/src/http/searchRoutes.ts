import { Router } from 'express';
import { searchQuota, searchYouTubeSongs } from '../sources/youtubeSearch.js';
import { YouTubeError } from '../sources/youtube.js';

export function createSearchRouter(): Router {
  const router = Router();

  router.get('/', async (req, res) => {
    const q = typeof req.query.q === 'string' ? req.query.q : '';
    if (!q.trim()) {
      res.status(400).json({ error: 'Missing search query' });
      return;
    }

    try {
      const results = await searchYouTubeSongs(q);
      res.json({ results, quota: searchQuota() });
    } catch (error) {
      if (error instanceof YouTubeError) {
        const status =
          error.code === 'not_configured' ? 503 : error.code === 'invalid_url' ? 400 : 502;
        res.status(status).json({ error: error.message });
        return;
      }
      res.status(502).json({ error: 'Could not search YouTube right now' });
    }
  });

  return router;
}
