import { randomUUID } from 'node:crypto';
import { RoomEngine } from '../engine/RoomEngine.js';
import type { PublicRoom } from '@viberooms/shared';
import { createRoomStore, NoopRoomStore, type RoomStore } from '../db/roomStore.js';

export type CreateRoomInput = {
  name: string;
  genre?: string | null;
  language?: string | null;
  isPublic?: boolean;
  hostId?: string | null;
  maxMembers?: number;
};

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
  private persistenceWarned = false;

  constructor(private readonly store: RoomStore = new NoopRoomStore()) {}

  create(input: CreateRoomInput, now = Date.now()): PublicRoom {
    const id = randomUUID();
    const slug = `${slugify(input.name)}-${id.slice(0, 6)}`;
    const engine = new RoomEngine({
      id,
      name: input.name.trim().replace(/\s+/g, ' ').slice(0, 60),
      slug,
      genre: input.genre?.trim() || null,
      language: input.language?.trim() || null,
      isPublic: input.isPublic ?? true,
      maxMembers: input.maxMembers ?? 50,
      createdAt: now,
      hostId: input.hostId ?? null,
    });
    this.rooms.set(id, engine);
    void this.persist(engine);
    return engine.toPublicRoom();
  }

  /** Load persisted rooms on boot. Returns how many were restored. */
  async load(): Promise<number> {
    const snapshots = await this.store.loadAll();
    let restored = 0;
    for (const snapshot of snapshots) {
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
      if (!room.isDirty()) continue;
      await this.persist(room);
      saved += 1;
    }
    return saved;
  }

  private persist(engine: RoomEngine): Promise<void> {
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

  listPublic(): PublicRoom[] {
    return [...this.rooms.values()]
      .filter((room) => room.toPublicRoom().isPublic)
      .map((room) => room.toPublicRoom())
      .sort((a, b) => b.listenerCount - a.listenerCount);
  }

  randomPublic(): PublicRoom | null {
    const rooms = this.listPublic();
    if (rooms.length === 0) return null;
    return rooms[Math.floor(Math.random() * rooms.length)] ?? null;
  }

  count(): number {
    return this.rooms.size;
  }
}

export const roomRegistry = new RoomRegistry(createRoomStore());
