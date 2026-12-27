import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import http from 'node:http';
import { Server } from 'socket.io';
import { io as ioClient, type Socket as ClientSocket } from 'socket.io-client';
import type { AddressInfo } from 'node:net';
import type {
  ClientToServerEvents,
  PlaybackState,
  RoomState,
  ServerToClientEvents,
  Song,
} from '@viberooms/shared';
import { EXTENSION_VERSION } from '@viberooms/shared';
import { config } from '../config.js';
import { RoomRegistry } from '../rooms/RoomRegistry.js';
import { attachSocketHandlers, type VibeSocketServer } from './index.js';
import { allowSocketEvent, extensionDownloadUrl } from './roomHandlers.js';

const testSong: Song = {
  id: 'song-1',
  artist: 'Rick Astley',
  title: 'Never Gonna Give You Up',
  mbid: null,
  language: null,
  genres: [],
  blocked: false,
};

const testSource = {
  source: 'youtube' as const,
  sourceId: 'dQw4w9WgXcQ',
  durationMs: 213_000,
  embeddable: true,
};

const fakeDeps = {
  resolveLink: async () => ({ song: testSong, source: testSource }),
  searchSong: async () => ({
    song: { ...testSong, id: 'song-search', title: 'Searched Song' },
    source: testSource,
  }),
};

type TestClient = ClientSocket<ServerToClientEvents, ClientToServerEvents>;

describe('room socket handlers', () => {
  it('limits aggregate socket traffic and resets the window', () => {
    const data: { eventRate?: { count: number; resetAt: number } } = {};
    expect(allowSocketEvent(data, 1_000)).toBe(true);
    for (let i = 1; i < 1_200; i += 1) expect(allowSocketEvent(data, 1_000)).toBe(true);
    expect(allowSocketEvent(data, 1_000)).toBe(false);
    expect(allowSocketEvent(data, 61_000)).toBe(true);
  });

  let httpServer: http.Server;
  let io: VibeSocketServer;
  let registry: RoomRegistry;
  let url: string;
  let clients: TestClient[];

  beforeEach(async () => {
    registry = new RoomRegistry();
    httpServer = http.createServer();
    io = new Server(httpServer, { cors: { origin: '*' } });
    attachSocketHandlers(io, registry, fakeDeps);
    await new Promise<void>((resolve) => httpServer.listen(0, resolve));
    const port = (httpServer.address() as AddressInfo).port;
    url = `http://localhost:${port}`;
    clients = [];
  });

  afterEach(async () => {
    for (const c of clients) c.disconnect();
    io.close();
    await new Promise<void>((resolve) => httpServer.close(() => resolve()));
  });

  function connect(): Promise<TestClient> {
    return new Promise((resolve, reject) => {
      const client: TestClient = ioClient(url, { transports: ['websocket'], forceNew: true });
      clients.push(client);
      client.on('connect', () => resolve(client));
      client.on('connect_error', reject);
    });
  }

  function join(
    client: TestClient,
    roomId: string,
    guestId: string,
    nickname: string,
    guestSecret = `secret-${guestId}`,
  ) {
    return new Promise<RoomState | null>((resolve) => {
      client.emit('room:join', { roomId, guestId, guestSecret, nickname }, resolve);
    });
  }

  function waitFor<T>(client: TestClient, event: Parameters<TestClient['once']>[0]): Promise<T> {
    return new Promise((resolve) => client.once(event, resolve as never));
  }

  function ack<T>(client: TestClient, event: string, payload: unknown): Promise<T> {
    return new Promise<T>((resolve) => {
      const emit = client.emit as unknown as (
        eventName: string,
        body: unknown,
        callback: (result: T) => void,
      ) => void;
      emit.call(client, event, payload, resolve);
    });
  }

  async function waitUntil(check: () => boolean, timeoutMs = 500): Promise<void> {
    const start = Date.now();
    while (!check()) {
      if (Date.now() - start > timeoutMs) throw new Error('Timed out waiting for condition');
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
  }

  const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

  it('answers extension:hello with the latest extension version and ZIP link', async () => {
    const client = await connect();
    const reply = await ack<{ ok: boolean; latestVersion?: string; downloadUrl?: string }>(
      client,
      'extension:hello',
      { version: '0.1.0' },
    );
    expect(reply).toEqual({
      ok: true,
      latestVersion: EXTENSION_VERSION,
      downloadUrl: extensionDownloadUrl(config.CLIENT_ORIGIN),
    });
    const invalid = await ack<{ ok: boolean }>(client, 'extension:hello', { version: '' });
    expect(invalid).toEqual({ ok: false });
  });

  it('derives the extension ZIP link from the first http(s) CLIENT_ORIGIN entry', () => {
    expect(extensionDownloadUrl('https://viberooms.app/, https://preview.vercel.app')).toBe(
      'https://viberooms.app/viberooms-netflix-sync.zip',
    );
    expect(extensionDownloadUrl('not-a-url, http://localhost:5173')).toBe(
      'http://localhost:5173/viberooms-netflix-sync.zip',
    );
    expect(extensionDownloadUrl('')).toBeUndefined();
  });

  it('lets two clients join, chat, and see membership updates', async () => {
    const room = registry.create({ name: 'Test Room' });
    const [a, b] = await Promise.all([connect(), connect()]);

    const stateA = await join(a, room.id, 'guest-a', 'Aman');
    expect(stateA?.room.name).toBe('Test Room');
    expect(stateA?.members).toHaveLength(1);

    const membersUpdate = waitFor<unknown[]>(a, 'room:members');
    const stateB = await join(b, room.id, 'guest-b', 'Sam');
    expect(stateB?.members).toHaveLength(2);
    await expect(membersUpdate).resolves.toHaveLength(2);

    const received = waitFor<{ body: string; nickname: string }>(b, 'chat:message');
    const ack = await new Promise<{ ok: boolean }>((resolve) => {
      a.emit('chat:send', { roomId: room.id, body: 'hello room' }, resolve);
    });
    expect(ack.ok).toBe(true);
    const message = await received;
    expect(message.body).toBe('hello room');
    expect(message.nickname).toBe('Aman');
  });

  it('rejects joining an unknown room', async () => {
    const client = await connect();
    const state = await join(client, 'missing-room', 'guest-a', 'Aman');
    expect(state).toBeNull();
  });

  it('answers time:pings safely even with malformed payloads', async () => {
    const client = await connect();
    const valid = await ack<{ t0: number; serverNow: number }>(client, 'time:ping', { t0: 12345 });
    expect(valid.t0).toBe(12345);
    expect(typeof valid.serverNow).toBe('number');

    const malformed = await ack<{ t0: number; serverNow: number }>(client, 'time:ping', null);
    expect(malformed).toEqual({ t0: 0, serverNow: expect.any(Number) });
  });

  it('resolves a pasted link and starts synced playback', async () => {
    const room = registry.create({ name: 'Test Room' });
    const client = await connect();
    await join(client, room.id, 'guest-a', 'Aman');

    const playbackUpdate = waitFor<PlaybackState>(client, 'playback:update');
    const ack = await new Promise<{ ok: boolean; error?: string }>((resolve) => {
      client.emit('queue:add', { roomId: room.id, link: 'https://youtu.be/dQw4w9WgXcQ' }, resolve);
    });

    expect(ack.ok).toBe(true);
    const playback = await playbackUpdate;
    expect(playback.status).toBe('playing');
    expect(playback.song?.title).toBe('Never Gonna Give You Up');
    expect(playback.source?.sourceId).toBe('dQw4w9WgXcQ');
    expect(typeof playback.startedAtServerMs).toBe('number');
  });

  it('resolves a catalog query and queues it', async () => {
    const room = registry.create({ name: 'Test Room' });
    const client = await connect();
    await join(client, room.id, 'guest-a', 'Aman');

    const playbackUpdate = waitFor<PlaybackState>(client, 'playback:update');
    const ack = await new Promise<{ ok: boolean; error?: string }>((resolve) => {
      client.emit('queue:addQuery', { roomId: room.id, query: 'Artist Song' }, resolve);
    });

    expect(ack.ok).toBe(true);
    await expect(playbackUpdate).resolves.toMatchObject({
      status: 'playing',
      song: { title: 'Searched Song' },
    });
  });

  it('skips a broken video and goes idle', async () => {
    const room = registry.create({ name: 'Test Room' });
    const client = await connect();
    const state = await join(client, room.id, 'guest-a', 'Aman');
    expect(state).not.toBeNull();

    await new Promise<void>((resolve) => {
      client.emit('queue:add', { roomId: room.id, link: 'https://youtu.be/dQw4w9WgXcQ' }, () => resolve());
    });
    const idle = waitFor<PlaybackState>(client, 'playback:update');
    client.emit('playback:broken', { roomId: room.id, songId: 'song-1', code: 101 });

    await expect(idle).resolves.toMatchObject({ status: 'idle' });
  });

  it('broadcasts queue votes and removes songs', async () => {
    const room = registry.create({ name: 'Test Room' });
    const client = await connect();
    await join(client, room.id, 'guest-a', 'Aman');

    const add = () =>
      new Promise<void>((resolve) => {
        client.emit('queue:add', { roomId: room.id, link: 'https://youtu.be/dQw4w9WgXcQ' }, () => resolve());
      });
    await add(); // starts playing
    await add(); // waits in the queue

    const engine = registry.get(room.id)!;
    const queued = engine.getQueue()[0]!;

    const queueUpdate = waitFor<{ id: string; score: number }[]>(client, 'queue:update');
    client.emit('queue:vote', { roomId: room.id, queueItemId: queued.id, value: 1 });
    const voted = await queueUpdate;
    expect(voted.find((item) => item.id === queued.id)?.score).toBe(1);

    const removed = waitFor<unknown[]>(client, 'queue:update');
    client.emit('queue:remove', { roomId: room.id, queueItemId: queued.id });
    await expect(removed).resolves.toHaveLength(0);
  });

  it('lets the host kick and ban members', async () => {
    const room = registry.create({ name: 'Mod Room', hostId: 'guest-a', hostSecret: 'secret-guest-a' });
    const [a, b] = await Promise.all([connect(), connect()]);
    await join(a, room.id, 'guest-a', 'Host');
    await join(b, room.id, 'guest-b', 'Sam');

    const kicked = waitFor<{ userId: string; reason: string }>(b, 'room:kicked');
    const kickAck = await new Promise<{ ok: boolean }>((resolve) => {
      a.emit('mod:kick', { roomId: room.id, userId: 'guest-b' }, resolve);
    });
    expect(kickAck.ok).toBe(true);
    await expect(kicked).resolves.toMatchObject({ userId: 'guest-b', reason: 'kicked' });
    expect(registry.get(room.id)?.getMembers()).toHaveLength(1);

    await join(b, room.id, 'guest-b', 'Sam');
    const banAck = await new Promise<{ ok: boolean }>((resolve) => {
      a.emit('mod:ban', { roomId: room.id, userId: 'guest-b' }, resolve);
    });
    expect(banAck.ok).toBe(true);
    expect(registry.get(room.id)?.isBanned('guest-b')).toBe(true);

    await expect(join(b, room.id, 'guest-b', 'Sam')).resolves.toBeNull();
  });

  it('accepts a report from a member', async () => {
    const room = registry.create({ name: 'Report Room', hostId: 'guest-a', hostSecret: 'secret-guest-a' });
    const client = await connect();
    await join(client, room.id, 'guest-a', 'Host');

    const ack = await new Promise<{ ok: boolean; error?: string }>((resolve) => {
      client.emit(
        'report:create',
        { roomId: room.id, targetType: 'message', targetId: 'msg-1', reason: 'spam' },
        resolve,
      );
    });
    expect(ack.ok).toBe(true);
    expect(registry.get(room.id)?.getReports()).toHaveLength(1);
  });

  it('promotes mods, exposes the moderation inbox, and deletes messages', async () => {
    const room = registry.create({ name: 'Mod Room', hostId: 'guest-a', hostSecret: 'secret-guest-a' });
    const [a, b] = await Promise.all([connect(), connect()]);
    await join(a, room.id, 'guest-a', 'Host');
    await join(b, room.id, 'guest-b', 'Sam');

    const promote = await new Promise<{ ok: boolean }>((resolve) => {
      a.emit('mod:role', { roomId: room.id, userId: 'guest-b', role: 'mod' }, resolve);
    });
    expect(promote.ok).toBe(true);
    expect(registry.get(room.id)?.isMod('guest-b')).toBe(true);

    const messageForB = waitFor<{ id: string; body: string }>(b, 'chat:message');
    a.emit('chat:send', { roomId: room.id, body: 'delete me' });
    const message = await messageForB;

    const reportAck = await new Promise<{ ok: boolean }>((resolve) => {
      b.emit(
        'report:create',
        { roomId: room.id, targetType: 'message', targetId: message.id, reason: 'spam here' },
        resolve,
      );
    });
    expect(reportAck.ok).toBe(true);

    const inbox = await new Promise<{ ok: boolean; reports?: { id: string }[]; bans?: unknown[] }>(
      (resolve) => b.emit('mod:inbox', { roomId: room.id }, resolve),
    );
    expect(inbox.ok).toBe(true);
    expect(inbox.reports).toHaveLength(1);
    expect(inbox.bans).toEqual([]);

    const deleted = waitFor<{ messageId: string }>(a, 'chat:delete');
    const deleteAck = await new Promise<{ ok: boolean }>((resolve) => {
      b.emit('chat:delete', { roomId: room.id, messageId: message.id }, resolve);
    });
    expect(deleteAck.ok).toBe(true);
    await expect(deleted).resolves.toMatchObject({ messageId: message.id });
    expect(registry.get(room.id)?.getMessages().some((m) => m.id === message.id)).toBe(false);

    const dismissAck = await new Promise<{ ok: boolean }>((resolve) => {
      b.emit(
        'report:dismiss',
        { roomId: room.id, reportId: inbox.reports![0]!.id },
        resolve,
      );
    });
    expect(dismissAck.ok).toBe(true);
    expect(registry.get(room.id)?.getReports()).toHaveLength(0);
  });

  it('blocks host and mod impersonation without the private guest secret', async () => {
    const room = registry.create({
      name: 'Secure Room',
      hostId: 'guest-a',
      hostSecret: 'secret-guest-a',
    });
    const [host, attacker, mod] = await Promise.all([connect(), connect(), connect()]);
    await join(host, room.id, 'guest-a', 'Host');
    await join(mod, room.id, 'guest-b', 'Mod');
    const promote = await new Promise<{ ok: boolean }>((resolve) => {
      host.emit('mod:role', { roomId: room.id, userId: 'guest-b', role: 'mod' }, resolve);
    });
    expect(promote.ok).toBe(true);

    // Knowing the public ids is not enough: a different secret is rejected.
    await expect(join(attacker, room.id, 'guest-a', 'Fake Host', 'wrong-secret')).resolves.toBeNull();
    await expect(join(attacker, room.id, 'guest-b', 'Fake Mod', 'wrong-secret')).resolves.toBeNull();

    // The same guest id with the right secret (e.g. another tab) still works.
    const state = await join(attacker, room.id, 'guest-a', 'Host', 'secret-guest-a');
    expect(state?.members.find((m) => m.userId === 'guest-a')?.role).toBe('host');
    expect(registry.get(room.id)?.getMembers()).toHaveLength(2);
  });

  it('keeps socket identity per room when one socket joins multiple rooms', async () => {
    const roomA = registry.create({ name: 'Room A' });
    const roomB = registry.create({ name: 'Room B' });
    const client = await connect();
    await join(client, roomA.id, 'guest-a', 'Aman', 'secret-a');
    await join(client, roomB.id, 'guest-b', 'Bela', 'secret-b');

    const chatA = await new Promise<{ ok: boolean }>((resolve) => {
      client.emit('chat:send', { roomId: roomA.id, body: 'hi from A' }, resolve);
    });
    const chatB = await new Promise<{ ok: boolean }>((resolve) => {
      client.emit('chat:send', { roomId: roomB.id, body: 'hi from B' }, resolve);
    });
    expect(chatA.ok).toBe(true);
    expect(chatB.ok).toBe(true);
    expect(registry.get(roomA.id)?.getMessages().at(-1)).toMatchObject({
      userId: 'guest-a',
      body: 'hi from A',
    });
    expect(registry.get(roomB.id)?.getMessages().at(-1)).toMatchObject({
      userId: 'guest-b',
      body: 'hi from B',
    });
  });

  it('only lets members report a broken video for the room they joined', async () => {
    const room = registry.create({ name: 'Test Room' });
    const [member, outsider] = await Promise.all([connect(), connect()]);
    await join(member, room.id, 'guest-a', 'Aman');
    await new Promise<void>((resolve) => {
      member.emit('queue:add', { roomId: room.id, link: 'https://youtu.be/dQw4w9WgXcQ' }, () => resolve());
    });
    expect(registry.get(room.id)?.getPlayback().status).toBe('playing');

    outsider.emit('playback:broken', { roomId: room.id, songId: 'song-1', code: 101 });
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(registry.get(room.id)?.getPlayback().status).toBe('playing');
  });

  it('lets the host delete a room and notifies everyone inside', async () => {
    const room = registry.create({
      name: 'Closing Time',
      hostId: 'guest-a',
      hostSecret: 'secret-guest-a',
    });
    const [host, member] = await Promise.all([connect(), connect()]);
    await join(host, room.id, 'guest-a', 'Host');
    await join(member, room.id, 'guest-b', 'Sam');

    const hostDeleted = waitFor<{ roomId: string }>(host, 'room:deleted');
    const memberDeleted = waitFor<{ roomId: string }>(member, 'room:deleted');
    const ack = await new Promise<{ ok: boolean; error?: string }>((resolve) => {
      host.emit('room:delete', { roomId: room.id }, resolve);
    });

    expect(ack.ok).toBe(true);
    await expect(hostDeleted).resolves.toEqual({ roomId: room.id });
    await expect(memberDeleted).resolves.toEqual({ roomId: room.id });
    expect(registry.get(room.id)).toBeUndefined();
    await expect(join(member, room.id, 'guest-b', 'Sam')).resolves.toBeNull();
  });

  it('rejects room deletion from non-hosts, including moderators', async () => {
    const room = registry.create({
      name: 'Safe Room',
      hostId: 'guest-a',
      hostSecret: 'secret-guest-a',
    });
    const [host, member] = await Promise.all([connect(), connect()]);
    await join(host, room.id, 'guest-a', 'Host');
    await join(member, room.id, 'guest-b', 'Sam');
    const promote = await new Promise<{ ok: boolean }>((resolve) => {
      host.emit('mod:role', { roomId: room.id, userId: 'guest-b', role: 'mod' }, resolve);
    });
    expect(promote.ok).toBe(true);

    const ack = await new Promise<{ ok: boolean; error?: string }>((resolve) => {
      member.emit('room:delete', { roomId: room.id }, resolve);
    });
    expect(ack).toEqual({ ok: false, error: 'Only the host can delete this room' });
    expect(registry.get(room.id)).toBeDefined();
  });

  it('reports a failed room deletion without crashing the server', async () => {
    const room = registry.create({
      name: 'Stuck Room',
      hostId: 'guest-a',
      hostSecret: 'secret-guest-a',
    });
    const host = await connect();
    await join(host, room.id, 'guest-a', 'Host');
    registry.delete = async () => {
      throw new Error('database unavailable');
    };

    const reply = await ack<{ ok: boolean; error?: string }>(host, 'room:delete', {
      roomId: room.id,
    });
    expect(reply).toEqual({ ok: false, error: 'Could not delete this room' });
    expect(registry.get(room.id)).toBeDefined();
  });

  it('broadcasts a leave and updates members on disconnect', async () => {
    const room = registry.create({ name: 'Test Room' });
    const [a, b] = await Promise.all([connect(), connect()]);
    await join(a, room.id, 'guest-a', 'Aman');
    await join(b, room.id, 'guest-b', 'Sam');

    const membersUpdate = waitFor<unknown[]>(a, 'room:members');
    b.disconnect();
    await expect(membersUpdate).resolves.toHaveLength(1);
    expect(registry.get(room.id)?.getMembers()).toHaveLength(1);
  });

  it('enforces media policies on the server and revokes media when settings change', async () => {
    const room = registry.create({
      name: 'Private Night',
      isPublic: false,
      hostId: 'guest-a',
      hostSecret: 'secret-guest-a',
    });
    const [host, member] = await Promise.all([connect(), connect()]);
    await join(host, room.id, 'guest-a', 'Host');
    await join(member, room.id, 'guest-b', 'Sam');

    const ack = <T,>(client: TestClient, event: string, payload: unknown) =>
      new Promise<T>((resolve) => {
        const emit = client.emit as unknown as (
          eventName: string,
          body: unknown,
          callback: (result: T) => void,
        ) => void;
        emit.call(client, event, payload, resolve);
      });

    const settingsAck = await ack<{ ok: boolean }>(host, 'room:settings', {
      roomId: room.id,
      settings: { voiceAccess: 'host', cameraAccess: 'off', screenShareAccess: 'host' },
    });
    expect(settingsAck.ok).toBe(true);

    // Voice is host-only, camera is off, and only the host may share a screen.
    expect((await ack<{ ok: boolean }>(member, 'media:state', { roomId: room.id, voice: true, camera: false, screen: false })).ok).toBe(false);
    expect((await ack<{ ok: boolean }>(host, 'media:state', { roomId: room.id, voice: true, camera: false, screen: false })).ok).toBe(true);
    expect((await ack<{ ok: boolean }>(host, 'media:state', { roomId: room.id, voice: true, camera: true, screen: false })).ok).toBe(false);
    expect((await ack<{ ok: boolean }>(host, 'media:state', { roomId: room.id, voice: true, camera: false, screen: true })).ok).toBe(true);
    expect((await ack<{ ok: boolean }>(member, 'media:state', { roomId: room.id, voice: false, camera: false, screen: true })).ok).toBe(false);

    const opened = await ack<{ ok: boolean }>(host, 'room:settings', {
      roomId: room.id,
      settings: { voiceAccess: 'everyone', cameraAccess: 'everyone', screenShareAccess: 'everyone' },
    });
    expect(opened.ok).toBe(true);
    const memberOn = await ack<{ ok: boolean; media?: { userId: string; voice: boolean; camera: boolean; screen: boolean }[] }>(
      member,
      'media:state',
      { roomId: room.id, voice: true, camera: true, screen: true },
    );
    expect(memberOn.ok).toBe(true);
    expect(memberOn.media?.find((entry) => entry.userId === 'guest-b')).toMatchObject({
      voice: true,
      camera: true,
      screen: true,
    });

    // Closing screen share to everyone removes only the member's share flag.
    const mediaUpdate = waitFor<{ media: { userId: string; voice: boolean; camera: boolean; screen: boolean }[] }>(
      member,
      'media:state',
    );
    await ack(host, 'room:settings', { roomId: room.id, settings: { screenShareAccess: 'host' } });
    const afterClose = await mediaUpdate;
    expect(afterClose.media.find((entry) => entry.userId === 'guest-b')).toMatchObject({
      voice: true,
      camera: true,
      screen: false,
    });

    const muted = await ack<{ ok: boolean }>(host, 'media:muteAll', { roomId: room.id });
    expect(muted.ok).toBe(true);
    expect(registry.get(room.id)?.getMediaStates().some((entry) => entry.voice)).toBe(false);
    expect((await ack<{ ok: boolean }>(member, 'media:muteAll', { roomId: room.id })).ok).toBe(false);

    // Public rooms never accept camera or screen-share policies.
    const publicRoom = registry.create({ name: 'Open Room' });
    const publicHost = await connect();
    await join(publicHost, publicRoom.id, 'guest-a', 'Host', 'secret-guest-a');
    expect(
      (
        await ack<{ ok: boolean; error?: string }>(publicHost, 'room:settings', {
          roomId: publicRoom.id,
          settings: { cameraAccess: 'everyone' },
        })
      ).ok,
    ).toBe(false);
    expect(
      (
        await ack<{ ok: boolean }>(publicHost, 'media:state', {
          roomId: publicRoom.id,
          voice: false,
          camera: true,
          screen: false,
        })
      ).ok,
    ).toBe(false);
  });

  it('relays WebRTC signals only between members of the same room', async () => {
    const room = registry.create({
      name: 'Signal Room',
      isPublic: false,
      hostId: 'guest-a',
      hostSecret: 'secret-guest-a',
    });
    const otherRoom = registry.create({ name: 'Elsewhere' });
    const [host, member, outsider] = await Promise.all([connect(), connect(), connect()]);
    await join(host, room.id, 'guest-a', 'Host');
    await join(member, room.id, 'guest-b', 'Sam');
    await join(outsider, otherRoom.id, 'guest-c', 'Outsider');

    const signal = { type: 'offer' as const, sdp: 'v=0 fake-offer' };
    const received = waitFor<{ roomId: string; fromId: string; signal: typeof signal }>(host, 'rtc:signal');
    const relayAck = await new Promise<{ ok: boolean }>((resolve) => {
      member.emit('rtc:signal', { roomId: room.id, targetId: 'guest-a', signal }, resolve);
    });
    expect(relayAck.ok).toBe(true);
    await expect(received).resolves.toEqual({ roomId: room.id, fromId: 'guest-b', signal });

    let leaked = false;
    host.on('rtc:signal', () => {
      leaked = true;
    });
    const outsiderAck = await new Promise<{ ok: boolean }>((resolve) => {
      outsider.emit('rtc:signal', { roomId: room.id, targetId: 'guest-a', signal }, resolve);
    });
    expect(outsiderAck.ok).toBe(false);
    const missingAck = await new Promise<{ ok: boolean }>((resolve) => {
      member.emit('rtc:signal', { roomId: room.id, targetId: 'nobody', signal }, resolve);
    });
    expect(missingAck.ok).toBe(false);
    await new Promise((resolve) => setTimeout(resolve, 40));
    expect(leaked).toBe(false);
  });

  it('clears a member media state on disconnect and broadcasts the change', async () => {
    const room = registry.create({
      name: 'Clear Media',
      isPublic: false,
      hostId: 'guest-a',
      hostSecret: 'secret-guest-a',
    });
    const [host, member] = await Promise.all([connect(), connect()]);
    await join(host, room.id, 'guest-a', 'Host');
    await join(member, room.id, 'guest-b', 'Sam');
    await new Promise<void>((resolve) => {
      host.emit('room:settings', { roomId: room.id, settings: { voiceAccess: 'everyone' } }, () => resolve());
    });
    await new Promise<void>((resolve) => {
      member.emit('media:state', { roomId: room.id, voice: true, camera: false, screen: false }, () => resolve());
    });
    expect(registry.get(room.id)?.getMediaStates()).toHaveLength(1);

    const cleared = waitFor<{ media: unknown[] }>(host, 'media:state');
    member.disconnect();
    await expect(cleared).resolves.toMatchObject({ media: [] });
    expect(registry.get(room.id)?.getMediaStates()).toEqual([]);
  });

  it('relays P2P local-file controls to the owner and clears on stop or owner disconnect', async () => {
    const room = registry.create({
      name: 'Movie Night',
      isPublic: true,
      hostId: 'guest-a',
      hostSecret: 'secret-guest-a',
    });
    const [host, member, mod] = await Promise.all([connect(), connect(), connect()]);
    await join(host, room.id, 'guest-a', 'Host');
    await join(member, room.id, 'guest-b', 'Sam');
    await join(mod, room.id, 'guest-c', 'Mod');
    await new Promise<void>((resolve) => {
      host.emit('mod:role', { roomId: room.id, userId: 'guest-c', role: 'mod' }, () => resolve());
    });

    const ack = <T,>(client: TestClient, event: string, payload: unknown) =>
      new Promise<T>((resolve) => {
        const emit = client.emit as unknown as (
          eventName: string,
          body: unknown,
          callback: (result: T) => void,
        ) => void;
        emit.call(client, event, payload, resolve);
      });

    // Regular members cannot start or control a local file.
    expect(
      (await ack<{ ok: boolean }>(member, 'file:start', {
        roomId: room.id,
        title: 'Movie.mp4',
        durationMs: 60_000,
      })).ok,
    ).toBe(false);

    const stateForMember = waitFor<{ file: { title: string; ownerId: string } | null }>(
      member,
      'file:state',
    );
    const started = await ack<{ ok: boolean; file?: { ownerId: string; title: string } }>(
      host,
      'file:start',
      { roomId: room.id, title: 'Movie.mp4', durationMs: 60_000 },
    );
    expect(started.ok).toBe(true);
    expect(started.file).toMatchObject({ ownerId: 'guest-a', title: 'Movie.mp4' });
    await expect(stateForMember).resolves.toMatchObject({ file: { ownerId: 'guest-a' } });

    const synced = waitFor<{ file: { positionMs: number; status: string } | null }>(
      member,
      'file:state',
    );
    expect(
      (await ack<{ ok: boolean }>(host, 'file:sync', {
        roomId: room.id,
        positionMs: 12_000,
        status: 'playing',
      })).ok,
    ).toBe(true);
    await expect(synced).resolves.toMatchObject({ file: { positionMs: 12_000, status: 'playing' } });

    // A mod's pause request is forwarded to the owner's player.
    const forwarded = waitFor<{ control: { type: string } }>(host, 'file:control');
    expect(
      (await ack<{ ok: boolean }>(mod, 'file:control', {
        roomId: room.id,
        control: { type: 'pause' },
      })).ok,
    ).toBe(true);
    await expect(forwarded).resolves.toMatchObject({ control: { type: 'pause' } });
    expect(
      (await ack<{ ok: boolean }>(member, 'file:control', {
        roomId: room.id,
        control: { type: 'seek', positionMs: 1_000 },
      })).ok,
    ).toBe(false);

    const stopped = waitFor<{ file: unknown | null }>(member, 'file:state');
    expect(
      (await ack<{ ok: boolean }>(mod, 'file:stop', { roomId: room.id })).ok,
    ).toBe(true);
    await expect(stopped).resolves.toEqual({ roomId: room.id, file: null });
    expect(registry.get(room.id)?.getLocalFile()).toBeNull();

    // Owner disconnect clears the active file for everyone.
    await ack(host, 'file:start', { roomId: room.id, title: 'Movie.mp4', durationMs: 60_000 });
    await new Promise((resolve) => setTimeout(resolve, 30));
    const cleared = waitFor<{ file: unknown | null }>(member, 'file:state');
    host.disconnect();
    await expect(cleared).resolves.toEqual({ roomId: room.id, file: null });
    expect(registry.get(room.id)?.getLocalFile()).toBeNull();
  });

  it('issues one-time private-room Netflix pairing codes and pairs as the same guest', async () => {
    const pub = registry.create({ name: 'Public Room', isPublic: true });
    const priv = registry.create({
      name: 'Private Room',
      isPublic: false,
      hostId: 'guest-a',
      hostSecret: 'secret-guest-a',
    });
    const [host, ext, unjoined] = await Promise.all([connect(), connect(), connect()]);
    await join(host, pub.id, 'guest-a', 'Host');
    await join(host, priv.id, 'guest-a', 'Host');

    // Must be joined and in a private room.
    expect((await ack<{ ok: boolean }>(unjoined, 'netflix:code', { roomId: priv.id })).ok).toBe(false);
    expect((await ack<{ ok: boolean }>(host, 'netflix:code', { roomId: pub.id })).ok).toBe(false);

    const created = await ack<{ ok: boolean; code: string; expiresAt: number; roomName: string }>(
      host,
      'netflix:code',
      { roomId: priv.id },
    );
    expect(created.ok).toBe(true);
    expect(created.code).toMatch(/^[A-HJ-NP-Z2-9]{8}$/);
    expect(created.expiresAt).toBeGreaterThan(Date.now());
    expect(created.roomName).toBe('Private Room');

    expect((await ack<{ ok: boolean }>(ext, 'netflix:pair', { code: 'ZZZZZZZZ' })).ok).toBe(false);

    // Codes are case-insensitive and ignore spacing.
    const typed = `${created.code.slice(0, 4).toLowerCase()} ${created.code.slice(4).toLowerCase()}`;
    const paired = await ack<{
      ok: boolean;
      token: string;
      roomId: string;
      guestId: string;
      nickname: string;
      state: { members: unknown[] };
    }>(ext, 'netflix:pair', { code: typed });
    expect(paired).toMatchObject({
      ok: true,
      roomId: priv.id,
      guestId: 'guest-a',
      nickname: 'Host',
    });
    expect(paired.token.length).toBeGreaterThanOrEqual(16);
    expect(paired.state.members).toHaveLength(1);
    // The extension attaches to the existing member rather than duplicating it.
    expect(registry.get(priv.id)?.getMembers()).toHaveLength(1);

    // Pairing codes are one-time.
    const replay = await ack<{ ok: boolean }>(ext, 'netflix:pair', { code: created.code });
    expect(replay.ok).toBe(false);
  });

  it('relays Netflix sync only in private rooms, rate-limits bursts, and replays the latest sync to late joiners', async () => {
    const pub = registry.create({ name: 'Public Room', isPublic: true });
    const priv = registry.create({
      name: 'Private Room',
      isPublic: false,
      hostId: 'guest-a',
      hostSecret: 'secret-guest-a',
    });
    const [host, member, ext, late] = await Promise.all([connect(), connect(), connect(), connect()]);
    await join(host, pub.id, 'guest-pub', 'Pub Host');
    await join(host, priv.id, 'guest-a', 'Host');
    await join(member, priv.id, 'guest-b', 'Sam');

    const hostCode = await ack<{ code: string }>(host, 'netflix:code', { roomId: priv.id });
    const paired = await ack<{ ok: boolean; token: string }>(ext, 'netflix:pair', { code: hostCode.code });
    expect(paired.ok).toBe(true);

    const updates: Array<{
      roomId: string;
      fromId: string;
      fromNickname: string;
      action: string;
      positionMs: number;
      playing: boolean;
      at: number;
    }> = [];
    member.on('netflix:state', (payload) => updates.push(payload));

    // Non-members and public rooms are rejected.
    expect(
      (await ack<{ ok: boolean }>(late, 'netflix:sync', {
        roomId: priv.id,
        action: 'play',
        positionMs: 0,
        playing: true,
      })).ok,
    ).toBe(false);
    expect(
      (await ack<{ ok: boolean }>(host, 'netflix:sync', {
        roomId: pub.id,
        action: 'play',
        positionMs: 0,
        playing: true,
      })).ok,
    ).toBe(false);

    expect(
      (await ack<{ ok: boolean }>(ext, 'netflix:sync', {
        roomId: priv.id,
        action: 'seek',
        positionMs: 12_345.6,
        playing: true,
      })).ok,
    ).toBe(true);
    await waitUntil(() => updates.length === 1);
    expect(updates[0]).toMatchObject({
      roomId: priv.id,
      fromId: 'guest-a',
      fromNickname: 'Host',
      action: 'seek',
      positionMs: 12_346,
      playing: true,
    });
    expect(typeof updates[0]!.at).toBe('number');

    // A burst within 200ms is acknowledged without relaying.
    expect(
      (await ack<{ ok: boolean }>(ext, 'netflix:sync', {
        roomId: priv.id,
        action: 'play',
        positionMs: 1,
        playing: true,
      })).ok,
    ).toBe(true);
    await sleep(30);
    expect(updates).toHaveLength(1);

    await sleep(220);
    expect(
      (await ack<{ ok: boolean }>(ext, 'netflix:sync', {
        roomId: priv.id,
        action: 'pause',
        positionMs: 20_000,
        playing: false,
      })).ok,
    ).toBe(true);
    await waitUntil(() => updates.length === 2);
    expect(updates[1]).toMatchObject({
      fromId: 'guest-a',
      action: 'pause',
      positionMs: 20_000,
      playing: false,
    });

    // A late joiner gets the latest sync along with its new pairing.
    const memberCode = await ack<{ code: string }>(member, 'netflix:code', { roomId: priv.id });
    const latePair = await ack<{
      ok: boolean;
      sync: { action: string; positionMs: number; playing: boolean } | null;
    }>(late, 'netflix:pair', { code: memberCode.code });
    expect(latePair.ok).toBe(true);
    expect(latePair.sync).toMatchObject({ action: 'pause', positionMs: 20_000, playing: false });

    // And that late joiner can relay back to the room.
    const fromLate = waitFor<{ fromId: string; action: string }>(ext, 'netflix:state');
    expect(
      (await ack<{ ok: boolean }>(late, 'netflix:sync', {
        roomId: priv.id,
        action: 'play',
        positionMs: 20_500,
        playing: true,
      })).ok,
    ).toBe(true);
    await expect(fromLate).resolves.toMatchObject({ fromId: 'guest-b', action: 'play' });
  });

  it('keeps a member while any of their paired sockets remain and restores membership on resume', async () => {
    const room = registry.create({
      name: 'Private Room',
      isPublic: false,
      hostId: 'guest-a',
      hostSecret: 'secret-guest-a',
    });
    const [host, ext] = await Promise.all([connect(), connect()]);
    await join(host, room.id, 'guest-a', 'Host');
    const created = await ack<{ code: string }>(host, 'netflix:code', { roomId: room.id });
    const paired = await ack<{ ok: boolean; token: string }>(ext, 'netflix:pair', {
      code: created.code,
    });
    expect(paired.ok).toBe(true);

    // The tab leaves, but the extension socket keeps the host in the room.
    host.emit('room:leave', { roomId: room.id });
    await sleep(40);
    expect(registry.get(room.id)?.getMembers()).toHaveLength(1);
    expect(registry.get(room.id)?.isHost('guest-a')).toBe(true);

    // The extension disconnects; the room becomes empty but the token resumes.
    ext.disconnect();
    await waitUntil(() => registry.get(room.id)?.getMembers().length === 0);

    const ext2 = await connect();
    const resumed = await ack<{
      ok: boolean;
      roomId: string;
      guestId: string;
      nickname: string;
      state: { members: Array<{ userId: string; role: string }> };
    }>(ext2, 'netflix:resume', { token: paired.token });
    expect(resumed.ok).toBe(true);
    expect(resumed.roomId).toBe(room.id);
    expect(resumed.guestId).toBe('guest-a');
    expect(resumed.nickname).toBe('Host');
    expect(resumed.state.members).toEqual([
      expect.objectContaining({ userId: 'guest-a', role: 'host' }),
    ]);
    expect(registry.get(room.id)?.getMembers()).toHaveLength(1);

    // The original host tab still owns the identity with its secret.
    const impostor = await connect();
    await expect(join(impostor, room.id, 'guest-a', 'Host', 'wrong-secret')).resolves.toBeNull();
    const returned = await join(host, room.id, 'guest-a', 'Host', 'secret-guest-a');
    expect(returned?.members).toHaveLength(1);
    expect(registry.get(room.id)?.isHost('guest-a')).toBe(true);
  });

  it('preserves a non-host member secret across a paired-only restore', async () => {
    const room = registry.create({
      name: 'Private Room',
      isPublic: false,
      hostId: 'guest-a',
      hostSecret: 'secret-guest-a',
    });
    const [host, member, ext] = await Promise.all([connect(), connect(), connect()]);
    await join(host, room.id, 'guest-a', 'Host');
    await join(member, room.id, 'guest-b', 'Sam');

    const created = await ack<{ code: string }>(member, 'netflix:code', { roomId: room.id });
    const paired = await ack<{ ok: boolean; token: string }>(ext, 'netflix:pair', {
      code: created.code,
    });
    expect(paired.ok).toBe(true);

    // Both original sockets leave/close, so only the pairing session remains.
    member.emit('room:leave', { roomId: room.id });
    await sleep(40);
    ext.disconnect();
    await waitUntil(() => registry.get(room.id)?.getMembers().length === 1);

    const ext2 = await connect();
    const resumed = await ack<{ ok: boolean; guestId: string }>(ext2, 'netflix:resume', {
      token: paired.token,
    });
    expect(resumed).toMatchObject({ ok: true, guestId: 'guest-b' });

    // The restored identity still belongs to the original secret.
    const impostor = await connect();
    await expect(join(impostor, room.id, 'guest-b', 'Sam', 'wrong-secret')).resolves.toBeNull();
    const returned = await join(member, room.id, 'guest-b', 'Sam', 'secret-guest-b');
    expect(returned?.members).toHaveLength(2);
  });

  it('unpairing the extension leaves the VibeRooms tab as the member and invalidates the token', async () => {
    const room = registry.create({
      name: 'Private Room',
      isPublic: false,
      hostId: 'guest-a',
      hostSecret: 'secret-guest-a',
    });
    const [host, member, ext] = await Promise.all([connect(), connect(), connect()]);
    await join(host, room.id, 'guest-a', 'Host');
    await join(member, room.id, 'guest-b', 'Sam');
    const created = await ack<{ code: string }>(member, 'netflix:code', { roomId: room.id });
    const paired = await ack<{ ok: boolean; token: string }>(ext, 'netflix:pair', {
      code: created.code,
    });
    expect(paired.ok).toBe(true);

    expect((await ack<{ ok: boolean }>(ext, 'netflix:unpair', { token: paired.token })).ok).toBe(true);
    expect(registry.get(room.id)?.getMembers()).toHaveLength(2);

    // The extension socket left the room and cannot sync any more.
    expect(
      (await ack<{ ok: boolean }>(ext, 'netflix:sync', {
        roomId: room.id,
        action: 'play',
        positionMs: 0,
        playing: true,
      })).ok,
    ).toBe(false);

    // The old token can no longer be resumed.
    const other = await connect();
    expect((await ack<{ ok: boolean }>(other, 'netflix:resume', { token: paired.token })).ok).toBe(false);

    // The tab leaving now removes the member.
    member.emit('room:leave', { roomId: room.id });
    await waitUntil(() => registry.get(room.id)?.getMembers().length === 1);
    expect(registry.get(room.id)?.getMembers().map((entry) => entry.userId)).toEqual(['guest-a']);
  });

  it('revokes Netflix sessions when a paired guest is kicked, banned, or the room is deleted', async () => {
    const room = registry.create({
      name: 'Private Room',
      isPublic: false,
      hostId: 'guest-a',
      hostSecret: 'secret-guest-a',
    });
    const [host, member, ext] = await Promise.all([connect(), connect(), connect()]);
    await join(host, room.id, 'guest-a', 'Host');
    await join(member, room.id, 'guest-b', 'Sam');
    const firstCode = await ack<{ code: string }>(member, 'netflix:code', { roomId: room.id });
    const first = await ack<{ ok: boolean; token: string }>(ext, 'netflix:pair', {
      code: firstCode.code,
    });
    expect(first.ok).toBe(true);

    const kicked = waitFor<{ userId: string; reason: string }>(ext, 'room:kicked');
    expect((await ack<{ ok: boolean }>(host, 'mod:kick', { roomId: room.id, userId: 'guest-b' })).ok).toBe(true);
    await expect(kicked).resolves.toMatchObject({ userId: 'guest-b', reason: 'kicked' });
    expect(registry.get(room.id)?.getMembers()).toHaveLength(1);
    const resumeAfterKick = await ack<{ ok: boolean }>(await connect(), 'netflix:resume', {
      token: first.token,
    });
    expect(resumeAfterKick.ok).toBe(false);

    // Rejoin, pair a fresh extension socket, and ban: both token and member go away.
    await join(member, room.id, 'guest-b', 'Sam');
    const ext2 = await connect();
    const secondCode = await ack<{ code: string }>(member, 'netflix:code', { roomId: room.id });
    const second = await ack<{ ok: boolean; token: string }>(ext2, 'netflix:pair', {
      code: secondCode.code,
    });
    expect(second.ok).toBe(true);
    expect((await ack<{ ok: boolean }>(host, 'mod:ban', { roomId: room.id, userId: 'guest-b' })).ok).toBe(true);
    expect((await ack<{ ok: boolean }>(await connect(), 'netflix:resume', { token: second.token })).ok).toBe(false);

    // Deleting the room clears pairing state for a fresh private room, too.
    const temp = registry.create({
      name: 'Delete Me',
      isPublic: false,
      hostId: 'guest-a',
      hostSecret: 'secret-guest-a',
    });
    const hostTab = await connect();
    const tempMember = await connect();
    const tempExt = await connect();
    await join(hostTab, temp.id, 'guest-a', 'Host');
    await join(tempMember, temp.id, 'guest-c', 'Cara');
    const tempCode = await ack<{ code: string }>(tempMember, 'netflix:code', { roomId: temp.id });
    const tempPaired = await ack<{ ok: boolean; token: string }>(tempExt, 'netflix:pair', {
      code: tempCode.code,
    });
    expect(tempPaired.ok).toBe(true);

    expect((await ack<{ ok: boolean }>(hostTab, 'room:delete', { roomId: temp.id })).ok).toBe(true);
    expect(registry.get(temp.id)).toBeUndefined();
    expect(
      (await ack<{ ok: boolean }>(await connect(), 'netflix:resume', { token: tempPaired.token })).ok,
    ).toBe(false);
  });
});
