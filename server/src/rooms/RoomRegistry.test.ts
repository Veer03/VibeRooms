import { describe, expect, it } from 'vitest';
import { RoomRegistry } from './RoomRegistry.js';
import { MemoryRoomStore } from '../db/roomStore.js';
import type { RoomSnapshot } from '../engine/RoomEngine.js';

class SlowMemoryStore extends MemoryRoomStore {
  private release: (() => void) | null = null;
  private readonly gate = new Promise<void>((resolve) => {
    this.release = resolve;
  });

  releaseSaves() {
    this.release?.();
  }

  override async save(snapshot: RoomSnapshot): Promise<void> {
    await this.gate;
    await super.save(snapshot);
  }
}

class FailingRemoveStore extends MemoryRoomStore {
  override async remove(): Promise<void> {
    throw new Error('database unavailable');
  }
}

const MINUTE = 60_000;

describe('RoomRegistry', () => {
  it('creates rooms with slugs and lists public rooms', () => {
    const registry = new RoomRegistry();
    const room = registry.create({ name: '  Punjabi  Night  ', genre: 'Punjabi' });
    expect(room.name).toBe('Punjabi Night');
    expect(room.slug).toMatch(/^punjabi-night-[a-f0-9]{6}$/);
    expect(room.isPublic).toBe(true);
    expect(room.kind).toBe('mix');
    // Fresh empty rooms stay discoverable for a short grace period.
    expect(registry.listPublic()).toHaveLength(1);
    expect(registry.count()).toBe(1);
  });

  it('keeps the chosen room kind for listen, watch, and mix rooms', () => {
    const registry = new RoomRegistry();
    expect(registry.create({ name: 'Radio', kind: 'listen' }).kind).toBe('listen');
    expect(registry.create({ name: 'Movie Night', kind: 'watch' }).kind).toBe('watch');
    expect(registry.create({ name: 'Anything' }).kind).toBe('mix');
    expect(registry.listPublic().map((room) => room.kind).sort()).toEqual([
      'listen',
      'mix',
      'watch',
    ]);
  });

  it('restores the room kind from a saved snapshot', async () => {
    const store = new MemoryRoomStore();
    const registry = new RoomRegistry(store);
    const room = registry.create({ name: 'Saved Watch Party', kind: 'watch' });
    await registry.flush();

    const restarted = new RoomRegistry(store);
    expect(await restarted.load()).toBe(1);
    expect(restarted.get(room.id)?.toPublicRoom().kind).toBe('watch');
  });

  it('hides private rooms from the public list and random picker', () => {
    const registry = new RoomRegistry();
    registry.create({ name: 'Private', isPublic: false });
    expect(registry.listPublic()).toHaveLength(0);
    expect(registry.randomPublic()).toBeNull();
  });

  it('hides empty public rooms after the fresh-room grace period', () => {
    const registry = new RoomRegistry();
    const created = registry.create({ name: 'Empty Room' }, 0);
    expect(registry.listPublic(0).map((room) => room.id)).toEqual([created.id]);
    // Still empty after the lobby grace window -> hidden from discovery.
    expect(registry.listPublic(10 * MINUTE)).toHaveLength(0);
    expect(registry.randomPublic(10 * MINUTE)).toBeNull();
    // It still exists and can be joined by direct link.
    expect(registry.get(created.id)).toBeDefined();
  });

  it('does not revive stale empty rooms when a persisted snapshot is loaded', async () => {
    const store = new MemoryRoomStore();
    const now = Date.now();
    const emptyAt = now - 5 * 60 * MINUTE; // left five hours before the server woke
    const source = new RoomRegistry();
    const oldRoom = source.create({ name: 'Yo' }, emptyAt - MINUTE);
    const legacyRoom = source.create({ name: 'Legacy Yo' }, emptyAt - MINUTE);
    const oldEngine = source.get(oldRoom.id)!;
    const legacyEngine = source.get(legacyRoom.id)!;
    for (const engine of [oldEngine, legacyEngine]) {
      engine.join({ userId: 'host', nickname: 'Host', now: emptyAt - MINUTE });
      engine.leave('host', emptyAt);
    }
    const oldSnapshot = oldEngine.toSnapshot(emptyAt + 2_000);
    const legacySnapshot = legacyEngine.toSnapshot(emptyAt + 2_000);
    delete legacySnapshot.emptySince;
    await store.save(oldSnapshot);
    await store.save(legacySnapshot);

    const restarted = new RoomRegistry(store);
    expect(await restarted.load()).toBe(2);
    // Five hours later (a night-time restart): neither room looks live.
    expect(restarted.listPublic(now)).toHaveLength(0);
    expect(restarted.randomPublic(now)).toBeNull();
    // Direct links still resolve, and cleanup prunes both expired snapshots.
    expect(restarted.get(oldRoom.id)).toBeDefined();
    expect(await restarted.pruneEmpty(now, 120 * MINUTE)).toEqual(
      expect.arrayContaining([oldRoom.id, legacyRoom.id]),
    );
    expect(restarted.count()).toBe(0);
    expect(await store.loadAll()).toHaveLength(0);
  });

  it('keeps a recently emptied room visible in the lobby after a restart until grace expires', async () => {
    const store = new MemoryRoomStore();
    const now = Date.now();
    const leftAt = now - 2 * MINUTE;
    const source = new RoomRegistry();
    const created = source.create({ name: 'Just Left' }, leftAt - 10 * MINUTE);
    const engine = source.get(created.id)!;
    engine.join({ userId: 'u1', nickname: 'Aman', now: leftAt - 5 * MINUTE });
    engine.leave('u1', leftAt);
    await store.save(engine.toSnapshot(leftAt + 1_000));

    const restarted = new RoomRegistry(store);
    expect(await restarted.load()).toBe(1);
    // Two minutes after leaving, the room is still inside the grace window.
    expect(restarted.listPublic(now).map((room) => room.id)).toEqual([created.id]);
    expect(restarted.listPublic(leftAt + 5 * MINUTE)).toHaveLength(0);
  });

  it('lists empty rooms again once someone joins and hides them after they leave', () => {
    const registry = new RoomRegistry();
    const room = registry.create({ name: 'Visited Room' }, 0);
    const engine = registry.get(room.id)!;
    engine.join({ userId: 'u1', nickname: 'Aman', now: 10 * MINUTE });
    expect(registry.listPublic(10 * MINUTE)).toHaveLength(1);
    expect(registry.listPublic(60 * MINUTE)).toHaveLength(1);

    engine.leave('u1', 60 * MINUTE);
    expect(registry.listPublic(60 * MINUTE)).toHaveLength(1);
    expect(registry.listPublic(70 * MINUTE)).toHaveLength(0);
  });

  it('deletes rooms that have been empty longer than the TTL', async () => {
    const store = new MemoryRoomStore();
    const registry = new RoomRegistry(store);
    const room = registry.create({ name: 'Expired Room' }, 0);
    await registry.flush();
    expect(await store.loadAll()).toHaveLength(1);

    expect(await registry.pruneEmpty(119 * MINUTE, 120 * MINUTE)).toEqual([]);
    expect(registry.count()).toBe(1);

    expect(await registry.pruneEmpty(120 * MINUTE, 120 * MINUTE)).toEqual([room.id]);
    expect(registry.count()).toBe(0);
    expect(await store.loadAll()).toHaveLength(0);
  });

  it('does not delete rooms that still have listeners', async () => {
    const registry = new RoomRegistry();
    const room = registry.create({ name: 'Busy Room' }, 0);
    registry.get(room.id)!.join({ userId: 'u1', nickname: 'Aman', now: 1 });
    expect(await registry.pruneEmpty(1_000 * MINUTE, 120 * MINUTE)).toEqual([]);
    expect(registry.count()).toBe(1);
  });

  it('deletes occupied rooms on request and removes their snapshot', async () => {
    const store = new MemoryRoomStore();
    const registry = new RoomRegistry(store);
    const room = registry.create({ name: 'Busy Room' });
    registry.get(room.id)!.join({ userId: 'u1', nickname: 'Aman' });
    await registry.flush();
    expect(await store.loadAll()).toHaveLength(1);

    expect(await registry.delete(room.id)).toBe(true);
    expect(registry.get(room.id)).toBeUndefined();
    expect(registry.count()).toBe(0);
    expect(await store.loadAll()).toHaveLength(0);
    expect(await registry.delete(room.id)).toBe(false);
  });

  it('keeps a room available and reports failure when snapshot deletion fails', async () => {
    const registry = new RoomRegistry(new FailingRemoveStore());
    const room = registry.create({ name: 'Keep on failure' });
    await registry.flush();

    await expect(registry.delete(room.id)).rejects.toThrow('database unavailable');
    expect(registry.get(room.id)).toBeDefined();
    expect(registry.count()).toBe(1);
  });

  it('does not let an in-flight save or flush resurrect a deleted room', async () => {
    const store = new SlowMemoryStore();
    const registry = new RoomRegistry(store);
    const room = registry.create({ name: 'Racing Room' });
    registry.get(room.id)!.join({ userId: 'u1', nickname: 'Aman' });

    const flushing = registry.flush();
    const deletion = registry.delete(room.id);
    store.releaseSaves();
    const [flushed] = await Promise.all([flushing, deletion]);
    expect(flushed).toBe(1);
    expect(registry.get(room.id)).toBeUndefined();

    await registry.flush();
    expect(registry.get(room.id)).toBeUndefined();
    expect(await store.loadAll()).toHaveLength(0);
  });

  it('returns a room from randomPublic when one exists', () => {
    const registry = new RoomRegistry();
    const created = registry.create({ name: 'English Pop' });
    expect(registry.randomPublic()?.id).toBe(created.id);
  });

  it('returns undefined for unknown room ids', () => {
    const registry = new RoomRegistry();
    expect(registry.get('missing')).toBeUndefined();
  });
});
