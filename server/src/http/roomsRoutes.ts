import { Router } from 'express';
import { z } from 'zod';
import { RoomRegistry, roomRegistry } from '../rooms/RoomRegistry.js';
import { recommendSongs, songKey } from '../catalog/recommend.js';

const createRoomSchema = z.object({
  name: z.string().trim().min(1).max(60),
  kind: z.enum(['listen', 'watch', 'mix']).optional(),
  genre: z.string().trim().max(30).optional().nullable(),
  language: z.string().trim().max(30).optional().nullable(),
  isPublic: z.boolean().optional(),
  hostId: z.string().trim().max(80).optional().nullable(),
});

export function createRoomsRouter(registry: RoomRegistry = roomRegistry): Router {
  const router = Router();

  router.get('/', (_req, res) => {
    res.json({ rooms: registry.listPublic() });
  });

  router.post('/', (req, res) => {
    const parsed = createRoomSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid room details', issues: parsed.error.issues });
      return;
    }
    const room = registry.create(parsed.data);
    res.status(201).json({ room });
  });

  router.get('/random', (_req, res) => {
    const room = registry.randomPublic();
    if (!room) {
      res.status(404).json({ error: 'No public rooms yet' });
      return;
    }
    res.json({ room });
  });

  router.get('/:roomId', (req, res) => {
    const engine = registry.get(req.params.roomId);
    if (!engine) {
      res.status(404).json({ error: 'Room not found' });
      return;
    }
    res.json({ room: engine.toPublicRoom() });
  });

  router.get('/:roomId/suggestions', (req, res) => {
    const engine = registry.get(req.params.roomId);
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
