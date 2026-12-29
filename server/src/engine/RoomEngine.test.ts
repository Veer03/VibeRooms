import { describe, expect, it } from 'vitest';
import { hashGuestSecret } from '../auth/guestCredential.js';
import { CHAT_HISTORY_LIMIT, HOST_HANDOFF_GRACE_MS, RoomEngine } from './RoomEngine.js';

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

  it('defaults rooms without a kind to mix and reports configured kinds', () => {
    expect(makeRoom().toPublicRoom().kind).toBe('mix');
    expect(makeRoom({ kind: 'watch' }).toPublicRoom().kind).toBe('watch');
    expect(makeRoom({ kind: 'listen' }).toPublicRoom().kind).toBe('listen');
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

  it('cancels host handoff when the host returns during the grace period', () => {
    const room = makeRoom({ maxMembers: 10 });
    room.join({ userId: 'host-1', nickname: 'Host', now: 1 });
    room.join({ userId: 'u2', nickname: 'Aman', now: 2 });
    room.leave('host-1', 100);
    expect(room.getHostGraceUntil()).toBe(100 + HOST_HANDOFF_GRACE_MS);
    expect(room.resolveHostHandoff(100 + HOST_HANDOFF_GRACE_MS - 1)).toBeNull();

    room.join({ userId: 'host-1', nickname: 'Host', now: 150 });
    expect(room.getHostGraceUntil()).toBeNull();
    expect(room.resolveHostHandoff(100 + HOST_HANDOFF_GRACE_MS * 2)).toBeNull();
    expect(room.isHost('host-1')).toBe(true);
    expect(room.getConfig().hostId).toBe('host-1');
  });

  it('promotes the oldest remaining mod after the host grace period', () => {
    const room = makeRoom({ maxMembers: 10 });
    room.join({ userId: 'host-1', nickname: 'Host', now: 1 });
    room.join({ userId: 'mod-a', nickname: 'Mod A', now: 2 });
    room.join({ userId: 'member-a', nickname: 'Member A', now: 3 });
    room.join({ userId: 'mod-b', nickname: 'Mod B', now: 4 });
    room.setMemberRole('mod-a', 'host-1', 'mod');
    room.setMemberRole('mod-b', 'host-1', 'mod');

    room.leave('host-1', 100);
    expect(room.resolveHostHandoff(100 + HOST_HANDOFF_GRACE_MS - 1)).toBeNull();
    const handoff = room.resolveHostHandoff(100 + HOST_HANDOFF_GRACE_MS);
    expect(handoff).toMatchObject({ action: 'promoted', member: { userId: 'mod-a', role: 'host' } });
    expect(room.isHost('mod-a')).toBe(true);
    expect(room.getConfig().hostId).toBe('mod-a');
    expect(room.isMod('mod-b')).toBe(true);
  });

  it('falls back to the oldest member when there is no mod', () => {
    const room = makeRoom({ maxMembers: 10 });
    room.join({ userId: 'host-1', nickname: 'Host', now: 1 });
    room.join({ userId: 'member-a', nickname: 'Member A', now: 2 });
    room.join({ userId: 'member-b', nickname: 'Member B', now: 3 });

    room.leave('host-1', 100);
    const handoff = room.resolveHostHandoff(100 + HOST_HANDOFF_GRACE_MS);
    expect(handoff).toMatchObject({ action: 'promoted', member: { userId: 'member-a', role: 'host' } });
    expect(room.isHost('member-a')).toBe(true);
  });

  it('clears the host in an empty room so the next joiner becomes host', () => {
    const room = makeRoom({ hostId: 'host-1', maxMembers: 10 });
    room.join({ userId: 'host-1', nickname: 'Host', now: 1 });
    room.leave('host-1', 100);
    expect(room.isEmpty()).toBe(true);
    expect(room.resolveHostHandoff(100 + HOST_HANDOFF_GRACE_MS)).toEqual({ action: 'cleared' });
    expect(room.getConfig().hostId).toBeNull();

    const next = room.join({ userId: 'newcomer', nickname: 'New', now: 500 });
    expect(next.ok && next.value.role).toBe('host');
    expect(room.getConfig().hostId).toBe('newcomer');
  });

  it('defaults media safely: voice off everywhere, camera off, screen share host-only in private rooms', () => {
    const publicRoom = makeRoom();
    expect(publicRoom.getSettings()).toMatchObject({
      voiceAccess: 'off',
      cameraAccess: 'off',
      screenShareAccess: 'off',
    });

    const privateRoom = makeRoom({ isPublic: false });
    expect(privateRoom.getSettings()).toMatchObject({
      voiceAccess: 'off',
      cameraAccess: 'off',
      screenShareAccess: 'host',
    });
  });

  it('forces cameras and screen share off in public rooms, including restored snapshots', () => {
    const room = makeRoom();
    room.join({ userId: 'host-1', nickname: 'Host' });
    expect(room.updateSettings('host-1', { cameraAccess: 'everyone' }).ok).toBe(false);
    expect(room.updateSettings('host-1', { screenShareAccess: 'host' }).ok).toBe(false);

    const source = makeRoom({ isPublic: false });
    const snapshot = source.toSnapshot();
    snapshot.config.isPublic = true;
    snapshot.settings = {
      ...source.getSettings(),
      cameraAccess: 'everyone',
      screenShareAccess: 'everyone',
    };
    const restored = RoomEngine.fromSnapshot(snapshot);
    expect(restored.getSettings()).toMatchObject({
      cameraAccess: 'off',
      screenShareAccess: 'off',
      voiceAccess: 'off',
    });
  });

  it('enforces voice policies for host-only and everyone', () => {
    const room = makeRoom({ maxMembers: 5 });
    room.join({ userId: 'host-1', nickname: 'Host' });
    room.join({ userId: 'member-1', nickname: 'Member' });

    expect(room.setMediaState('host-1', { voice: true, camera: false, screen: false }).ok).toBe(false);

    expect(room.updateSettings('host-1', { voiceAccess: 'host' }).ok).toBe(true);
    expect(room.setMediaState('host-1', { voice: true, camera: false, screen: false }).ok).toBe(true);
    expect(room.setMediaState('member-1', { voice: true, camera: false, screen: false }).ok).toBe(false);

    expect(room.updateSettings('host-1', { voiceAccess: 'everyone' }).ok).toBe(true);
    expect(room.setMediaState('member-1', { voice: true, camera: false, screen: false }).ok).toBe(true);
    expect(room.getMediaStates().map((state) => state.userId).sort()).toEqual(['host-1', 'member-1']);

    // Turning voice off for everyone revokes active mics.
    expect(room.updateSettings('host-1', { voiceAccess: 'off' }).ok).toBe(true);
    expect(room.getMediaStates()).toEqual([]);
  });

  it('allows cameras and screen share only in private rooms and follows host policy', () => {
    const publicRoom = makeRoom({ maxMembers: 5 });
    publicRoom.join({ userId: 'host-1', nickname: 'Host' });
    publicRoom.join({ userId: 'member-1', nickname: 'Member' });
    publicRoom.updateSettings('host-1', { voiceAccess: 'everyone' });
    expect(publicRoom.setMediaState('host-1', { voice: false, camera: true, screen: false }).ok).toBe(false);
    expect(publicRoom.setMediaState('host-1', { voice: false, camera: false, screen: true }).ok).toBe(false);

    const room = makeRoom({ isPublic: false, maxMembers: 5 });
    room.join({ userId: 'host-1', nickname: 'Host' });
    room.join({ userId: 'member-1', nickname: 'Member' });

    // Default: only the host can share their screen, nobody can use a camera.
    expect(room.setMediaState('member-1', { voice: false, camera: false, screen: true }).ok).toBe(false);
    expect(room.setMediaState('host-1', { voice: false, camera: false, screen: true }).ok).toBe(true);
    expect(room.setMediaState('member-1', { voice: false, camera: true, screen: false }).ok).toBe(false);

    expect(room.updateSettings('host-1', { cameraAccess: 'everyone', screenShareAccess: 'everyone' }).ok).toBe(true);
    expect(room.setMediaState('member-1', { voice: false, camera: true, screen: true }).ok).toBe(true);

    // Revoking a policy removes just that track from published state.
    expect(room.updateSettings('host-1', { screenShareAccess: 'host' }).ok).toBe(true);
    expect(room.getMediaStates().find((state) => state.userId === 'member-1')).toMatchObject({
      camera: true,
      screen: false,
    });
  });

  it('mutes all mics for the host and clears media when members leave or are removed', () => {
    const room = makeRoom({ isPublic: false, maxMembers: 5 });
    room.join({ userId: 'host-1', nickname: 'Host' });
    room.join({ userId: 'member-1', nickname: 'Member' });
    room.updateSettings('host-1', { voiceAccess: 'everyone', cameraAccess: 'everyone' });
    room.setMediaState('host-1', { voice: true, camera: false, screen: false });
    room.setMediaState('member-1', { voice: true, camera: true, screen: false });

    expect(room.muteAllMics('member-1').ok).toBe(false);
    const muted = room.muteAllMics('host-1');
    expect(muted.ok).toBe(true);
    expect(room.getMediaStates().find((state) => state.userId === 'host-1')).toBeUndefined();
    expect(room.getMediaStates().find((state) => state.userId === 'member-1')).toMatchObject({
      voice: false,
      camera: true,
    });

    room.leave('member-1');
    expect(room.getMediaStates()).toEqual([]);
  });

  it('keeps media flags out of persisted snapshots', () => {
    const room = makeRoom({ isPublic: false, maxMembers: 5 });
    room.join({ userId: 'host-1', nickname: 'Host' });
    room.updateSettings('host-1', { voiceAccess: 'everyone' });
    room.setMediaState('host-1', { voice: true, camera: false, screen: false });

    expect(room.snapshot().media).toHaveLength(1);
    const persisted = room.toSnapshot() as unknown as Record<string, unknown>;
    expect(persisted.media).toBeUndefined();
    expect(room.toSnapshot().settings).toMatchObject({ voiceAccess: 'everyone' });
  });

  it('persists when a room became empty and restores that timestamp', () => {
    const room = makeRoom();
    room.join({ userId: 'host-1', nickname: 'Host', now: 1 });
    room.leave('host-1', 10);
    expect(room.getEmptySince()).toBe(10);

    const snapshot = room.toSnapshot(12);
    expect(snapshot.emptySince).toBe(10);
    expect(RoomEngine.fromSnapshot(snapshot, 1_000).getEmptySince()).toBe(10);
    // Clock skew backwards must not make the room look fresher than now.
    expect(RoomEngine.fromSnapshot(snapshot, 5).getEmptySince()).toBe(5);
  });

  it('falls back to savedAt for legacy snapshots and gives occupied snapshots a fresh window', () => {
    const room = makeRoom();
    room.join({ userId: 'host-1', nickname: 'Host', now: 1 });

    const occupied = room.toSnapshot(50);
    expect(occupied.emptySince).toBeNull();
    expect(RoomEngine.fromSnapshot(occupied, 100).getEmptySince()).toBe(100);

    room.leave('host-1', 60);
    const legacy = room.toSnapshot(65);
    delete legacy.emptySince;
    expect(RoomEngine.fromSnapshot(legacy, 1_000).getEmptySince()).toBe(65);
  });

  it('re-attaches paired companion clients without changing identity or host ownership', () => {
    const hostHash = hashGuestSecret('host-secret');
    const guestHash = hashGuestSecret('guest-secret');
    const room = makeRoom({ isPublic: false, maxMembers: 2 });
    room.join({ userId: 'host-1', nickname: 'Host', credentialHash: hostHash, now: 1 });
    room.join({ userId: 'guest-2', nickname: 'Sam', credentialHash: guestHash, now: 2 });

    // Existing member is reused (even when the room is full).
    const attached = room.joinPaired({ userId: 'guest-2', nickname: 'Sam' });
    expect(attached.ok && attached.value.role).toBe('member');
    expect(room.getMembers()).toHaveLength(2);

    // After the original socket leaves, the paired client restores the member
    // as host while keeping the host's secret binding intact.
    room.leave('host-1', 10);
    const restored = room.joinPaired({ userId: 'host-1', nickname: 'Host', now: 20 });
    expect(restored.ok && restored.value.role).toBe('host');
    expect(room.isHost('host-1')).toBe(true);
    expect(room.getMembers()).toHaveLength(2); // host is back alongside guest-2

    // Someone without the host secret cannot take the restored identity.
    expect(
      room.join({ userId: 'host-1', nickname: 'Host', credentialHash: hashGuestSecret('wrong') }).ok,
    ).toBe(false);
    const real = room.join({ userId: 'host-1', nickname: 'Host', credentialHash: hostHash });
    expect(real.ok && real.value.role).toBe('host');

    // Capacity and bans still apply.
    room.leave('guest-2', 30);
    room.join({ userId: 'guest-3', nickname: 'Cara' });
    const full = room.joinPaired({ userId: 'guest-4', nickname: 'Dan' });
    expect(full.ok).toBe(false);
    room.banMember('guest-3', 'host-1');
    expect(room.joinPaired({ userId: 'guest-3', nickname: 'Cara' }).ok).toBe(false);
  });

  it('preserves credential binding when a paired client restores a member or an empty-room host', () => {
    const hostHash = hashGuestSecret('host-secret');
    const guestHash = hashGuestSecret('guest-secret');
    const room = makeRoom({ isPublic: false, maxMembers: 5 });
    room.join({ userId: 'host-1', nickname: 'Host', credentialHash: hostHash, now: 1 });
    room.join({ userId: 'guest-2', nickname: 'Sam', credentialHash: guestHash, now: 2 });

    room.leave('host-1', 3);
    room.leave('guest-2', 4);
    expect(room.isEmpty()).toBe(true);

    const restoredGuest = room.joinPaired({
      userId: 'guest-2',
      nickname: 'Sam',
      credentialHash: guestHash,
      now: 5,
    });
    expect(restoredGuest.ok).toBe(true);
    expect(
      room.join({
        userId: 'guest-2',
        nickname: 'Sam',
        credentialHash: hashGuestSecret('wrong'),
      }).ok,
    ).toBe(false);
    expect(
      room.join({ userId: 'guest-2', nickname: 'Sam', credentialHash: guestHash }).ok,
    ).toBe(true);

    // Once the room is empty and host handoff clears the host, a paired
    // restore must still bind the host to the original secret.
    room.leave('guest-2', 7);
    expect(room.resolveHostHandoff(7 + HOST_HANDOFF_GRACE_MS)).toEqual({ action: 'cleared' });
    const restoredHost = room.joinPaired({
      userId: 'host-1',
      nickname: 'Host',
      credentialHash: hostHash,
      now: 8,
    });
    expect(restoredHost.ok && restoredHost.value.role).toBe('host');
    expect(
      room.join({
        userId: 'host-1',
        nickname: 'Host',
        credentialHash: hashGuestSecret('wrong'),
      }).ok,
    ).toBe(false);
    expect(
      room.join({ userId: 'host-1', nickname: 'Host', credentialHash: hostHash }).ok,
    ).toBe(true);
  });
});
