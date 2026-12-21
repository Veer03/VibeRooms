import { describe, expect, it } from 'vitest';
import type { Playable, Song } from '@viberooms/shared';
import { RoomRegistry } from './RoomRegistry.js';
import { MemoryRoomStore } from '../db/roomStore.js';

const song = (id: string): Song => ({
  id,
  artist: 'Artist',
  title: `Song ${id}`,
  mbid: null,
  language: null,
  genres: [],
  blocked: false,
});

const source: Playable = {
  source: 'youtube',
  sourceId: 'dQw4w9WgXcQ',
  durationMs: 180_000,
  embeddable: true,
};

describe('room persistence', () => {
  it('saves and restores config, queue, votes, chat, and playback', async () => {
    const store = new MemoryRoomStore();
    const registry = new RoomRegistry(store);
    const room = registry.create({ name: 'Persist Me', genre: 'lofi', hostId: 'host' });
    const engine = registry.get(room.id)!;

    engine.join({ userId: 'host', nickname: 'Host', now: 1 });
    engine.addMessage({ userId: 'host', body: 'hello later', now: 2 });
    engine.addSongToQueue({
      song: song('first'),
      source,
      addedBy: 'host',
      addedByNickname: 'Host',
      now: 3,
    });
    const queued = engine.addSongToQueue({
      song: song('second'),
      source,
      addedBy: 'host',
      addedByNickname: 'Host',
      now: 4,
    });
    if (!queued.ok) throw new Error(queued.error);
    engine.vote({ queueItemId: queued.value.id, userId: 'host', value: 1 });

    await registry.flush();

    const restarted = new RoomRegistry(store);
    expect(await restarted.load()).toBe(1);

    const restored = restarted.get(room.id)!;
    expect(restored.toPublicRoom().name).toBe('Persist Me');
    expect(restored.toPublicRoom().genre).toBe('lofi');
    expect(restored.toPublicRoom().kind).toBe('mix');
    expect(restored.getMembers()).toHaveLength(0);
    expect(restored.getMessages().map((m) => m.body)).toContain('hello later');

    // The voted song wins playback on restore; the old current song stays queued.
    expect(restored.getPlayback().song?.id).toBe('second');
    expect(restored.getQueue().map((item) => item.song.id)).toContain('first');
    expect(restored.getQueue()[0]?.score).toBe(0);
  });

  it('restores bans and host settings', async () => {
    const store = new MemoryRoomStore();
    const registry = new RoomRegistry(store);
    const room = registry.create({ name: 'Moderated', hostId: 'host' });
    const engine = registry.get(room.id)!;

    engine.join({ userId: 'host', nickname: 'Host', now: 1 });
    engine.join({ userId: 'troll', nickname: 'Troll', now: 2 });
    engine.banMember('troll', 'host', 3);
    engine.updateSettings('host', { matureFilter: true, slowModeSeconds: 7 });

    await registry.flush();

    const restarted = new RoomRegistry(store);
    await restarted.load();
    const restored = restarted.get(room.id)!;
    expect(restored.isBanned('troll')).toBe(true);
    expect(restored.getSettings()).toMatchObject({ matureFilter: true, slowModeSeconds: 7 });
  });

  it('only flushes dirty rooms', async () => {
    const store = new MemoryRoomStore();
    const registry = new RoomRegistry(store);
    const room = registry.create({ name: 'Quiet Room' });
    await registry.flush();
    const engine = registry.get(room.id)!;
    expect(engine.isDirty()).toBe(false);

    engine.join({ userId: 'u1', nickname: 'Aman', now: 1 });
    expect(engine.isDirty()).toBe(true);
    expect(await registry.flush()).toBe(1);
    expect(engine.isDirty()).toBe(false);
  });

  it('keeps the host bound to its secret across a restart', async () => {
    const store = new MemoryRoomStore();
    const registry = new RoomRegistry(store);
    const room = registry.create({
      name: 'Bound Room',
      hostId: 'host-1',
      hostSecret: 'host-secret-123',
    });
    await registry.flush();

    const restarted = new RoomRegistry(store);
    expect(await restarted.load()).toBe(1);
    const restored = restarted.get(room.id)!;
    expect(restored.join({ userId: 'host-1', nickname: 'Fake', credentialHash: 'b'.repeat(64) }).ok).toBe(
      false,
    );
    const hostJoin = restored.join({
      userId: 'host-1',
      nickname: 'Host',
      credentialHash: restored.getConfig().hostCredentialHash!,
    });
    expect(hostJoin.ok).toBe(true);
    expect(restored.isHost('host-1')).toBe(true);
  });

  it('survives an empty store', async () => {
    const registry = new RoomRegistry(new MemoryRoomStore());
    expect(await registry.load()).toBe(0);
    expect(registry.count()).toBe(0);
  });
});
