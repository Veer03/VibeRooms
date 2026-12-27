import { NetflixOverlay } from '../overlay';
import { chromeOverlaySizeStore } from '../overlaySize';
import {
  PORT_NAME,
  type ExtensionPublicState,
  type PortClientMessage,
  type PortServerMessage,
} from '../protocol';
import { chromeRecentsStore } from '../recents';
import { NetflixSyncController } from '../syncController';
import { NetflixVideoWatcher } from '../videoFinder';

function main(): void {
  if (document.getElementById('viberooms-netflix-overlay')) return;

  let port: chrome.runtime.Port | null = null;
  let reconnectTimer: number | undefined;
  let destroyed = false;

  function send(message: PortClientMessage): void {
    if (!port) return;
    try {
      port.postMessage(message);
    } catch {
      // The port can close between checks during a service-worker restart.
    }
  }

  const overlay = new NetflixOverlay({
    recents: chromeRecentsStore(),
    sizeStore: chromeOverlaySizeStore(),
    onSendChat: (body) => send({ type: 'chat:send', body }),
  });

  const controller = new NetflixSyncController({
    onSendSync: (action, positionMs, playing) =>
      send({ type: 'sync:send', action, positionMs, playing }),
    onHint: (text) => overlay.setSyncHint(text),
  });

  let lastState: ExtensionPublicState | null = null;
  let lastSyncKey = '';
  let lastSessionKey = '';

  const watcher = new NetflixVideoWatcher((video) => {
    controller.attach(video);
    const sync = lastState?.latestSync;
    if (sync && lastState?.session) {
      controller.applyRemote(sync, lastState.clockOffsetMs);
    }
  });

  function handleState(state: ExtensionPublicState): void {
    lastState = state;
    overlay.setState(state);

    const sessionKey = state.session ? `${state.session.roomId}:${state.session.guestId}` : '';
    if (sessionKey !== lastSessionKey) {
      lastSessionKey = sessionKey;
      lastSyncKey = '';
    }

    controller.setActive(Boolean(state.session));
    if (!state.session || !state.latestSync) return;

    const sync = state.latestSync;
    const key = `${sync.at}:${sync.fromId}:${sync.action}:${sync.positionMs}:${sync.playing}`;
    if (key === lastSyncKey) return;
    lastSyncKey = key;
    controller.applyRemote(sync, state.clockOffsetMs);
  }

  function scheduleReconnect(): void {
    if (destroyed || reconnectTimer !== undefined) return;
    reconnectTimer = window.setTimeout(() => {
      reconnectTimer = undefined;
      connectPort();
    }, 1000);
  }

  function connectPort(): void {
    if (destroyed) return;
    try {
      port = chrome.runtime.connect({ name: PORT_NAME });
    } catch {
      port = null;
      scheduleReconnect();
      return;
    }
    port.onMessage.addListener((raw) => {
      const message = raw as PortServerMessage;
      if (message.type === 'state') handleState(message.state);
      else if (message.type === 'toast') overlay.showToast(message.text, message.kind);
    });
    port.onDisconnect.addListener(() => {
      port = null;
      scheduleReconnect();
    });
    send({ type: 'hello' });
  }

  function onUserGesture(): void {
    controller.retryBlocked();
  }

  overlay.mount();
  controller.start();
  watcher.start();
  document.addEventListener('pointerdown', onUserGesture, true);
  document.addEventListener('keydown', onUserGesture, true);
  connectPort();

  window.addEventListener('pagehide', () => {
    destroyed = true;
    if (reconnectTimer !== undefined) window.clearTimeout(reconnectTimer);
    watcher.stop();
    controller.destroy();
    overlay.destroy();
  });
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', main, { once: true });
} else {
  main();
}
