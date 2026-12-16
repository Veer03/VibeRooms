import type { RoomSnapshot } from '../engine/RoomEngine.js';
import { getSupabaseAdmin, isSupabaseConfigured } from './supabase.js';

export interface RoomStore {
  loadAll(): Promise<RoomSnapshot[]>;
  save(snapshot: RoomSnapshot): Promise<void>;
  remove(id: string): Promise<void>;
}

function isSnapshot(value: unknown): value is RoomSnapshot {
  if (!value || typeof value !== 'object') return false;
  const snapshot = value as Partial<RoomSnapshot>;
  return (
    snapshot.version === 1 &&
    typeof snapshot.config === 'object' &&
    snapshot.config !== null &&
    typeof snapshot.config.id === 'string' &&
    typeof snapshot.config.name === 'string' &&
    Array.isArray(snapshot.queue) &&
    Array.isArray(snapshot.messages)
  );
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
}

export class SupabaseRoomStore implements RoomStore {
  async loadAll(): Promise<RoomSnapshot[]> {
    const { data, error } = await getSupabaseAdmin()
      .from('room_snapshots')
      .select('state')
      .order('updated_at', { ascending: false })
      .limit(500);
    if (error) throw new Error(`Could not load rooms: ${error.message}`);
    return (data ?? [])
      .map((row) => (row as { state: unknown }).state)
      .filter(isSnapshot);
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
}

export function createRoomStore(): RoomStore {
  return isSupabaseConfigured() ? new SupabaseRoomStore() : new NoopRoomStore();
}
