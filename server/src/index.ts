import http from 'node:http';
import { Server } from 'socket.io';
import { config } from './config.js';
import { createApp } from './app.js';
import { attachSocketHandlers, type VibeSocketServer } from './sockets/index.js';
import { isSupabaseConfigured } from './db/supabase.js';
import { startRoomTicker } from './rooms/roomTicker.js';
import { roomRegistry } from './rooms/RoomRegistry.js';

const app = createApp();
const httpServer = http.createServer(app);

const io: VibeSocketServer = new Server(httpServer, {
  cors: {
    origin: config.CLIENT_ORIGIN,
    credentials: true,
  },
});

attachSocketHandlers(io);
startRoomTicker(io, roomRegistry);

httpServer.listen(config.PORT, () => {
  console.log(`[server] listening on http://localhost:${config.PORT}`);
  console.log(`[server] supabase configured: ${isSupabaseConfigured() ? 'yes' : 'no (add keys to server/.env)'}`);
});
