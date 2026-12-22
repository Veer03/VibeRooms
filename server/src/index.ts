import http from 'node:http';
import { Server } from 'socket.io';
import { config, isOriginAllowed, parseClientOrigins } from './config.js';
import { createApp } from './app.js';
import { attachSocketHandlers, type VibeSocketServer } from './sockets/index.js';
import { isSupabaseConfigured } from './db/supabase.js';
import { startRoomCleanup, startRoomTicker } from './rooms/roomTicker.js';
import { startRoomPersistence } from './rooms/roomPersistence.js';
import { roomRegistry } from './rooms/RoomRegistry.js';
import { pruneSearchCache } from './sources/searchStore.js';

const app = createApp();
const httpServer = http.createServer(app);

const allowedOrigins = parseClientOrigins(config.CLIENT_ORIGIN);
const io: VibeSocketServer = new Server(httpServer, {
  cors: {
    origin(origin, callback) {
      callback(null, isOriginAllowed(origin, allowedOrigins));
    },
    credentials: true,
  },
  maxHttpBufferSize: 64 * 1024,
  // Socket.IO pings every 25s by default, which also keeps a free-tier host
  // from treating an open room as idle. Give pongs extra slack on slow links.
  pingInterval: 25_000,
  pingTimeout: 60_000,
});

function bootstrap() {
  attachSocketHandlers(io);
  startRoomTicker(io, roomRegistry);
  startRoomCleanup(roomRegistry);
  const stopPersistence = startRoomPersistence(roomRegistry);

  httpServer.listen(config.PORT, () => {
    console.log(`[server] listening on http://localhost:${config.PORT}`);
    console.log(`[server] supabase configured: ${isSupabaseConfigured() ? 'yes' : 'no (add keys to server/.env)'}`);
  });

  // Restore rooms in the background so a slow/absent database never blocks startup.
  if (isSupabaseConfigured()) {
    void roomRegistry
      .load()
      .then((restored) => console.log(`[server] restored ${restored} room(s) from Supabase`))
      .catch((error: unknown) => console.error('[server] could not load rooms from Supabase', error));
    // Best-effort cleanup of stale cache rows; failures are logged once and ignored.
    const pruneCache = () =>
      pruneSearchCache()
        .then((removed) => {
          if (removed > 0) console.log(`[server] pruned ${removed} stale search cache row(s)`);
        })
        .catch(() => undefined);
    void pruneCache();
    const cacheCleanupTimer = setInterval(() => void pruneCache(), 24 * 60 * 60 * 1000);
    cacheCleanupTimer.unref?.();
  }

  let shuttingDown = false;
  const shutdown = () => {
    if (shuttingDown) return;
    shuttingDown = true;
    stopPersistence();
    httpServer.close(() => process.exit(0));
    // Do not let a stuck socket keep the process alive forever.
    setTimeout(() => process.exit(0), 5_000).unref();
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

bootstrap();
