import { describe, expect, it } from 'vitest';
import { CHAT_HISTORY_LIMIT, RoomEngine } from './RoomEngine.js';

function makeRoom(overrides: Partial<ConstructorParameters<typeof RoomEngine>[0]> = {}) {
  return new RoomEngine({
    id: 'room-1',
    name: 'Lo-fi Lounge',
    slug: 'lo-fi-lounge',
    genre: 'lofi',
    language: 'english',
    isPublic: true,
    maxMembers: 2,
    createdAt: 1_000,
    hostId: 'host-1',
    ...overrides,
  });
}

describe('RoomEngine', () => {
  it('joins members, assigns host role, and rejects when full', () => {
    const room = makeRoom();
    const host = room.join({ userId: 'host-1', nickname: '  Veer  ', now: 10 });
    expect(host.ok).toBe(true);
    if (!host.ok) return;
    expect(host.value.role).toBe('host');
    expect(host.value.nickname).toBe('Veer');

    expect(room.join({ userId: 'guest-2', nickname: 'Aman', now: 11 }).ok).toBe(true);
    const full = room.join({ userId: 'guest-3', nickname: 'Sam', now: 12 });
    expect(full.ok).toBe(false);
    if (!full.ok) expect(full.error).toMatch(/full/i);
  });

  it('rejects empty nicknames and missing ids', () => {
    const room = makeRoom();
    expect(room.join({ userId: '', nickname: 'A' }).ok).toBe(false);
    expect(room.join({ userId: 'u1', nickname: '   ' }).ok).toBe(false);
  });

  it('makes the first joiner the host when a room has no host yet', () => {
    const room = makeRoom({ hostId: null });
    const first = room.join({ userId: 'creator', nickname: 'Veer', now: 1 });
    const second = room.join({ userId: 'guest', nickname: 'Aman', now: 2 });
    expect(first.ok && first.value.role).toBe('host');
    expect(second.ok && second.value.role).toBe('member');
    expect(room.getConfig().hostId).toBe('creator');
    expect(room.toSnapshot().config.hostId).toBe('creator');
  });

  it('lets only members chat and trims messages', () => {
    const room = makeRoom();
    expect(room.addMessage({ userId: 'u1', body: 'hi' }).ok).toBe(false);

    room.join({ userId: 'u1', nickname: 'Aman', now: 1 });
    const sent = room.addMessage({ userId: 'u1', body: '  hello  ', now: 2 });
    expect(sent.ok).toBe(true);
    if (sent.ok) {
      expect(sent.value.body).toBe('hello');
      expect(sent.value.nickname).toBe('Aman');
      expect(sent.value.system).toBe(false);
    }
  });

  it('rejects empty and too-long messages', () => {
    const room = makeRoom();
    room.join({ userId: 'u1', nickname: 'Aman' });
    expect(room.addMessage({ userId: 'u1', body: '   ' }).ok).toBe(false);
    expect(room.addMessage({ userId: 'u1', body: 'x'.repeat(501) }).ok).toBe(false);
  });

  it('rate limits rapid messages', () => {
    const room = makeRoom();
    room.join({ userId: 'u1', nickname: 'Aman', now: 0 });
    for (let i = 0; i < 5; i++) {
      const res = room.addMessage({ userId: 'u1', body: `m${i}`, now: 100 + i });
      expect(res.ok).toBe(true);
    }
    const blocked = room.addMessage({ userId: 'u1', body: 'too many', now: 200 });
    expect(blocked.ok).toBe(false);
    if (!blocked.ok) expect(blocked.error).toMatch(/too fast/i);
  });

  it('caps chat history at the limit', () => {
    const room = makeRoom({ maxMembers: 50 });
    room.join({ userId: 'u1', nickname: 'Aman', now: 0 });
    for (let i = 0; i < CHAT_HISTORY_LIMIT + 20; i++) {
      room.addMessage({ userId: 'u1', body: `m${i}`, now: i * 1_000 });
    }
    const messages = room.getMessages();
    expect(messages).toHaveLength(CHAT_HISTORY_LIMIT);
    expect(messages.at(-1)?.body).toBe(`m${CHAT_HISTORY_LIMIT + 19}`);
  });

  it('adds system join/leave lines and updates members on leave', () => {
    const room = makeRoom();
    room.join({ userId: 'u1', nickname: 'Aman', now: 1 });
    room.leave('u1', 2);
    expect(room.getMembers()).toHaveLength(0);
    const system = room.getMessages().filter((m) => m.system).map((m) => m.body);
    expect(system).toContain('Aman joined the room');
    expect(system).toContain('Aman left the room');
  });

  it('enforces slow mode', () => {
    const room = makeRoom({ settings: { slowModeSeconds: 5 } });
    room.join({ userId: 'u1', nickname: 'Aman', now: 0 });
    expect(room.addMessage({ userId: 'u1', body: 'one', now: 1_000 }).ok).toBe(true);
    const blocked = room.addMessage({ userId: 'u1', body: 'two', now: 2_000 });
    expect(blocked.ok).toBe(false);
    if (!blocked.ok) expect(blocked.error).toMatch(/Slow mode/);
    expect(room.addMessage({ userId: 'u1', body: 'three', now: 7_000 }).ok).toBe(true);
  });

  it('snapshot exposes public room data and listener count', () => {
    const room = makeRoom();
    room.join({ userId: 'u1', nickname: 'Aman', now: 1 });
    const state = room.snapshot(5);
    expect(state.room.listenerCount).toBe(1);
    expect(state.room.name).toBe('Lo-fi Lounge');
    expect(state.playback.status).toBe('idle');
    expect(state.serverNow).toBe(5);
  });
});
