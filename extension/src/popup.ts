import { formatNetflixCode, isCompleteNetflixCode, normalizeNetflixCode } from './codes';
import { scanTabEmbeddedPlayers } from './frameScan';
import {
  disableSiteAccess,
  enableEmbeddedPlayerAccess,
  enableSiteAccess,
  ensureSiteScript,
  hasSitePermission,
  isBuiltinSite,
  parseSiteOrigin,
  reconcileEmbeddedPlayerLinks,
  siteLabel,
  sitePermissionPattern,
} from './siteAccess';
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

const siteView = byId<HTMLElement>('site-view');
const siteHost = byId<HTMLParagraphElement>('site-host');
const siteStatus = byId<HTMLSpanElement>('site-status');
const siteHint = byId<HTMLParagraphElement>('site-hint');
const siteErrorEl = byId<HTMLParagraphElement>('site-error');
const siteToggle = byId<HTMLButtonElement>('site-toggle');
const otherToggle = byId<HTMLButtonElement>('site-other-toggle');
const otherForm = byId<HTMLFormElement>('site-other-form');
const siteUrlInput = byId<HTMLInputElement>('site-url');
const otherSubmit = byId<HTMLButtonElement>('site-other-submit');
const otherMsg = byId<HTMLParagraphElement>('site-other-msg');
const embeddedView = byId<HTMLElement>('embedded-view');
const embeddedList = byId<HTMLDivElement>('embedded-list');
const embeddedErrorEl = byId<HTMLParagraphElement>('embedded-error');

let port: chrome.runtime.Port | null = null;
let state: ExtensionPublicState | null = null;
let localError: string | null = null;
let unpairPending = false;
let reconnectTimer: number | undefined;

type SiteState = 'unsupported' | 'builtin' | 'enabled' | 'disabled';

let siteState: SiteState = 'unsupported';
let siteOrigin: string | null = null;
let siteTabId: number | undefined;
let siteBusy = false;
let siteError: string | null = null;
let otherBusy = false;
let otherMessage: { text: string; tone: 'info' | 'error' } | null = null;

type EmbeddedPlayerRow = { origin: string; granted: boolean };
let embeddedPlayers: EmbeddedPlayerRow[] = [];
let embeddedScan = 0;
let embeddedBusyOrigin: string | null = null;
let embeddedError: string | null = null;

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

function renderSite(): void {
  const visible =
    Boolean(siteOrigin) && siteState !== 'unsupported' && siteState !== 'builtin';
  siteView.hidden = !visible;
  if (visible && siteOrigin) {
    siteHost.textContent = siteLabel(siteOrigin);
    siteStatus.textContent = siteState === 'enabled' ? 'Enabled' : 'Off';
    siteStatus.dataset.state = siteState;
    siteHint.textContent =
      siteState === 'enabled'
        ? 'Chat and playback sync on for this site. Reload an open tab if needed.'
        : 'Turn on chat and sync for this site only. Reload to remove it from an open tab.';
    siteToggle.textContent = siteBusy
      ? siteState === 'enabled'
        ? 'Disabling…'
        : 'Enabling…'
      : siteState === 'enabled'
        ? 'Disable on this site'
        : 'Enable on this site';
    siteToggle.disabled = siteBusy;
  }
  siteErrorEl.textContent = siteError ?? '';
  siteErrorEl.hidden = !siteError || !visible;
  renderOtherSite();
}

function renderOtherSite(): void {
  otherSubmit.disabled = otherBusy;
  otherSubmit.textContent = otherBusy ? 'Enabling…' : 'Enable';
  otherMsg.hidden = !otherMessage;
  otherMsg.textContent = otherMessage?.text ?? '';
  otherMsg.dataset.tone = otherMessage?.tone ?? 'info';
}

function queryActiveTab(): Promise<chrome.tabs.Tab | null> {
  return new Promise((resolve) => {
    try {
      chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
        void chrome.runtime.lastError;
        resolve(tabs[0] ?? null);
      });
    } catch {
      resolve(null);
    }
  });
}

function renderEmbedded(): void {
  const visible =
    siteState === 'enabled' &&
    Boolean(siteOrigin) &&
    !isBuiltinSite(siteOrigin) &&
    embeddedPlayers.length > 0;
  embeddedView.hidden = !visible;
  embeddedErrorEl.textContent = embeddedError ?? '';
  embeddedErrorEl.hidden = !embeddedError || !visible;
  embeddedList.replaceChildren();
  if (!visible) return;

  for (const player of embeddedPlayers) {
    const row = document.createElement('div');
    row.className = 'embedded-row';
    const host = document.createElement('p');
    host.className = 'embedded-row__host';
    host.textContent = siteLabel(player.origin);
    row.appendChild(host);

    if (player.granted) {
      const pill = document.createElement('span');
      pill.className = 'site-pill';
      pill.dataset.state = 'enabled';
      pill.textContent = 'Enabled';
      row.appendChild(pill);
    } else {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'primary embedded-row__btn';
      const busy = embeddedBusyOrigin === player.origin;
      button.disabled = embeddedBusyOrigin !== null;
      button.textContent = busy ? 'Enabling…' : 'Enable';
      button.addEventListener('click', () => {
        void enableEmbeddedPlayer(player.origin);
      });
      row.appendChild(button);
    }
    embeddedList.appendChild(row);
  }
}

async function refreshEmbeddedPlayers(): Promise<void> {
  const token = ++embeddedScan;
  const eligible =
    siteState === 'enabled' &&
    siteTabId !== undefined &&
    siteOrigin !== null &&
    !isBuiltinSite(siteOrigin);
  if (!eligible) {
    embeddedPlayers = [];
    embeddedError = null;
    renderEmbedded();
    return;
  }

  const tabId = siteTabId as number;
  const topOrigin = siteOrigin as string;
  const origins = await scanTabEmbeddedPlayers(tabId, topOrigin);
  if (token !== embeddedScan) return;
  const rows = await Promise.all(
    origins.map(async (origin) => ({ origin, granted: await hasSitePermission(origin) })),
  );
  if (token !== embeddedScan) return;
  embeddedPlayers = rows;
  renderEmbedded();
}

async function enableEmbeddedPlayer(origin: string): Promise<void> {
  if (embeddedBusyOrigin || !siteOrigin) return;
  const parentOrigin = siteOrigin;
  embeddedBusyOrigin = origin;
  embeddedError = null;
  renderEmbedded();

  const result = await enableEmbeddedPlayerAccess(origin, {
    parentOrigin,
    tabId: siteTabId,
  });
  embeddedBusyOrigin = null;
  if (!result.ok) embeddedError = result.error;
  await refreshEmbeddedPlayers();
}

async function refreshSiteState(): Promise<void> {
  const tab = await queryActiveTab();
  siteTabId = typeof tab?.id === 'number' ? tab.id : undefined;
  const origin = tab?.url ? parseSiteOrigin(tab.url) : null;
  siteOrigin = origin;

  if (!origin) {
    siteState = 'unsupported';
  } else if (isBuiltinSite(origin)) {
    siteState = 'builtin';
  } else {
    const granted = await hasSitePermission(origin);
    if (!granted) {
      siteState = 'disabled';
    } else {
      const repaired = await ensureSiteScript(origin);
      if (!repaired.ok && !siteError) siteError = repaired.error;
      siteState = 'enabled';
    }
  }
  renderSite();
  void refreshEmbeddedPlayers();
}

async function toggleSiteAccess(): Promise<void> {
  if (siteBusy || !siteOrigin) return;
  const origin = siteOrigin;
  const wasEnabled = siteState === 'enabled';
  siteBusy = true;
  siteError = null;
  renderSite();

  const result = wasEnabled
    ? await disableSiteAccess(origin)
    : await enableSiteAccess(origin, { tabId: siteTabId, tabOrigin: siteOrigin });

  siteBusy = false;
  if (!result.ok) siteError = result.error;
  await refreshSiteState();
  renderSite();
}

async function submitOtherSite(event: Event): Promise<void> {
  event.preventDefault();
  if (otherBusy) return;

  const origin = parseSiteOrigin(siteUrlInput.value);
  if (!origin) {
    otherMessage = {
      text: 'Paste a full http(s) link, like https://example.com/watch.',
      tone: 'error',
    };
    renderOtherSite();
    siteUrlInput.focus();
    return;
  }
  if (isBuiltinSite(origin)) {
    otherMessage = {
      text: 'Netflix already works automatically — no need to enable it.',
      tone: 'info',
    };
    renderOtherSite();
    return;
  }

  otherBusy = true;
  otherMessage = null;
  renderOtherSite();

  const matchesCurrent =
    Boolean(siteOrigin) &&
    sitePermissionPattern(origin) === sitePermissionPattern(siteOrigin as string);
  const result = await enableSiteAccess(
    origin,
    matchesCurrent ? { tabId: siteTabId, tabOrigin: siteOrigin } : undefined,
  );

  otherBusy = false;
  if (!result.ok) {
    otherMessage = { text: result.error ?? 'Could not enable that site.', tone: 'error' };
  } else {
    otherMessage = {
      text: `Enabled for ${siteLabel(origin)}. Open or reload the site to use chat and sync.`,
      tone: 'info',
    };
    siteUrlInput.value = '';
    if (matchesCurrent) await refreshSiteState();
  }
  renderOtherSite();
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

siteToggle.addEventListener('click', () => {
  void toggleSiteAccess();
});

otherToggle.addEventListener('click', () => {
  const opening = otherForm.hidden;
  otherForm.hidden = !opening;
  otherToggle.setAttribute('aria-expanded', String(opening));
  otherToggle.textContent = opening ? 'Hide site link' : 'Enable a different site…';
  if (opening) siteUrlInput.focus();
});

otherForm.addEventListener('submit', (event) => {
  void submitOtherSite(event);
});

async function bootSiteView(): Promise<void> {
  try {
    await reconcileEmbeddedPlayerLinks();
  } catch {
    // Never block the popup if stale-link cleanup fails.
  }
  await refreshSiteState();
}

connectPort();
renderVersion();
render();
renderSite();
void bootSiteView();
