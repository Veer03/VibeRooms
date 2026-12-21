import { Router } from 'express';
import { z } from 'zod';
import { RoomLimitError, RoomRegistry, roomRegistry } from '../rooms/RoomRegistry.js';
import { recommendSongs, songKey } from '../catalog/recommend.js';
import { createRateLimiter } from './rateLimit.js';

const createRoomSchema = z
  .object({
    name: z.string().trim().min(1).max(60),
    kind: z.enum(['listen', 'watch', 'mix']).optional(),
    genre: z.string().trim().max(30).optional().nullable(),
    language: z.string().trim().max(30).optional().nullable(),
    isPublic: z.boolean().optional(),
    hostId: z.string().trim().min(1).max(80).optional().nullable(),
    /** Private guest secret that binds the host id to its owner. */
    hostSecret: z.string().trim().min(8).max(200).optional().nullable(),
  })
  .refine((data) => !data.hostId || Boolean(data.hostSecret), {
    message: 'hostSecret is required when hostId is provided',
    path: ['hostSecret'],
  });

export function createRoomsRouter(registry: RoomRegistry = roomRegistry): Router {
  const router = Router();
  const createLimiter = createRateLimiter({
    max: 20,
    windowMs: 10 * 60_000,
    message: 'Too many rooms created. Wait a few minutes and try again.',
  });
  const readLimiter = createRateLimiter({
    max: 300,
    windowMs: 60_000,
    message: 'Too many room requests. Please slow down.',
  });
  const suggestionLimiter = createRateLimiter({
    max: 120,
    windowMs: 60_000,
    message: 'Too many suggestion requests. Please slow down.',
  });

  router.get('/', readLimiter, (_req, res) => {
    res.json({ rooms: registry.listPublic() });
  });

  router.post('/', createLimiter, (req, res) => {
    const parsed = createRoomSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid room details', issues: parsed.error.issues });
      return;
    }
    try {
      const room = registry.create(parsed.data);
      res.status(201).json({ room });
    } catch (error) {
      if (error instanceof RoomLimitError) {
        res.status(429).json({ error: error.message });
        return;
      }
      throw error;
    }
  });

  router.get('/random', readLimiter, (_req, res) => {
    const room = registry.randomPublic();
    if (!room) {
      res.status(404).json({ error: 'No public rooms yet' });
      return;
    }
    res.json({ room });
  });

  router.get('/:roomId', readLimiter, (req, res) => {
    const roomId = Array.isArray(req.params.roomId) ? (req.params.roomId[0] ?? '') : req.params.roomId;
    const engine = registry.get(roomId);
    if (!engine) {
      res.status(404).json({ error: 'Room not found' });
      return;
    }
    res.json({ room: engine.toPublicRoom() });
  });

  router.get('/:roomId/suggestions', suggestionLimiter, (req, res) => {
    const roomId = Array.isArray(req.params.roomId) ? (req.params.roomId[0] ?? '') : req.params.roomId;
    const engine = registry.get(roomId);
    if (!engine) {
      res.status(404).json({ error: 'Room not found' });
      return;
    }

    const publicRoom = engine.toPublicRoom();
    const playbackSong = engine.getPlayback().song;
    const active = [...(playbackSong ? [playbackSong] : []), ...engine.getQueue().map((i) => i.song)];

    // Guests can send artists from their local favorites/history as a taste signal.
    const artistsParam = typeof req.query.artists === 'string' ? req.query.artists : '';
    const clientArtists = artistsParam
      .split(',')
      .map((artist) => artist.trim())
      .filter((artist) => artist.length > 0 && artist.length <= 80)
      .slice(0, 20);

    const suggestions = recommendSongs({
      genre: publicRoom.genre,
      language: publicRoom.language,
      excludeKeys: active.map((song) => songKey(song.artist, song.title)),
      recentArtists: [...active.map((song) => song.artist), ...clientArtists],
      limit: 6,
    });
    res.json({ suggestions });
  });

  return router;
}
