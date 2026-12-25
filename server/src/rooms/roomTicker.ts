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
      const handoff = room.resolveHostHandoff(now);
      if (handoff) {
        io.to(room.id).emit('room:members', room.getMembers());
        io.to(room.id).emit('mod:changed', { roomId: room.id });
        io.to(room.id).emit('media:state', { roomId: room.id, media: room.getMediaStates() });
        io.to(room.id).emit('file:state', { roomId: room.id, file: room.getLocalFile() });
        if (handoff.action === 'promoted') {
          io.to(room.id).emit('notice', {
            roomId: room.id,
            text: `${handoff.member.nickname} is now the host`,
          });
        }
      }
      if (!room.tick(now)) continue;
      io.to(room.id).emit('queue:update', room.getQueue());
      io.to(room.id).emit('playback:update', room.getPlayback());
    }
  }, intervalMs);

  timer.unref?.();
  return () => clearInterval(timer);
}

/**
 * Periodically removes empty rooms once they pass the empty-room TTL
 * (both from memory and from the persisted store). Returns a stop function.
 */
export function startRoomCleanup(
  registry: RoomRegistry,
  intervalMs = 60_000,
  ttlMs?: number,
): () => void {
  let running = false;
  const tick = () => {
    if (running) return;
    running = true;
    void registry
      .pruneEmpty(Date.now(), ttlMs)
      .then((removed) => {
        if (removed.length > 0) {
          console.log(`[cleanup] removed ${removed.length} expired empty room(s)`);
        }
      })
      .catch((error: unknown) => console.error('[cleanup] empty-room cleanup failed', error))
      .finally(() => {
        running = false;
      });
  };

  const timer = setInterval(tick, intervalMs);
  timer.unref?.();
  return () => clearInterval(timer);
}
