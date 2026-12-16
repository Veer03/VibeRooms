import { randomUUID } from 'node:crypto';
import { RoomEngine } from '../engine/RoomEngine.js';
import type { PublicRoom } from '@viberooms/shared';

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
    return engine.toPublicRoom();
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

export const roomRegistry = new RoomRegistry();
