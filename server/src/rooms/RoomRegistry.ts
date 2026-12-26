import { randomUUID } from 'node:crypto';
import { DEFAULT_ROOM_KIND, RoomEngine } from '../engine/RoomEngine.js';
import type { PublicRoom, RoomKind } from '@viberooms/shared';
import { config } from '../config.js';
import { createRoomStore, NoopRoomStore, type RoomStore } from '../db/roomStore.js';
import { hashGuestSecret } from '../auth/guestCredential.js';

export type CreateRoomInput = {
  name: string;
  kind?: RoomKind;
  genre?: string | null;
  language?: string | null;
  isPublic?: boolean;
  hostId?: string | null;
  /** Private guest secret that binds the host id to its owner. */
  hostSecret?: string | null;
  maxMembers?: number;
};

export class RoomLimitError extends Error {
  constructor() {
    super('Room limit reached. Try again later.');
    this.name = 'RoomLimitError';
  }
}

function slugify(name: string): string {
  const base = name
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
  return base || 'room';
}

/**
 * In-memory room registry for Phase 1. Restarting the server clears rooms.
 * Phase 1.5 swaps the storage behind this class for Supabase without changing
 * engine or socket code.
 */
export class RoomRegistry {
  private readonly rooms = new Map<string, RoomEngine>();
  /** Serializes writes per room so an older snapshot can never overwrite a newer one. */
  private readonly writes = new Map<string, Promise<void>>();
  /** Rooms currently being deleted; blocks new persists from resurrecting them. */
  private readonly deleting = new Set<string>();
  /** Prevent concurrent cleanup/delete calls from racing for the same room. */
  private readonly removing = new Set<string>();
  private persistenceWarned = false;

  constructor(private readonly store: RoomStore = new NoopRoomStore()) {}

  create(input: CreateRoomInput, now = Date.now()): PublicRoom {
    if (this.rooms.size >= config.MAX_ROOMS) throw new RoomLimitError();
    const id = randomUUID();
    const slug = `${slugify(input.name)}-${id.slice(0, 6)}`;
    const hostId = input.hostId?.trim() || null;
    const engine = new RoomEngine({
      id,
      name: input.name.trim().replace(/\s+/g, ' ').slice(0, 60),
      slug,
      kind: input.kind ?? DEFAULT_ROOM_KIND,
      genre: input.genre?.trim() || null,
      language: input.language?.trim() || null,
      isPublic: input.isPublic ?? true,
      maxMembers: input.maxMembers ?? 50,
      createdAt: now,
      hostId,
      hostCredentialHash:
        hostId && input.hostSecret ? hashGuestSecret(input.hostSecret) : null,
    });
    this.rooms.set(id, engine);
    void this.persist(engine);
    return engine.toPublicRoom();
  }

  /** Load persisted rooms on boot. Returns how many were restored. */
  async load(): Promise<number> {
    // Remove snapshots nobody has touched in a long time so abandoned rooms
    // cannot accumulate in Supabase forever.
    try {
      const cutoff = new Date(Date.now() - config.ROOM_SNAPSHOT_MAX_AGE_DAYS * 24 * 60 * 60 * 1000);
      await this.store.removeStale(cutoff);
    } catch (error) {
      console.error('[persistence] could not prune stale snapshots', error);
    }
    const snapshots = await this.store.loadAll();
    let restored = 0;
    for (const snapshot of snapshots) {
      if (this.rooms.size >= config.MAX_ROOMS) break;
      if (this.rooms.has(snapshot.config.id)) continue;
      this.rooms.set(snapshot.config.id, RoomEngine.fromSnapshot(snapshot));
      restored += 1;
    }
    return restored;
  }

  /** Save every room that changed since the last flush. */
  async flush(): Promise<number> {
    let saved = 0;
    for (const room of this.rooms.values()) {
      if (this.deleting.has(room.id) || !room.isDirty()) continue;
      await this.persist(room);
      saved += 1;
    }
    return saved;
  }

  private persist(engine: RoomEngine): Promise<void> {
    if (this.deleting.has(engine.id)) return Promise.resolve();
    const snapshot = engine.toSnapshot();
    const revision = engine.getRevision();
    const previous = this.writes.get(engine.id) ?? Promise.resolve();

    const next = previous
      .then(async () => {
        try {
          await this.store.save(snapshot);
          engine.markSaved(revision);
        } catch (error) {
          if (!this.persistenceWarned) {
            this.persistenceWarned = true;
            console.error(
              '[persistence] could not save rooms. Did you run supabase/migrations/0002_room_snapshots.sql and 0003_room_snapshots_grants.sql?',
              error,
            );
          }
        }
      })
      .finally(() => {
        if (this.writes.get(engine.id) === next) this.writes.delete(engine.id);
      });

    this.writes.set(engine.id, next);
    return next;
  }

  get(roomId: string): RoomEngine | undefined {
    return this.rooms.get(roomId);
  }

  all(): RoomEngine[] {
    return [...this.rooms.values()];
  }

  /**
   * Public rooms for lobby discovery. Rooms with active listeners are always
   * listed; empty rooms stay visible for a short fresh-room grace period so a
   * creator returning to the lobby can still find the room they just made.
   */
  listPublic(now = Date.now()): PublicRoom[] {
    const freshGraceMs = config.ROOM_LOBBY_EMPTY_GRACE_MINUTES * 60_000;
    return [...this.rooms.values()]
      .filter((room) => {
        const publicRoom = room.toPublicRoom();
        if (!publicRoom.isPublic) return false;
        if (publicRoom.listenerCount > 0) return true;
        const emptySince = room.getEmptySince();
        if (emptySince === null) return true;
        return now - emptySince < freshGraceMs;
      })
      .map((room) => room.toPublicRoom())
      .sort((a, b) => b.listenerCount - a.listenerCount);
  }

  randomPublic(now = Date.now()): PublicRoom | null {
    const rooms = this.listPublic(now);
    if (rooms.length === 0) return null;
    return rooms[Math.floor(Math.random() * rooms.length)] ?? null;
  }

  /**
   * Delete a room on the host's request, even while people are still inside.
   * Waits for any in-flight save, then removes the snapshot so a periodic
   * flush cannot bring the room back.
   */
  async delete(roomId: string): Promise<boolean> {
    const existing = this.rooms.get(roomId);
    if (!existing || this.deleting.has(roomId)) return false;
    this.deleting.add(roomId);
    try {
      // Wait for any in-flight save so it cannot resurrect the snapshot.
      await (this.writes.get(roomId) ?? Promise.resolve());
      if (this.rooms.has(roomId)) {
        await this.store.remove(roomId);
        this.rooms.delete(roomId);
        this.writes.delete(roomId);
      }
      return true;
    } finally {
      this.deleting.delete(roomId);
    }
  }

  /** Remove a room from memory and its persisted snapshot. */
  async remove(roomId: string): Promise<boolean> {
    const existing = this.rooms.get(roomId);
    if (!existing || this.removing.has(roomId) || this.deleting.has(roomId)) return false;
    this.removing.add(roomId);
    try {
      // Wait for any in-flight save so it cannot resurrect the snapshot.
      await (this.writes.get(roomId) ?? Promise.resolve());
      const current = this.rooms.get(roomId);
      if (!current || !current.isEmpty()) return false;
      await this.store.remove(roomId);
      this.rooms.delete(roomId);
      this.writes.delete(roomId);
      return true;
    } finally {
      this.removing.delete(roomId);
    }
  }

  /**
   * Delete rooms that have been empty for longer than the configured TTL.
   * Returns the ids that were removed.
   */
  async pruneEmpty(
    now = Date.now(),
    ttlMs = config.ROOM_EMPTY_TTL_MINUTES * 60_000,
  ): Promise<string[]> {
    const removed: string[] = [];
    for (const room of [...this.rooms.values()]) {
      if (!room.isEmpty()) continue;
      const emptySince = room.getEmptySince();
      if (emptySince === null || now - emptySince < ttlMs) continue;
      try {
        if (await this.remove(room.id)) removed.push(room.id);
      } catch (error) {
        console.error(`[cleanup] could not remove expired room ${room.id}`, error);
      }
    }
    return removed;
  }

  count(): number {
    return this.rooms.size;
  }
}

export const roomRegistry = new RoomRegistry(createRoomStore());
