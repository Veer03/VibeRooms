import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ChatMessage, RoomMember, RoomState } from '@viberooms/shared';
import { PORT_NAME, type ExtensionPublicState } from './protocol';

const socketMock = vi.hoisted(() => {
  type Handler = (...args: any[]) => void;

  const sockets: Array<FakeSocket> = [];
  const ioCalls: unknown[][] = [];

  type Emitted = { event: string; payload: unknown; ack?: Handler };

  function createSocket() {
    const handlers = new Map<string, Handler[]>();
    const managerHandlers = new Map<string, Handler[]>();
    const emitted: Emitted[] = [];

    const add = (map: Map<string, Handler[]>, event: string, handler: Handler) => {
      const list = map.get(event) ?? [];
      list.push(handler);
      map.set(event, list);
    };
    const fire = (map: Map<string, Handler[]>, event: string, args: unknown[]) => {
      for (const handler of [...(map.get(event) ?? [])]) handler(...args);
    };

    const socket = {
      connected: false,
      emitted,
      on(event: string, handler: Handler) {
        add(handlers, event, handler);
      },
      io: {
        on(event: string, handler: Handler) {
          add(managerHandlers, event, handler);
        },
      },
      emit(event: string, payload: unknown, ack?: Handler) {
        emitted.push({ event, payload, ack });
      },
      connect() {
        socket.connected = true;
        fire(handlers, 'connect', []);
      },
      fire(event: string, ...args: unknown[]) {
        fire(handlers, event, args);
      },
      fireManager(event: string, ...args: unknown[]) {
        fire(managerHandlers, event, args);
      },
      last(event: string) {
        for (let index = emitted.length - 1; index >= 0; index -= 1) {
          if (emitted[index]!.event === event) return emitted[index]!;
        }
        return undefined;
      },
      all(event: string) {
        return emitted.filter((entry) => entry.event === event);
      },
    };

    return socket;
  }

  type FakeSocket = ReturnType<typeof createSocket>;

  return { sockets, ioCalls, createSocket };
});

vi.mock('socket.io-client', () => ({
  io: (...args: unknown[]) => {
    socketMock.ioCalls.push(args);
    const socket = socketMock.createSocket();
    socketMock.sockets.push(socket);
    return socket;
  },
}));

type FakeSocket = (typeof socketMock.sockets)[number];
type PortMessage = Record<string, any>;

let storageData: Record<string, unknown> = {};
let connectListeners: Array<(port: any) => void> = [];
let permissionAddedListeners: Array<(permissions: { origins?: string[] }) => void> = [];
let permissionRemovedListeners: Array<(permissions: { origins?: string[] }) => void> = [];
let registeredScripts: Array<{
  id: string;
  matches: string[];
  js: string[];
  runAt?: string;
  persistAcrossSessions?: boolean;
  allFrames?: boolean;
  matchOriginAsFallback?: boolean;
}> = [];
let registeredScriptCalls: unknown[][] = [];
let injectedScriptCalls: unknown[] = [];
let tabsForQuery: Array<{ id?: number; url?: string }> = [];
let tabsQueryCalls: Array<Record<string, unknown>> = [];
let unregisteredScriptCalls: string[][] = [];

function installChrome(initialStorage: Record<string, unknown> = {}) {
  storageData = { ...initialStorage };
  connectListeners = [];
  permissionAddedListeners = [];
  permissionRemovedListeners = [];
  registeredScripts = [];
  registeredScriptCalls = [];
  injectedScriptCalls = [];
  tabsForQuery = [];
  tabsQueryCalls = [];
  unregisteredScriptCalls = [];
  vi.stubGlobal('chrome', {
    runtime: {
      getManifest: () => ({ name: 'VibeRooms Sync', version: '0.2.0' }),
      onConnect: {
        addListener(callback: (port: any) => void) {
          connectListeners.push(callback);
        },
      },
    },
    tabs: {
      query(queryInfo: Record<string, unknown>, callback: (tabs: any[]) => void) {
        tabsQueryCalls.push(queryInfo);
        callback(tabsForQuery);
      },
    },
    permissions: {
      onAdded: {
        addListener(callback: (permissions: { origins?: string[] }) => void) {
          permissionAddedListeners.push(callback);
        },
      },
      onRemoved: {
        addListener(callback: (permissions: { origins?: string[] }) => void) {
          permissionRemovedListeners.push(callback);
        },
      },
    },
    scripting: {
      getRegisteredContentScripts(
        _filter: Record<string, never>,
        callback: (scripts: any[]) => void,
      ) {
        callback([...registeredScripts]);
      },
      registerContentScripts(scripts: any[], callback?: () => void) {
        registeredScriptCalls.push(scripts);
        registeredScripts.push(...scripts);
        callback?.();
      },
      executeScript(
        injection: { target: { tabId: number }; files: string[] },
        callback?: () => void,
      ) {
        injectedScriptCalls.push(injection);
        callback?.();
      },
      unregisterContentScripts(
        filter: { ids: string[] },
        callback?: () => void,
      ) {
        unregisteredScriptCalls.push(filter.ids);
        callback?.();
      },
    },
    storage: {
      local: {
        get(key: string, callback: (items: Record<string, unknown>) => void) {
          callback({ [key]: storageData[key] });
        },
        set(items: Record<string, unknown>, callback?: () => void) {
          Object.assign(storageData, items);
          callback?.();
        },
        remove(key: string, callback?: () => void) {
          delete storageData[key];
          callback?.();
        },
      },
    },
  });
}

function connectPort() {
  const posted: PortMessage[] = [];
  const messageListeners: Array<(message: unknown) => void> = [];
  const disconnectListeners: Array<() => void> = [];
  const port = {
    name: PORT_NAME,
    postMessage(message: PortMessage) {
      posted.push(message);
    },
    onMessage: {
      addListener(callback: (message: unknown) => void) {
        messageListeners.push(callback);
      },
    },
    onDisconnect: {
      addListener(callback: () => void) {
        disconnectListeners.push(callback);
      },
    },
  };
  for (const listener of connectListeners) listener(port);
  return {
    posted,
    send(message: unknown) {
      for (const listener of messageListeners) listener(message);
    },
    disconnect() {
      for (const listener of disconnectListeners) listener();
    },
    lastState(): ExtensionPublicState {
      const states = posted.filter((message) => message.type === 'state');
      const latest = states.at(-1);
      if (!latest) throw new Error('No state message was posted');
      return latest.state as ExtensionPublicState;
    },
    toasts() {
      return posted
        .filter((message) => message.type === 'toast')
        .map((message) => ({ kind: message.kind, text: message.text }));
    },
  };
}

async function loadBackground(initialStorage: Record<string, unknown> = {}) {
  vi.resetModules();
  socketMock.sockets.length = 0;
  socketMock.ioCalls.length = 0;
  installChrome(initialStorage);
  await import('./background');
  await vi.advanceTimersByTimeAsync(0);
  const socket = socketMock.sockets[0];
  if (!socket) throw new Error('background did not create a socket');
  return socket;
}

const storedSessionKey = 'viberooms.netflix.session.v1';

const memberVeer: RoomMember = {
  userId: 'guest-1',
  nickname: 'Veer',
  role: 'host',
  joinedAt: 1,
};
const memberSam: RoomMember = {
  userId: 'guest-2',
  nickname: 'Sam',
  role: 'member',
  joinedAt: 2,
};

function chat(id: string, overrides: Partial<ChatMessage> = {}): ChatMessage {
  return {
    id,
    roomId: 'room-1',
    userId: 'guest-1',
    nickname: 'Veer',
    body: `body ${id}`,
    createdAt: 1_000,
    ...overrides,
  };
}

function snapshot(overrides: Partial<RoomState> = {}): RoomState {
  return {
    room: { id: 'room-1', name: 'Cozy Corner' },
    members: [memberVeer, memberSam],
    messages: [chat('m1')],
    ...overrides,
  } as RoomState;
}

function pairSuccess(socket: FakeSocket, code: string, extra: Record<string, unknown> = {}) {
  const call = socket.last('netflix:pair');
  if (!call || (call.payload as { code: string }).code !== code) {
    throw new Error(`No netflix:pair call for ${code}`);
  }
  call.ack?.({
    ok: true,
    token: 'pair-token-1234567890abcdef',
    roomId: 'room-1',
    roomName: 'Cozy Corner',
    guestId: 'guest-1',
    nickname: 'Veer',
    state: snapshot(),
    sync: null,
    ...extra,
  });
}

describe('VibeRooms Sync background worker', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    storageData = {};
    connectListeners = [];
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it('reports its installed version and records the latest version and safe ZIP link', async () => {
    const socket = await loadBackground();
    const port = connectPort();
    expect(port.lastState()).toMatchObject({
      extensionVersion: '0.2.0',
      latestVersion: null,
      downloadUrl: null,
    });
    const firstHello = socket.last('extension:hello')!;
    expect(firstHello.payload).toEqual({ version: '0.2.0' });

    firstHello.ack?.({
      ok: true,
      latestVersion: '0.3.0',
      downloadUrl: 'https://viberooms.app/viberooms-netflix-sync.zip',
    });
    expect(port.lastState()).toMatchObject({
      latestVersion: '0.3.0',
      downloadUrl: 'https://viberooms.app/viberooms-netflix-sync.zip',
    });

    // A non-http(s) link is dropped while the version is still recorded.
    socket.connect();
    const secondHello = socket.last('extension:hello')!;
    expect(socket.all('extension:hello')).toHaveLength(2);
    secondHello.ack?.({
      ok: true,
      latestVersion: '0.4.0',
      downloadUrl: 'javascript:alert(1)',
    });
    expect(port.lastState()).toMatchObject({ latestVersion: '0.4.0', downloadUrl: null });

    // Failed or malformed replies leave the last known version in place.
    socket.connect();
    const thirdHello = socket.last('extension:hello')!;
    thirdHello.ack?.({ ok: false });
    expect(port.lastState()).toMatchObject({ latestVersion: '0.4.0', downloadUrl: null });
  });

  it('pairs, syncs clock, relays chat/sync, and disconnects cleanly', async () => {
    const socket = await loadBackground();
    expect(socketMock.ioCalls[0]?.[0]).toBe('http://localhost:4000');
    expect(socketMock.ioCalls[0]?.[1]).toMatchObject({
      autoConnect: false,
      transports: ['websocket'],
      reconnection: true,
    });
    expect(socket.connected).toBe(true);

    const port = connectPort();
    expect(port.posted[0]).toMatchObject({
      type: 'state',
      state: { connection: 'connected', session: null, serverUrl: 'http://localhost:4000' },
    });

    // Clock offset comes from the server ping ack.
    const ping = socket.all('time:ping')[0]!;
    const pingT0 = (ping.payload as { t0: number }).t0;
    ping.ack?.({ t0: pingT0, serverNow: pingT0 + 1_250 });
    expect(port.lastState().clockOffsetMs).toBe(1_250);
    expect(socket.all('time:ping').length).toBe(1);
    await vi.advanceTimersByTimeAsync(20_000);
    expect(socket.all('time:ping').length).toBe(2);

    // Invalid codes are rejected locally without hitting the server.
    port.send({ type: 'pair', code: 'abc' });
    expect(socket.all('netflix:pair')).toHaveLength(0);
    expect(port.lastState().error).toBe('Enter the 8-character pairing code from VibeRooms.');
    port.send({ type: 'clear-error' });
    expect(port.lastState().error).toBeNull();

    // Pair with normalized input.
    port.send({ type: 'pair', code: 'abcd-efgh' });
    const pairCall = socket.last('netflix:pair')!;
    expect(pairCall.payload).toEqual({ code: 'ABCDEFGH' });
    expect(port.lastState()).toMatchObject({ pairing: true, error: null, session: null });

    // A pairing request while one is in flight is ignored.
    port.send({ type: 'pair', code: 'ijklmnop' });
    expect(socket.all('netflix:pair')).toHaveLength(1);

    pairSuccess(socket, 'ABCDEFGH');
    const paired = port.lastState();
    expect(paired.pairing).toBe(false);
    expect(paired.error).toBeNull();
    expect(paired.session).toEqual({
      roomId: 'room-1',
      roomName: 'Cozy Corner',
      guestId: 'guest-1',
      nickname: 'Veer',
    });
    expect(paired.members).toEqual([memberVeer, memberSam]);
    expect(paired.messages).toEqual([chat('m1')]);
    expect(storageData[storedSessionKey]).toEqual({
      token: 'pair-token-1234567890abcdef',
      roomId: 'room-1',
      roomName: 'Cozy Corner',
      guestId: 'guest-1',
      nickname: 'Veer',
    });

    // Pairing another room while connected requires disconnecting first.
    port.send({ type: 'pair', code: 'pqrstuvw' });
    expect(socket.all('netflix:pair')).toHaveLength(1);
    expect(port.lastState().error).toBe('Disconnect the current room before pairing another.');
    port.send({ type: 'clear-error' });

    // Chat: trimmed send, server ack error toast, incoming + dedupe + delete.
    port.send({ type: 'chat:send', body: '   ' });
    expect(socket.all('chat:send')).toHaveLength(0);
    port.send({ type: 'chat:send', body: '  hello room  ' });
    const chatCall = socket.last('chat:send')!;
    expect(chatCall.payload).toEqual({ roomId: 'room-1', body: 'hello room' });
    chatCall.ack?.({ ok: false, error: 'Slow down' });
    expect(port.toasts().at(-1)).toEqual({ kind: 'error', text: 'Slow down' });
    chatCall.ack?.({ ok: true });

    const beforeIncoming = port.lastState().messages.length;
    socket.fire('chat:message', chat('m2', { body: 'hey!' }));
    expect(port.lastState().messages.at(-1)).toEqual(chat('m2', { body: 'hey!' }));
    socket.fire('chat:message', chat('m2', { body: 'hey!' })); // duplicate
    socket.fire('chat:message', chat('other', { roomId: 'room-2' })); // other room
    expect(port.lastState().messages).toHaveLength(beforeIncoming + 1);

    socket.fire('chat:delete', { roomId: 'room-1', messageId: 'm1' });
    expect(port.lastState().messages.map((message) => message.id)).toEqual(['m2']);
    socket.fire('chat:delete', { roomId: 'room-1', messageId: 'missing' });
    socket.fire('chat:delete', { roomId: 'room-2', messageId: 'm2' });
    expect(port.lastState().messages.map((message) => message.id)).toEqual(['m2']);

    // Live member, state, and sync updates for this room.
    socket.fire('room:members', [memberVeer, memberSam]);
    expect(port.lastState().members).toHaveLength(2);
    socket.fire('room:state', snapshot({ messages: [chat('m2'), chat('m3')] }));
    expect(port.lastState().messages.map((message) => message.id)).toEqual(['m2', 'm3']);
    socket.fire('room:state', {
      ...snapshot(),
      room: { id: 'room-other', name: 'Elsewhere' },
    } as RoomState);
    expect(port.lastState().messages.map((message) => message.id)).toEqual(['m2', 'm3']);

    const syncPayload = {
      roomId: 'room-1',
      fromId: 'guest-2',
      fromNickname: 'Sam',
      action: 'play' as const,
      positionMs: 5_000,
      playing: true,
      at: 9_000,
    };
    socket.fire('netflix:state', syncPayload);
    expect(port.lastState().latestSync).toEqual(syncPayload);
    socket.fire('netflix:state', { ...syncPayload, roomId: 'room-2' });
    expect(port.lastState().latestSync).toEqual(syncPayload);

    // Outgoing sync: validated, rounded, clamped, room-scoped.
    port.send({ type: 'sync:send', action: 'seek', positionMs: 12_345.6, playing: true });
    expect(socket.last('netflix:sync')!.payload).toEqual({
      roomId: 'room-1',
      action: 'seek',
      positionMs: 12_346,
      playing: true,
    });
    port.send({ type: 'sync:send', action: 'pause', positionMs: 99_000_000_000, playing: false });
    expect(socket.last('netflix:sync')!.payload).toEqual({
      roomId: 'room-1',
      action: 'pause',
      positionMs: 86_400_000,
      playing: false,
    });
    const syncCalls = socket.all('netflix:sync').length;
    port.send({ type: 'sync:send', action: 'seek', positionMs: Number.NaN, playing: true });
    port.send({ type: 'sync:send', action: 'bogus', positionMs: 1, playing: true });
    expect(socket.all('netflix:sync')).toHaveLength(syncCalls);

    // Long chat is rejected client-side with a toast.
    port.send({ type: 'chat:send', body: 'x'.repeat(501) });
    expect(port.toasts().at(-1)).toEqual({
      kind: 'error',
      text: 'Message must be 500 characters or fewer',
    });
    expect(socket.all('chat:send')).toHaveLength(1);

    // Unpair clears state/storage and tells the server to drop the token.
    port.send({ type: 'unpair' });
    const cleared = port.lastState();
    expect(cleared.session).toBeNull();
    expect(cleared.messages).toEqual([]);
    expect(cleared.members).toEqual([]);
    expect(cleared.latestSync).toBeNull();
    expect(cleared.error).toBeNull();
    expect(storageData[storedSessionKey]).toBeUndefined();
    expect(socket.last('netflix:unpair')!.payload).toEqual({
      token: 'pair-token-1234567890abcdef',
    });

    // After unpair, chat/sync are no-ops.
    const emittedAfterUnpair = socket.emitted.length;
    port.send({ type: 'chat:send', body: 'hi' });
    port.send({ type: 'sync:send', action: 'play', positionMs: 1, playing: true });
    expect(socket.emitted.length).toBe(emittedAfterUnpair);

    // Disconnected port receives no more state broadcasts.
    port.disconnect();
    const postedAfterDisconnect = port.posted.length;
    socket.fire('room:members', []);
    expect(port.posted.length).toBe(postedAfterDisconnect);
  });

  it('ignores stale pairing acks after a timeout or disconnect and handles retry errors', async () => {
    const socket = await loadBackground();
    const port = connectPort();

    // Attempt 1 times out.
    port.send({ type: 'pair', code: 'ABCDEFGH' });
    const first = socket.last('netflix:pair')!;
    expect(port.lastState().pairing).toBe(true);
    await vi.advanceTimersByTimeAsync(15_000);
    expect(port.lastState()).toMatchObject({
      pairing: false,
      error: 'VibeRooms did not respond. Try again.',
    });

    // Attempt 2 starts; a late success ack from attempt 1 must not apply.
    port.send({ type: 'pair', code: 'PQRSTUVW' });
    const second = socket.last('netflix:pair')!;
    expect(second).not.toBe(first);
    first.ack?.({
      ok: true,
      token: 'stale-token-1234567890abcdef',
      roomId: 'room-1',
      roomName: 'Cozy Corner',
      guestId: 'guest-1',
      nickname: 'Veer',
      state: snapshot(),
    });
    expect(port.lastState().session).toBeNull();
    expect(port.lastState().pairing).toBe(true);
    expect(storageData[storedSessionKey]).toBeUndefined();

    // A late failure ack from attempt 1 also must not cancel attempt 2.
    first.ack?.({ ok: false, error: 'That pairing code is invalid or has expired' });
    expect(port.lastState().pairing).toBe(true);
    expect(port.lastState().error).toBeNull();

    // Attempt 2 fails cleanly.
    second.ack?.({ ok: false, error: 'That pairing code is invalid or has expired' });
    expect(port.lastState()).toMatchObject({
      pairing: false,
      session: null,
      error: 'That pairing code is invalid or has expired',
    });

    // Attempt 3 is interrupted by a disconnect; its late ack is ignored too.
    port.send({ type: 'pair', code: 'ABCDEFGH' });
    const third = socket.last('netflix:pair')!;
    expect(port.lastState().pairing).toBe(true);
    socket.connected = false;
    socket.fire('disconnect');
    expect(port.lastState()).toMatchObject({
      connection: 'disconnected',
      pairing: false,
      error: 'Connection lost while pairing. Try again.',
    });
    third.ack?.({
      ok: true,
      token: 'late-token-1234567890abcdef',
      roomId: 'room-1',
      roomName: 'Cozy Corner',
      guestId: 'guest-1',
      nickname: 'Veer',
      state: snapshot(),
    });
    expect(port.lastState().session).toBeNull();
    expect(storageData[storedSessionKey]).toBeUndefined();

    // While offline a new pairing attempt is refused.
    port.send({ type: 'pair', code: 'ABCDEFGH' });
    expect(port.lastState().error).toBe('Not connected to VibeRooms yet. Wait a moment and try again.');

    // Reconnect reports connected again, and attempts work.
    socket.connect();
    expect(port.lastState().connection).toBe('connected');
    port.send({ type: 'pair', code: 'ABCDEFGH' });
    pairSuccess(socket, 'ABCDEFGH');
    expect(port.lastState().session).toMatchObject({ roomId: 'room-1', guestId: 'guest-1' });
  });

  it('resumes a stored session on connect and reacts to kick, ban, room delete, and resume expiry', async () => {
    const stored = {
      token: 'stored-token-1234567890abcdef',
      roomId: 'room-1',
      roomName: 'Cozy Corner',
      guestId: 'guest-2',
      nickname: 'Sam',
    };
    const socket = await loadBackground({ [storedSessionKey]: stored });
    const port = connectPort();

    // Session is restored from storage and resumed over the socket.
    expect(port.lastState().session).toEqual({
      roomId: 'room-1',
      roomName: 'Cozy Corner',
      guestId: 'guest-2',
      nickname: 'Sam',
    });
    const resume = socket.last('netflix:resume')!;
    expect(resume.payload).toEqual({ token: stored.token });
    const sync = {
      roomId: 'room-1',
      fromId: 'guest-1',
      fromNickname: 'Veer',
      action: 'pause' as const,
      positionMs: 30_000,
      playing: false,
      at: 5_000,
    };
    resume.ack?.({
      ok: true,
      roomId: 'room-1',
      roomName: 'Cozy Corner',
      guestId: 'guest-2',
      nickname: 'Sam',
      state: snapshot({
        members: [
          { ...memberVeer, nickname: 'Veer (updated)' },
          { ...memberSam, nickname: 'Sam' },
        ],
        messages: [chat('m9')],
      }),
      sync,
    });
    expect(port.lastState().members[0]?.nickname).toBe('Veer (updated)');
    expect(port.lastState().messages).toEqual([chat('m9')]);
    expect(port.lastState().latestSync).toEqual(sync);
    expect(storageData[storedSessionKey]).toEqual(stored);

    // Paired chat works after resume.
    port.send({ type: 'chat:send', body: 'back' });
    expect(socket.last('chat:send')!.payload).toEqual({ roomId: 'room-1', body: 'back' });

    // A drop keeps the session visible but makes chat wait for reconnect.
    socket.connected = false;
    socket.fire('disconnect');
    expect(port.lastState()).toMatchObject({ connection: 'disconnected' });
    expect(port.lastState().session).not.toBeNull();
    const chatCalls = socket.all('chat:send').length;
    port.send({ type: 'chat:send', body: 'while offline' });
    expect(socket.all('chat:send')).toHaveLength(chatCalls);
    expect(port.toasts().at(-1)).toEqual({
      kind: 'error',
      text: 'Still reconnecting to VibeRooms…',
    });

    // Reconnect resumes again; room events for another room are ignored.
    socket.connect();
    expect(port.lastState().connection).toBe('connected');
    expect(socket.all('netflix:resume')).toHaveLength(2);
    socket.fire('room:kicked', { roomId: 'room-1', userId: 'guest-1', reason: 'kicked' });
    expect(port.lastState().session).not.toBeNull();

    // Being banned clears the session, storage, and shows the reason.
    socket.fire('room:kicked', { roomId: 'room-1', userId: 'guest-2', reason: 'banned' });
    expect(port.lastState().session).toBeNull();
    expect(port.lastState().error).toBe('You were banned from this room.');
    expect(storageData[storedSessionKey]).toBeUndefined();

    // Room deletion clears a freshly resumed session.
    const nextSocket = await loadBackground({ [storedSessionKey]: stored });
    const nextPort = connectPort();
    nextSocket.last('netflix:resume')!.ack?.({
      ok: true,
      roomId: 'room-1',
      roomName: 'Cozy Corner',
      guestId: 'guest-2',
      nickname: 'Sam',
      state: snapshot(),
      sync: null,
    });
    nextSocket.fire('room:deleted', { roomId: 'room-1' });
    expect(nextPort.lastState().session).toBeNull();
    expect(nextPort.lastState().error).toBe('The room was closed.');
    expect(storageData[storedSessionKey]).toBeUndefined();

    // Resume rejection clears the stored pair and surfaces the server's reason.
    const expiredSocket = await loadBackground({ [storedSessionKey]: stored });
    const expiredPort = connectPort();
    expiredSocket.last('netflix:resume')!.ack?.({
      ok: false,
      error: 'This pairing expired. Get a fresh code from the private room',
    });
    expect(expiredPort.lastState().session).toBeNull();
    expect(expiredPort.lastState().error).toBe(
      'This pairing expired. Get a fresh code from the private room',
    );
    expect(storageData[storedSessionKey]).toBeUndefined();
  });

  it('registers and injects a dynamic site script when its host permission is granted', async () => {
    const { siteScriptId } = await import('./siteAccess');
    await loadBackground();
    expect(permissionAddedListeners).toHaveLength(1);
    tabsForQuery = [
      { id: 21, url: 'https://example.com/watch' },
      { id: 22, url: 'https://example.com/episode' },
    ];

    permissionAddedListeners[0]?.({ origins: ['https://example.com/*'] });
    permissionAddedListeners[0]?.({
      origins: ['https://www.netflix.com/*', '<all_urls>', 'https://*/*'],
    });
    await vi.advanceTimersByTimeAsync(0);
    await vi.advanceTimersByTimeAsync(0);

    expect(registeredScriptCalls).toEqual([
      [
        {
          id: siteScriptId('https://example.com'),
          matches: ['https://example.com/*'],
          js: ['content.js'],
          runAt: 'document_idle',
          persistAcrossSessions: true,
          allFrames: true,
          matchOriginAsFallback: true,
        },
      ],
    ]);
    expect(tabsQueryCalls).toEqual([{ url: ['https://example.com/*'] }]);
    expect(injectedScriptCalls).toEqual([
      { target: { tabId: 21, allFrames: true }, files: ['content.js'] },
      { target: { tabId: 22, allFrames: true }, files: ['content.js'] },
    ]);
  });

  it('unregisters a dynamic site script when its host permission is revoked', async () => {
    const { siteScriptId } = await import('./siteAccess');
    await loadBackground();
    expect(permissionRemovedListeners).toHaveLength(1);

    permissionRemovedListeners[0]?.({ origins: ['https://example.com/*'] });
    permissionRemovedListeners[0]?.({
      origins: ['https://www.netflix.com/*', '<all_urls>'],
    });
    await vi.advanceTimersByTimeAsync(0);

    expect(unregisteredScriptCalls).toEqual([[siteScriptId('https://example.com')]]);
  });
});
