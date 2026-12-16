import express from 'express';
import cors from 'cors';
import { config } from './config.js';
import { createRoomsRouter } from './http/roomsRoutes.js';
import { createSearchRouter } from './http/searchRoutes.js';
import { roomRegistry, type RoomRegistry } from './rooms/RoomRegistry.js';

export function createApp(registry: RoomRegistry = roomRegistry) {
  const app = express();

  app.use(cors({ origin: config.CLIENT_ORIGIN, credentials: true }));
  app.use(express.json({ limit: '64kb' }));

  app.get('/health', (_req, res) => {
    res.json({
      ok: true,
      service: 'viberooms-server',
      time: new Date().toISOString(),
    });
  });

  app.use('/api/rooms', createRoomsRouter(registry));
  app.use('/api/search', createSearchRouter());

  app.use((_req, res) => {
    res.status(404).json({ error: 'Not found' });
  });

  // Central error handler keeps malformed JSON and unexpected errors as JSON.
  app.use((err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    console.error('[server] request error', err);
    res.status(500).json({ error: 'Internal server error' });
  });

  return app;
}
