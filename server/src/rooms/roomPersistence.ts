import type { RoomRegistry } from './RoomRegistry.js';

/**
 * Periodically writes dirty rooms to the backing store. Returns a stop function
 * that performs one final best-effort flush.
 */
export function startRoomPersistence(registry: RoomRegistry, intervalMs = 15_000): () => void {
  let running = false;

  const tick = () => {
    if (running) return;
    running = true;
    void registry
      .flush()
      .catch((error: unknown) => console.error('[persistence] flush failed', error))
      .finally(() => {
        running = false;
      });
  };

  const timer = setInterval(tick, intervalMs);

  return () => {
    clearInterval(timer);
    void registry.flush().catch((error: unknown) => console.error('[persistence] final flush failed', error));
  };
}
