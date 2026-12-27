import type { Server } from 'socket.io';
import type { ClientToServerEvents, ServerToClientEvents } from '@viberooms/shared';
import { roomRegistry, type RoomRegistry } from '../rooms/RoomRegistry.js';
import { attachRoomHandlers, type RoomHandlerDeps } from './roomHandlers.js';

export type VibeSocketServer = Server<ClientToServerEvents, ServerToClientEvents>;

export function attachSocketHandlers(
  io: VibeSocketServer,
  registry: RoomRegistry = roomRegistry,
  deps?: RoomHandlerDeps,
) {
  io.on('connection', (socket) => {
    socket.emit('notice', { text: 'connected' });

    socket.on('time:ping', (payload, ack) => {
      const serverNow = Date.now();
      const rawT0 = (payload as { t0?: unknown } | null | undefined)?.t0;
      const t0 = typeof rawT0 === 'number' && Number.isFinite(rawT0) ? rawT0 : 0;
      if (typeof ack === 'function') {
        ack({ t0, serverNow });
      } else {
        socket.emit('time:pong', { t0, serverNow });
      }
    });
  });

  attachRoomHandlers(io, registry, deps);
}
