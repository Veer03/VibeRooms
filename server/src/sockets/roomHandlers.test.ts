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
import { RoomRegistry } from '../rooms/RoomRegistry.js';
import { attachSocketHandlers, type VibeSocketServer } from './index.js';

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

  function join(client: TestClient, roomId: string, guestId: string, nickname: string) {
    return new Promise<RoomState | null>((resolve) => {
      client.emit('room:join', { roomId, guestId, nickname }, resolve);
    });
  }

  function waitFor<T>(client: TestClient, event: Parameters<TestClient['once']>[0]): Promise<T> {
    return new Promise((resolve) => client.once(event, resolve as never));
  }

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
    const room = registry.create({ name: 'Mod Room', hostId: 'guest-a' });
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
    const room = registry.create({ name: 'Report Room', hostId: 'guest-a' });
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
    const room = registry.create({ name: 'Mod Room', hostId: 'guest-a' });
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
});
