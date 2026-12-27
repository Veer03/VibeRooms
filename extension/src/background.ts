import { io, type Socket } from 'socket.io-client';
import { EXTENSION_VERSION } from '@viberooms/shared';
import type {
  ChatMessage,
  ClientToServerEvents,
  NetflixPairResult,
  NetflixResumeResult,
  NetflixSyncAction,
  ServerToClientEvents,
} from '@viberooms/shared';
import { serverUrl } from './config';
import {
  activateGrantedSite,
  isBuiltinSite,
  siteOriginFromPattern,
  unregisterSiteScript,
} from './siteAccess';
import { normalizeNetflixCode } from './codes';
import {
  PORT_NAME,
  emptyState,
  type ExtensionPublicState,
  type PortClientMessage,
  type PortServerMessage,
  type PublicSession,
} from './protocol';

type VibeSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

type StoredSession = PublicSession & { token: string };

const SESSION_KEY = 'viberooms.netflix.session.v1';
const MAX_CHAT_MESSAGES = 80;
const PING_INTERVAL_MS = 20_000;
const PAIR_TIMEOUT_MS = 15_000;
const SYNC_ACTIONS: NetflixSyncAction[] = ['play', 'pause', 'seek', 'sync'];

function installedVersion(): string {
  try {
    const version = chrome.runtime.getManifest().version;
    if (typeof version === 'string' && version.trim()) return version.trim();
  } catch {
    // Fall through to the version compiled into this bundle.
  }
  return EXTENSION_VERSION;
}

const ports = new Set<chrome.runtime.Port>();
let state: ExtensionPublicState = emptyState(serverUrl(), installedVersion());
state.connection = 'connecting';
let storedSession: StoredSession | null = null;
let socketJoinedRoomId: string | null = null;
let socket: VibeSocket | null = null;
let pingTimer: number | undefined;
let pingSamples: number[] = [];
let pairTimer: number | undefined;
let pairAttempt = 0;
let resumeAttempt = 0;
let toastSeq = 0;

function publicSession(session: StoredSession): PublicSession {
  return {
    roomId: session.roomId,
    roomName: session.roomName,
    guestId: session.guestId,
    nickname: session.nickname,
  };
}

function publicState(): ExtensionPublicState {
  return {
    ...state,
    session: state.session ? { ...state.session } : null,
    messages: [...state.messages],
    members: [...state.members],
    latestSync: state.latestSync ? { ...state.latestSync } : null,
  };
}

function safePost(port: chrome.runtime.Port, message: PortServerMessage): void {
  try {
    port.postMessage(message);
  } catch {
    ports.delete(port);
  }
}

function broadcastState(): void {
  if (ports.size === 0) return;
  const message: PortServerMessage = { type: 'state', state: publicState() };
  for (const port of ports) safePost(port, message);
}

function sendToast(kind: 'info' | 'error', text: string): void {
  if (ports.size === 0) return;
  const message: PortServerMessage = { type: 'toast', kind, text, id: ++toastSeq };
  for (const port of ports) safePost(port, message);
}

function loadStoredSession(): Promise<StoredSession | null> {
  return new Promise((resolve) => {
    try {
      chrome.storage.local.get(SESSION_KEY, (items) => {
        const raw = items?.[SESSION_KEY];
        if (!raw || typeof raw !== 'object') {
          resolve(null);
          return;
        }
        const candidate = raw as Partial<StoredSession>;
        if (
          typeof candidate.token === 'string' &&
          candidate.token.length >= 16 &&
          typeof candidate.roomId === 'string' &&
          typeof candidate.guestId === 'string' &&
          typeof candidate.nickname === 'string'
        ) {
          resolve({
            token: candidate.token,
            roomId: candidate.roomId,
            roomName: typeof candidate.roomName === 'string' ? candidate.roomName : 'Private room',
            guestId: candidate.guestId,
            nickname: candidate.nickname,
          });
          return;
        }
        resolve(null);
      });
    } catch {
      resolve(null);
    }
  });
}

function persistSession(session: StoredSession | null): void {
  try {
    if (session) chrome.storage.local.set({ [SESSION_KEY]: session });
    else chrome.storage.local.remove(SESSION_KEY);
  } catch {
    // Storage failures shouldn't break live sync; the token just won't persist.
  }
}

function clearSession(error: string | null = null): void {
  storedSession = null;
  socketJoinedRoomId = null;
  persistSession(null);
  state.session = null;
  state.messages = [];
  state.members = [];
  state.latestSync = null;
  state.pairing = false;
  state.error = error;
}

function applyPairedResult(
  result: NetflixPairResult | NetflixResumeResult,
  token: string,
): void {
  if (!result.roomId || !result.guestId || !result.nickname) return;
  const session: StoredSession = {
    token,
    roomId: result.roomId,
    roomName: result.roomName ?? 'Private room',
    guestId: result.guestId,
    nickname: result.nickname,
  };
  storedSession = session;
  persistSession(session);
  socketJoinedRoomId = session.roomId;
  state.session = publicSession(session);
  if (result.state) {
    const snapshot = result.state;
    const me = snapshot.members.find((member) => member.userId === session.guestId);
    if (me && me.nickname) {
      session.nickname = me.nickname;
      state.session = publicSession(session);
      persistSession(session);
    }
    state.members = snapshot.members;
    state.messages = snapshot.messages.slice(-MAX_CHAT_MESSAGES);
  }
  state.latestSync = result.sync ?? null;
  state.pairing = false;
  state.error = null;
  broadcastState();
}

function startPairingTimer(): void {
  if (pairTimer !== undefined) clearTimeout(pairTimer);
  pairTimer = setTimeout(() => {
    pairTimer = undefined;
    if (!state.pairing) return;
    // Invalidate any late ack from this attempt so a retry isn't cancelled by it.
    pairAttempt += 1;
    state.pairing = false;
    state.error = 'VibeRooms did not respond. Try again.';
    broadcastState();
  }, PAIR_TIMEOUT_MS);
}

function stopPairingTimer(): void {
  if (pairTimer !== undefined) clearTimeout(pairTimer);
  pairTimer = undefined;
}

function pairCode(raw: string): void {
  if (state.pairing) return;
  const code = normalizeNetflixCode(raw);
  if (code.length !== 8) {
    state.error = 'Enter the 8-character pairing code from VibeRooms.';
    broadcastState();
    return;
  }
  if (!socket || !socket.connected) {
    state.error = 'Not connected to VibeRooms yet. Wait a moment and try again.';
    broadcastState();
    return;
  }
  if (storedSession) {
    state.error = 'Disconnect the current room before pairing another.';
    broadcastState();
    return;
  }
  const activeSocket = socket;
  const attempt = ++pairAttempt;
  state.pairing = true;
  state.error = null;
  broadcastState();
  startPairingTimer();
  activeSocket.emit('netflix:pair', { code }, (result) => {
    if (attempt !== pairAttempt || !state.pairing) return;
    stopPairingTimer();
    state.pairing = false;
    if (!result.ok || !result.token) {
      state.error = result.error ?? 'Could not pair. Check the code and try again.';
      broadcastState();
      return;
    }
    applyPairedResult(result, result.token);
  });
}

function resumeStoredSession(activeSocket: VibeSocket): void {
  const stored = storedSession;
  if (!stored) return;
  const attempt = ++resumeAttempt;
  activeSocket.emit('netflix:resume', { token: stored.token }, (result) => {
    if (attempt !== resumeAttempt || !activeSocket.connected) return;
    if (!storedSession || storedSession.token !== stored.token) return;
    if (!result.ok) {
      clearSession(
        result.error ?? 'This pairing expired. Get a fresh code from your private room.',
      );
      broadcastState();
      return;
    }
    applyPairedResult(result, stored.token);
  });
}

function unpair(): void {
  const token = storedSession?.token;
  pairAttempt += 1;
  resumeAttempt += 1;
  stopPairingTimer();
  clearSession(null);
  broadcastState();
  if (token && socket?.connected) {
    socket.emit('netflix:unpair', { token }, () => {});
  }
}

function sendChat(raw: string): void {
  const body = raw.trim();
  if (!body) return;
  const session = state.session;
  if (!session) return;
  if (raw.length > 500) {
    sendToast('error', 'Message must be 500 characters or fewer');
    return;
  }
  if (!socket?.connected) {
    sendToast('error', 'Still reconnecting to VibeRooms…');
    return;
  }
  if (socketJoinedRoomId !== session.roomId) {
    sendToast('error', 'Still joining the room…');
    return;
  }
  socket.emit('chat:send', { roomId: session.roomId, body }, (result) => {
    if (!result.ok) sendToast('error', result.error ?? 'Could not send message');
  });
}

function isSyncAction(value: unknown): value is NetflixSyncAction {
  return typeof value === 'string' && (SYNC_ACTIONS as string[]).includes(value);
}

function sendSync(action: NetflixSyncAction, positionMs: number, playing: boolean): void {
  const session = state.session;
  if (!session || !socket?.connected || socketJoinedRoomId !== session.roomId) return;
  if (!Number.isFinite(positionMs)) return;
  const position = Math.max(0, Math.min(86_400_000, Math.round(positionMs)));
  socket.emit(
    'netflix:sync',
    { roomId: session.roomId, action, positionMs: position, playing },
    () => {},
  );
}

function sendPing(activeSocket: VibeSocket): void {
  const t0 = Date.now();
  activeSocket.emit('time:ping', { t0 }, (res) => {
    if (!activeSocket.connected || !res || typeof res.serverNow !== 'number') return;
    const t1 = Date.now();
    const offset = res.serverNow - (t0 + (t1 - t0) / 2);
    pingSamples.push(offset);
    if (pingSamples.length > 5) pingSamples.shift();
    const sorted = [...pingSamples].sort((a, b) => a - b);
    const median = sorted[Math.floor(sorted.length / 2)]!;
    const rounded = Math.round(median);
    if (rounded !== state.clockOffsetMs) {
      state.clockOffsetMs = rounded;
      broadcastState();
    }
  });
}

function startPing(activeSocket: VibeSocket): void {
  stopPing();
  sendPing(activeSocket);
  pingTimer = setInterval(() => sendPing(activeSocket), PING_INTERVAL_MS);
}

function requestLatestVersion(activeSocket: VibeSocket): void {
  activeSocket.emit('extension:hello', { version: state.extensionVersion }, (result) => {
    if (!activeSocket.connected || !result?.ok) return;
    const latestVersion =
      typeof result.latestVersion === 'string' && result.latestVersion.trim()
        ? result.latestVersion.trim()
        : null;
    const downloadUrl =
      typeof result.downloadUrl === 'string' && /^https?:\/\//i.test(result.downloadUrl)
        ? result.downloadUrl
        : null;
    if (state.latestVersion === latestVersion && state.downloadUrl === downloadUrl) return;
    state.latestVersion = latestVersion;
    state.downloadUrl = downloadUrl;
    broadcastState();
  });
}

function stopPing(): void {
  if (pingTimer !== undefined) clearInterval(pingTimer);
  pingTimer = undefined;
}

function addMessage(message: ChatMessage): void {
  if (!state.session || message.roomId !== state.session.roomId) return;
  if (state.messages.some((existing) => existing.id === message.id)) return;
  state.messages = [...state.messages, message].slice(-MAX_CHAT_MESSAGES);
  broadcastState();
}

function createSocket(): VibeSocket {
  const activeSocket: VibeSocket = io(serverUrl(), {
    autoConnect: false,
    transports: ['websocket'],
    reconnection: true,
    reconnectionAttempts: Infinity,
    reconnectionDelay: 1_000,
    reconnectionDelayMax: 10_000,
    randomizationFactor: 0.5,
    timeout: 15_000,
  });

  activeSocket.on('connect', () => {
    state.connection = 'connected';
    broadcastState();
    startPing(activeSocket);
    resumeStoredSession(activeSocket);
    requestLatestVersion(activeSocket);
  });

  activeSocket.on('disconnect', () => {
    socketJoinedRoomId = null;
    stopPing();
    if (state.pairing) {
      pairAttempt += 1;
      state.pairing = false;
      state.error = 'Connection lost while pairing. Try again.';
      stopPairingTimer();
    }
    state.connection = 'disconnected';
    broadcastState();
  });

  activeSocket.on('connect_error', () => {
    if (state.connection === 'connected') return;
    if (state.connection !== 'connecting') {
      state.connection = 'connecting';
      broadcastState();
    }
  });

  activeSocket.io.on('reconnect_attempt', () => {
    if (state.connection !== 'connected' && state.connection !== 'connecting') {
      state.connection = 'connecting';
      broadcastState();
    }
  });

  activeSocket.on('chat:message', addMessage);

  activeSocket.on('chat:delete', (payload) => {
    if (!state.session || payload.roomId !== state.session.roomId) return;
    const next = state.messages.filter((message) => message.id !== payload.messageId);
    if (next.length === state.messages.length) return;
    state.messages = next;
    broadcastState();
  });

  activeSocket.on('room:members', (members) => {
    state.members = members;
    broadcastState();
  });

  activeSocket.on('room:state', (roomState) => {
    if (!state.session || roomState.room.id !== state.session.roomId) return;
    state.members = roomState.members;
    state.messages = roomState.messages.slice(-MAX_CHAT_MESSAGES);
    broadcastState();
  });

  activeSocket.on('netflix:state', (payload) => {
    if (!state.session || payload.roomId !== state.session.roomId) return;
    state.latestSync = payload;
    broadcastState();
  });

  activeSocket.on('room:kicked', (payload) => {
    if (
      !state.session ||
      payload.roomId !== state.session.roomId ||
      payload.userId !== state.session.guestId
    ) {
      return;
    }
    clearSession(
      payload.reason === 'banned' ? 'You were banned from this room.' : 'You were removed from this room.',
    );
    broadcastState();
  });

  activeSocket.on('room:deleted', (payload) => {
    if (!state.session || payload.roomId !== state.session.roomId) return;
    clearSession('The room was closed.');
    broadcastState();
  });

  return activeSocket;
}

function handlePortMessage(port: chrome.runtime.Port, raw: unknown): void {
  if (!raw || typeof raw !== 'object') return;
  const message = raw as Partial<PortClientMessage>;
  switch (message.type) {
    case 'hello':
      safePost(port, { type: 'state', state: publicState() });
      break;
    case 'pair':
      pairCode(typeof message.code === 'string' ? message.code : '');
      break;
    case 'unpair':
      unpair();
      break;
    case 'chat:send':
      sendChat(typeof message.body === 'string' ? message.body : '');
      break;
    case 'sync:send':
      if (isSyncAction(message.action)) {
        sendSync(
          message.action,
          typeof message.positionMs === 'number' ? message.positionMs : NaN,
          Boolean(message.playing),
        );
      }
      break;
    case 'clear-error':
      if (state.error) {
        state.error = null;
        broadcastState();
      }
      break;
    default:
      break;
  }
}

chrome.runtime.onConnect.addListener((port) => {
  if (port.name !== PORT_NAME) return;
  ports.add(port);
  port.onMessage.addListener((message) => handlePortMessage(port, message));
  port.onDisconnect.addListener(() => {
    ports.delete(port);
  });
  port.postMessage({ type: 'state', state: publicState() } satisfies PortServerMessage);
});

// Granting a site's host permission from the popup usually closes the popup
// before its request callback runs, so register and inject the site's script
// here as soon as the browser confirms the grant.
try {
  chrome.permissions?.onAdded?.addListener((added) => {
    for (const pattern of added.origins ?? []) {
      const origin = siteOriginFromPattern(pattern);
      if (origin && !isBuiltinSite(origin)) void activateGrantedSite(origin);
    }
  });
} catch {
  // Permission events are optional in partial test/browser environments.
}

// If the user revokes a site's host permission from browser settings, remove
// the matching dynamic content-script registration as well.
try {
  chrome.permissions?.onRemoved?.addListener((removed) => {
    for (const pattern of removed.origins ?? []) {
      const origin = siteOriginFromPattern(pattern);
      if (origin && !isBuiltinSite(origin)) void unregisterSiteScript(origin);
    }
  });
} catch {
  // Permission events are optional in partial test/browser environments.
}

async function init(): Promise<void> {
  storedSession = await loadStoredSession();
  if (storedSession) state.session = publicSession(storedSession);
  broadcastState();
  socket = createSocket();
  socket.connect();
}

void init();
