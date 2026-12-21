import type { RoomSnapshot } from '../engine/RoomEngine.js';
import { getSupabaseAdmin, isSupabaseConfigured } from './supabase.js';
import { sanitizeSnapshot } from '../rooms/snapshotSchema.js';

export interface RoomStore {
  loadAll(): Promise<RoomSnapshot[]>;
  save(snapshot: RoomSnapshot): Promise<void>;
  remove(id: string): Promise<void>;
  /** Delete snapshots older than the cutoff. Returns how many rows were removed. */
  removeStale(olderThan: Date): Promise<number>;
}

/** Used in tests and when Supabase is not configured. */
export class MemoryRoomStore implements RoomStore {
  private readonly snapshots = new Map<string, RoomSnapshot>();

  async loadAll(): Promise<RoomSnapshot[]> {
    return [...this.snapshots.values()].map((snapshot) => structuredClone(snapshot));
  }

  async save(snapshot: RoomSnapshot): Promise<void> {
    this.snapshots.set(snapshot.config.id, structuredClone(snapshot));
  }

  async remove(id: string): Promise<void> {
    this.snapshots.delete(id);
  }

  async removeStale(olderThan: Date): Promise<number> {
    let removed = 0;
    for (const [id, snapshot] of this.snapshots) {
      if (snapshot.savedAt < olderThan.getTime()) {
        this.snapshots.delete(id);
        removed += 1;
      }
    }
    return removed;
  }
}

export class NoopRoomStore implements RoomStore {
  async loadAll(): Promise<RoomSnapshot[]> {
    return [];
  }
  async save(): Promise<void> {
    // nothing to do
  }
  async remove(): Promise<void> {
    // nothing to do
  }
  async removeStale(): Promise<number> {
    return 0;
  }
}

export class SupabaseRoomStore implements RoomStore {
  async loadAll(): Promise<RoomSnapshot[]> {
    const { data, error } = await getSupabaseAdmin()
      .from('room_snapshots')
      .select('state')
      .order('updated_at', { ascending: false })
      .limit(500);
    if (error) throw new Error(`Could not load rooms: ${error.message}`);
    const snapshots: RoomSnapshot[] = [];
    for (const row of data ?? []) {
      const sanitized = sanitizeSnapshot((row as { state: unknown }).state);
      if (sanitized) snapshots.push(sanitized);
    }
    return snapshots;
  }

  async save(snapshot: RoomSnapshot): Promise<void> {
    const { error } = await getSupabaseAdmin()
      .from('room_snapshots')
      .upsert({
        id: snapshot.config.id,
        state: snapshot,
        updated_at: new Date(snapshot.savedAt).toISOString(),
      });
    if (error) throw new Error(`Could not save room: ${error.message}`);
  }

  async remove(id: string): Promise<void> {
    const { error } = await getSupabaseAdmin().from('room_snapshots').delete().eq('id', id);
    if (error) throw new Error(`Could not delete room: ${error.message}`);
  }

  async removeStale(olderThan: Date): Promise<number> {
    const { data, error } = await getSupabaseAdmin()
      .from('room_snapshots')
      .delete()
      .lt('updated_at', olderThan.toISOString())
      .select('id');
    if (error) throw new Error(`Could not prune stale rooms: ${error.message}`);
    return data?.length ?? 0;
  }
}

export function createRoomStore(): RoomStore {
  return isSupabaseConfigured() ? new SupabaseRoomStore() : new NoopRoomStore();
}
