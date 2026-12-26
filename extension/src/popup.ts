import { formatNetflixCode, isCompleteNetflixCode, normalizeNetflixCode } from './codes';
import {
  PORT_NAME,
  type ExtensionPublicState,
  type PortClientMessage,
  type PortServerMessage,
} from './protocol';
import { isNewerVersion } from './version';

function byId<T extends HTMLElement>(id: string): T {
  const element = document.getElementById(id);
  if (!element) throw new Error(`Missing popup element: ${id}`);
  return element as T;
}

function displayVersion(raw: string): string {
  return `v${raw.trim().replace(/^v/i, '')}`;
}

function manifestVersion(): string {
  try {
    return chrome.runtime.getManifest().version ?? '';
  } catch {
    return '';
  }
}

const connectionEl = byId<HTMLParagraphElement>('connection');
const connectionText = byId<HTMLSpanElement>('connection-text');
const versionNotice = byId<HTMLElement>('version-notice');
const latestVersionEl = byId<HTMLSpanElement>('latest-version');
const latestDownload = byId<HTMLAnchorElement>('latest-download');
const extensionVersionEl = byId<HTMLSpanElement>('extension-version');
const pairingView = byId<HTMLElement>('pairing-view');
const pairedView = byId<HTMLElement>('paired-view');
const form = byId<HTMLFormElement>('pair-form');
const codeInput = byId<HTMLInputElement>('pair-code');
const pairBtn = byId<HTMLButtonElement>('pair-btn');
const pairError = byId<HTMLParagraphElement>('pair-error');
const roomName = byId<HTMLHeadingElement>('room-name');
const roomMeta = byId<HTMLParagraphElement>('room-meta');
const syncStatus = byId<HTMLParagraphElement>('sync-status');
const pairedError = byId<HTMLParagraphElement>('paired-error');
const unpairBtn = byId<HTMLButtonElement>('unpair-btn');

let port: chrome.runtime.Port | null = null;
let state: ExtensionPublicState | null = null;
let localError: string | null = null;
let unpairPending = false;
let reconnectTimer: number | undefined;

function send(message: PortClientMessage): void {
  if (!port) return;
  try {
    port.postMessage(message);
  } catch {
    // The popup is closing or the worker is restarting.
  }
}

function renderConnection(): void {
  const connection = state?.connection ?? 'connecting';
  connectionEl.dataset.status = connection;
  connectionText.textContent =
    connection === 'connected'
      ? 'Connected to VibeRooms'
      : connection === 'connecting'
        ? 'Connecting to VibeRooms…'
        : 'Offline — reconnecting…';
}

function renderVersion(): void {
  const current = state?.extensionVersion || manifestVersion();
  extensionVersionEl.textContent = current ? displayVersion(current) : '';
  extensionVersionEl.hidden = !current;

  const latest = state?.latestVersion ?? null;
  const newer = isNewerVersion(latest, current);
  versionNotice.hidden = !newer;
  if (!newer || !latest) return;
  latestVersionEl.textContent = displayVersion(latest);
  const url = state?.downloadUrl ?? null;
  latestDownload.hidden = !url;
  if (url) latestDownload.href = url;
  else latestDownload.removeAttribute('href');
}

function render(): void {
  renderConnection();
  renderVersion();
  if (!state) return;
  const session = state.session;
  pairingView.hidden = Boolean(session);
  pairedView.hidden = !session;

  if (session) {
    roomName.textContent = session.roomName;
    const count = state.members.length;
    roomMeta.textContent = `Watching as ${session.nickname} · ${count} ${count === 1 ? 'person' : 'people'} in the room`;
    syncStatus.textContent = state.latestSync
      ? 'Playback sync active'
      : state.connection === 'connected'
        ? 'Playback sync ready'
        : 'Sync will resume when reconnected';
    syncStatus.dataset.hasSync = state.latestSync ? 'true' : 'false';
    unpairBtn.disabled = unpairPending;
    unpairBtn.textContent = unpairPending ? 'Disconnecting…' : 'Disconnect';
    pairedError.textContent = state.error ?? '';
    pairedError.hidden = !state.error;
    if (state.error) unpairPending = false;
    return;
  }

  unpairPending = false;
  codeInput.disabled = state.pairing;
  pairBtn.disabled = state.pairing;
  pairBtn.textContent = state.pairing ? 'Pairing…' : 'Pair';
  const error = localError ?? (state.pairing ? null : state.error);
  pairError.textContent = error ?? '';
  pairError.hidden = !error;
}

function connectPort(): void {
  try {
    port = chrome.runtime.connect({ name: PORT_NAME });
  } catch {
    port = null;
    if (reconnectTimer === undefined) {
      reconnectTimer = window.setTimeout(() => {
        reconnectTimer = undefined;
        connectPort();
      }, 800);
    }
    return;
  }
  port.onMessage.addListener((raw) => {
    const message = raw as PortServerMessage;
    if (message.type === 'state') {
      state = message.state;
      render();
    }
  });
  port.onDisconnect.addListener(() => {
    port = null;
    if (reconnectTimer === undefined) {
      reconnectTimer = window.setTimeout(() => {
        reconnectTimer = undefined;
        connectPort();
      }, 800);
    }
  });
  send({ type: 'hello' });
}

codeInput.addEventListener('input', () => {
  const formatted = formatNetflixCode(codeInput.value);
  if (codeInput.value !== formatted) codeInput.value = formatted;
  if (localError) {
    localError = null;
    render();
  }
  if (state?.error) send({ type: 'clear-error' });
});

form.addEventListener('submit', (event) => {
  event.preventDefault();
  if (state?.pairing) return;
  const code = normalizeNetflixCode(codeInput.value);
  if (!isCompleteNetflixCode(code)) {
    localError = 'Enter the 8-character code from VibeRooms.';
    render();
    return;
  }
  localError = null;
  send({ type: 'pair', code });
});

unpairBtn.addEventListener('click', () => {
  unpairPending = true;
  render();
  send({ type: 'unpair' });
});

connectPort();
renderVersion();
render();
