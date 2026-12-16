import type { VibeSocketServer } from '../sockets/index.js';
import type { RoomRegistry } from './RoomRegistry.js';

/**
 * Advances every room's queue when the current song ends, then broadcasts the
 * new playback state. Returns a stop function (used by tests and shutdown).
 */
export function startRoomTicker(
  io: VibeSocketServer,
  registry: RoomRegistry,
  intervalMs = 1_000,
): () => void {
  const timer = setInterval(() => {
    const now = Date.now();
    for (const room of registry.all()) {
      if (!room.tick(now)) continue;
      io.to(room.id).emit('queue:update', room.getQueue());
      io.to(room.id).emit('playback:update', room.getPlayback());
    }
  }, intervalMs);

  timer.unref?.();
  return () => clearInterval(timer);
}
