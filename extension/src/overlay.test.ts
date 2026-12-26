import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ChatMessage, RoomMember } from '@viberooms/shared';
import { NetflixOverlay } from './overlay';
import type { ExtensionPublicState } from './protocol';

const members: RoomMember[] = [
  { userId: 'guest-1', nickname: 'Veer', role: 'host', joinedAt: 1 },
  { userId: 'guest-2', nickname: 'Sam', role: 'member', joinedAt: 2 },
];

const session = {
  roomId: 'room-1',
  roomName: 'Cozy Corner',
  guestId: 'guest-1',
  nickname: 'Veer',
};

function makeState(overrides: Partial<ExtensionPublicState> = {}): ExtensionPublicState {
  return {
    connection: 'connected',
    serverUrl: 'http://localhost:4000',
    extensionVersion: '0.2.0',
    latestVersion: null,
    downloadUrl: null,
    clockOffsetMs: 0,
    session: null,
    pairing: false,
    error: null,
    messages: [],
    members: [],
    latestSync: null,
    ...overrides,
  };
}

function message(id: string, overrides: Partial<ChatMessage> = {}): ChatMessage {
  return {
    id,
    roomId: 'room-1',
    userId: 'guest-2',
    nickname: 'Sam',
    body: `message ${id}`,
    createdAt: 1_000,
    ...overrides,
  };
}

function inShadow<T extends Element>(overlay: NetflixOverlay, selector: string): T {
  const element = overlay.shadow.querySelector<T>(selector);
  if (!element) throw new Error(`Missing element: ${selector}`);
  return element;
}

function byText(overlay: NetflixOverlay, selector: string, text: string): HTMLElement {
  const matches = Array.from(overlay.shadow.querySelectorAll<HTMLElement>(selector)).filter(
    (element) => element.textContent?.trim() === text,
  );
  const element = matches[0];
  if (!element) throw new Error(`Missing ${selector} with text "${text}"`);
  return element;
}

describe('NetflixOverlay', () => {
  const overlays: NetflixOverlay[] = [];
  let sendChat: ReturnType<typeof vi.fn<(body: string) => void>>;

  beforeEach(() => {
    sendChat = vi.fn<(body: string) => void>();
  });

  afterEach(() => {
    for (const overlay of overlays.splice(0)) overlay.destroy();
    document.body.innerHTML = '';
    vi.useRealTimers();
  });

  function createOverlay(initialRecents: string[] = []) {
    let recents = [...initialRecents];
    const recentsStore = {
      load: vi.fn(async () => [...recents]),
      save: vi.fn((list: string[]) => {
        recents = [...list];
      }),
    };
    const overlay = new NetflixOverlay({ onSendChat: sendChat, recents: recentsStore });
    overlays.push(overlay);
    overlay.mount();
    return { overlay, recentsStore, getRecents: () => recents };
  }

  it('mounts a Shadow DOM layer with Netflix styling and pairing guidance when unpaired', () => {
    const { overlay } = createOverlay();
    expect(overlay.host.shadowRoot).toBe(overlay.shadow);
    expect(overlay.host.id).toBe('viberooms-netflix-overlay');
    expect(overlay.host.style.position).toBe('fixed');
    expect(overlay.host.style.zIndex).toBe('2147483647');
    expect(overlay.host.style.pointerEvents).toBe('none');
    expect(overlay.host.parentElement).toBe(document.body);

    const style = inShadow<HTMLStyleElement>(overlay, 'style');
    expect(style.textContent).toContain('#141414');
    expect(style.textContent).toContain('#e50914');
    expect(style.textContent).toContain(':host');

    const launcher = inShadow<HTMLButtonElement>(overlay, '.vr-launcher');
    expect(launcher.hidden).toBe(false);
    expect(launcher.getAttribute('aria-expanded')).toBe('false');
    expect(launcher.textContent).toContain('Netflix night');

    const pairing = inShadow<HTMLElement>(overlay, '.vr-pairing');
    const paired = inShadow<HTMLElement>(overlay, '.vr-paired');
    const pairingStatus = inShadow<HTMLElement>(overlay, '.vr-pairing-status');
    const input = inShadow<HTMLInputElement>(overlay, '.vr-input');

    overlay.setState(makeState());
    expect(pairing.hidden).toBe(false);
    expect(paired.hidden).toBe(true);
    expect(pairingStatus.textContent).toBe('Waiting for a pairing code.');
    expect(pairingStatus.classList.contains('is-error')).toBe(false);
    expect(inShadow<HTMLElement>(overlay, '.vr-sub-text').textContent).toBe('Private rooms only');
    expect(input.disabled).toBe(true);

    overlay.setState(makeState({ pairing: true }));
    expect(pairingStatus.textContent).toBe('Pairing…');

    overlay.setState(makeState({ error: 'That pairing code is invalid or has expired' }));
    expect(pairingStatus.textContent).toBe('That pairing code is invalid or has expired');
    expect(pairingStatus.classList.contains('is-error')).toBe(true);

    overlay.setState(makeState({ connection: 'connecting', error: 'old' }));
    expect(pairingStatus.textContent).toBe('Connecting to VibeRooms…');
    expect(pairingStatus.classList.contains('is-error')).toBe(false);
  });

  it('auto-opens once when a session becomes available and enables chat', () => {
    const { overlay } = createOverlay();
    const panel = inShadow<HTMLElement>(overlay, '.vr-panel');
    const launcher = inShadow<HTMLButtonElement>(overlay, '.vr-launcher');
    const input = inShadow<HTMLInputElement>(overlay, '.vr-input');
    const emojiBtn = inShadow<HTMLButtonElement>(overlay, '.vr-emoji-trigger');
    const sendBtn = inShadow<HTMLButtonElement>(overlay, '.vr-send');
    const focusSpy = vi.spyOn(input, 'focus');

    expect(panel.hidden).toBe(true);

    overlay.setState(makeState({ session, members }));
    expect(panel.hidden).toBe(false);
    expect(launcher.hidden).toBe(true);
    expect(launcher.getAttribute('aria-expanded')).toBe('true');
    expect(inShadow<HTMLElement>(overlay, '.vr-pairing').hidden).toBe(true);
    expect(inShadow<HTMLElement>(overlay, '.vr-paired').hidden).toBe(false);
    expect(inShadow<HTMLElement>(overlay, '.vr-sub-text').textContent).toBe(
      'Cozy Corner · 2 in room',
    );
    expect(inShadow<HTMLElement>(overlay, '.vr-sync-line').textContent).toContain(
      'Playback sync ready',
    );
    expect(input.disabled).toBe(false);
    expect(emojiBtn.disabled).toBe(false);
    expect(sendBtn.disabled).toBe(false);
    expect(input.placeholder).toBe('Message the room…');
    // Auto-open does not steal focus from the page.
    expect(focusSpy).not.toHaveBeenCalled();

    // Collapse the panel; re-rendering the same session must not reopen it.
    const collapseBtn = inShadow<HTMLButtonElement>(overlay, 'button[aria-label="Collapse chat"]');
    collapseBtn.click();
    expect(panel.hidden).toBe(true);
    expect(launcher.hidden).toBe(false);
    overlay.setState(makeState({ session, members }));
    expect(panel.hidden).toBe(true);

    // Opening from the launcher focuses the input and marks it expanded.
    launcher.click();
    expect(panel.hidden).toBe(false);
    expect(launcher.getAttribute('aria-expanded')).toBe('true');
    expect(focusSpy).toHaveBeenCalledWith({ preventScroll: true });

    // Connection and sync states are reflected in the overlay copy.
    overlay.setState(
      makeState({
        session,
        members,
        connection: 'connecting',
      }),
    );
    expect(inShadow<HTMLElement>(overlay, '.vr-sync-line').textContent).toContain(
      'Reconnecting to VibeRooms…',
    );
    expect(input.disabled).toBe(true);
    expect(input.placeholder).toBe('Reconnecting…');

    overlay.setState(makeState({ session, members, connection: 'disconnected' }));
    expect(inShadow<HTMLElement>(overlay, '.vr-sync-line').textContent).toContain(
      'Offline — chat and sync will resume',
    );

    overlay.setState(
      makeState({
        session,
        members,
        latestSync: {
          roomId: 'room-1',
          fromId: 'guest-2',
          fromNickname: 'Sam',
          action: 'play',
          positionMs: 1_000,
          playing: true,
          at: 5_000,
        },
      }),
    );
    expect(inShadow<HTMLElement>(overlay, '.vr-sync-line').textContent).toContain(
      'Playback sync active',
    );

    // Losing the session closes the paired view and re-enables pairing guidance.
    overlay.setState(makeState());
    expect(inShadow<HTMLElement>(overlay, '.vr-paired').hidden).toBe(true);
    expect(inShadow<HTMLElement>(overlay, '.vr-pairing').hidden).toBe(false);
    expect(input.disabled).toBe(true);
  });

  it('renders chat messages safely and submits trimmed non-empty messages', () => {
    const { overlay } = createOverlay();
    overlay.setState(
      makeState({
        session,
        members,
        messages: [
          message('m1', { body: '<img src=x onerror=alert(1)>' }),
          message('m2', { body: 'Joined the room', system: true, nickname: 'System' }),
          message('m3', { userId: 'guest-1', nickname: 'Veer', body: 'hey!' }),
        ],
      }),
    );

    const messagesEl = inShadow<HTMLElement>(overlay, '.vr-messages');
    expect(messagesEl.querySelector('img')).toBeNull();
    const bodies = Array.from(messagesEl.querySelectorAll('.vr-message-body')).map(
      (element) => element.textContent,
    );
    expect(bodies).toEqual(['<img src=x onerror=alert(1)>', 'hey!']);
    expect(messagesEl.querySelectorAll('.vr-message--system')).toHaveLength(1);
    expect(messagesEl.querySelectorAll('.vr-message--own')).toHaveLength(1);

    const input = inShadow<HTMLInputElement>(overlay, '.vr-input');
    const form = inShadow<HTMLFormElement>(overlay, '.vr-form');

    input.value = '  hello room  ';
    form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    expect(sendChat).toHaveBeenCalledTimes(1);
    expect(sendChat).toHaveBeenCalledWith('hello room');
    expect(input.value).toBe('');

    input.value = '   ';
    form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    expect(sendChat).toHaveBeenCalledTimes(1);

    overlay.setState(makeState({ session, members, connection: 'disconnected' }));
    input.value = 'offline message';
    form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    expect(sendChat).toHaveBeenCalledTimes(1);
  });

  it('renders the empty state and shows an unread badge for messages that arrive while collapsed', () => {
    const { overlay } = createOverlay();
    overlay.setState(
      makeState({
        session,
        members,
        messages: [message('m1', { userId: 'guest-1', nickname: 'Veer', body: 'first' })],
      }),
    );
    const messagesEl = inShadow<HTMLElement>(overlay, '.vr-messages');
    const badge = inShadow<HTMLElement>(overlay, '.vr-badge');
    const launcher = inShadow<HTMLButtonElement>(overlay, '.vr-launcher');
    const collapseBtn = inShadow<HTMLButtonElement>(overlay, 'button[aria-label="Collapse chat"]');

    // Initial snapshot is not counted as unread.
    expect(badge.hidden).toBe(true);

    collapseBtn.click();
    // Another member and a system line arrive while collapsed; own message and system don't count.
    overlay.setState(
      makeState({
        session,
        members,
        messages: [
          message('m1', { userId: 'guest-1', nickname: 'Veer', body: 'first' }),
          message('m2', { body: 'second' }),
          message('m3', { userId: 'guest-1', nickname: 'Veer', body: 'mine' }),
          message('m4', { body: 'Sam left the room', system: true, nickname: 'System' }),
        ],
      }),
    );
    expect(badge.hidden).toBe(false);
    expect(badge.textContent).toBe('1');
    expect(launcher.getAttribute('aria-label')).toBe('Open Netflix night chat (1 unread)');

    overlay.setState(
      makeState({
        session,
        members,
        messages: [
          message('m1', { userId: 'guest-1', nickname: 'Veer', body: 'first' }),
          message('m2', { body: 'second' }),
          message('m3', { userId: 'guest-1', nickname: 'Veer', body: 'mine' }),
          message('m4', { body: 'Sam left the room', system: true, nickname: 'System' }),
          message('m5', { body: 'third' }),
        ],
      }),
    );
    expect(badge.textContent).toBe('2');

    // Opening clears the badge and focuses the composer.
    launcher.click();
    expect(badge.hidden).toBe(true);
    expect(launcher.getAttribute('aria-label')).toBe('Open Netflix night chat');

    // Messages that arrive while the panel is open do not raise the badge.
    overlay.setState(
      makeState({
        session,
        members,
        messages: [
          message('m1', { userId: 'guest-1', nickname: 'Veer', body: 'first' }),
          message('m2', { body: 'second' }),
          message('m5', { body: 'third' }),
          message('m6', { body: 'while open' }),
        ],
      }),
    );
    expect(badge.hidden).toBe(true);

    // Collapse again and pile on ten new messages: the badge caps at 9+.
    collapseBtn.click();
    const many = Array.from({ length: 10 }, (_, index) => message(`x${index}`, { body: `x${index}` }));
    overlay.setState(
      makeState({
        session,
        members,
        messages: [message('m1', { body: 'seed' }), ...many],
      }),
    );
    expect(badge.hidden).toBe(false);
    expect(badge.textContent).toBe('9+');
    expect(launcher.getAttribute('aria-label')).toBe('Open Netflix night chat (10 unread)');

    // Empty state copy.
    const fresh = createOverlay().overlay;
    fresh.setState(makeState({ session, members, messages: [] }));
    expect(inShadow<HTMLElement>(fresh, '.vr-messages').textContent).toContain(
      'No messages yet. Say hi 👋',
    );

    // A different paired session resets the badge and message history.
    overlay.setState(
      makeState({
        session: { ...session, guestId: 'guest-2', nickname: 'Sam' },
        members,
        messages: [],
      }),
    );
    expect(inShadow<HTMLElement>(overlay, '.vr-badge').hidden).toBe(true);
  });

  it('inserts emoji at the cursor, persists recents, switches categories, and closes on Escape/outside click', async () => {
    const { overlay, recentsStore, getRecents } = createOverlay(['🔥']);
    overlay.setState(makeState({ session, members }));
    // Let the initial recents load resolve.
    await Promise.resolve();
    await Promise.resolve();

    const emojiBtn = inShadow<HTMLButtonElement>(overlay, '.vr-emoji-trigger');
    const picker = inShadow<HTMLElement>(overlay, '.vr-emoji-picker');
    const panel = inShadow<HTMLElement>(overlay, '.vr-emoji-panel');
    const input = inShadow<HTMLInputElement>(overlay, '.vr-input');

    expect(picker.hidden).toBe(true);
    emojiBtn.click();
    expect(picker.hidden).toBe(false);
    expect(emojiBtn.getAttribute('aria-expanded')).toBe('true');

    // Recent emojis render in their own labelled section.
    const recent = inShadow<HTMLElement>(overlay, '.vr-emoji-recent');
    expect(recent.hidden).toBe(false);
    expect(recent.textContent).toContain('Recent');
    const recentFire = recent.querySelector<HTMLButtonElement>('button[aria-label="Insert 🔥"]');
    expect(recentFire).not.toBeNull();

    // Insert at a mid-string cursor.
    input.value = 'hi there';
    input.setSelectionRange(3, 3);
    const focusSpy = vi.spyOn(input, 'focus');
    const grin = panel.querySelector<HTMLButtonElement>('button[aria-label="Insert 😂"]');
    expect(grin).not.toBeNull();
    grin!.click();
    expect(input.value).toBe('hi 😂there');
    expect(input.selectionStart).toBe(5);
    expect(input.selectionEnd).toBe(5);
    expect(focusSpy).toHaveBeenCalledWith({ preventScroll: true });
    expect(recentsStore.save).toHaveBeenCalledWith(['😂', '🔥']);
    expect(getRecents()).toEqual(['😂', '🔥']);
    expect(picker.hidden).toBe(false);

    // The freshly picked emoji appears first in recents.
    const recentButtons = Array.from(
      inShadow<HTMLElement>(overlay, '.vr-emoji-recent').querySelectorAll('button'),
    );
    expect(recentButtons[0]?.textContent).toBe('😂');

    // Switching category changes the main grid but keeps recents visible.
    byText(overlay, '.vr-emoji-tab', 'Hearts').click();
    expect(byText(overlay, '.vr-emoji-tab', 'Hearts').getAttribute('aria-selected')).toBe('true');
    expect(panel.getAttribute('aria-label')).toBe('Hearts');
    expect(panel.querySelector('button[aria-label="Insert ❤️"]')).not.toBeNull();
    expect(panel.querySelector('button[aria-label="Insert 😂"]')).toBeNull();
    expect(
      inShadow<HTMLElement>(overlay, '.vr-emoji-recent').querySelector(
        'button[aria-label="Insert 😂"]',
      ),
    ).not.toBeNull();

    // Escape closes the picker.
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(picker.hidden).toBe(true);
    expect(emojiBtn.getAttribute('aria-expanded')).toBe('false');

    // Reopen, then a pointerdown inside the picker keeps it open.
    emojiBtn.click();
    expect(picker.hidden).toBe(false);
    const insideEvent = new Event('pointerdown', { bubbles: true, composed: true });
    picker.dispatchEvent(insideEvent);
    expect(picker.hidden).toBe(false);

    // A pointerdown outside closes it.
    document.body.dispatchEvent(new Event('pointerdown', { bubbles: true, composed: true }));
    expect(picker.hidden).toBe(true);

    // Reopen, then collapse the panel: the picker resets too.
    emojiBtn.click();
    inShadow<HTMLButtonElement>(overlay, 'button[aria-label="Collapse chat"]').click();
    expect(picker.hidden).toBe(true);
    inShadow<HTMLButtonElement>(overlay, '.vr-launcher').click();
    expect(picker.hidden).toBe(true);
    expect(emojiBtn.getAttribute('aria-expanded')).toBe('false');
  });

  it('shows sync hints and timed toasts with error styling', () => {
    vi.useFakeTimers();
    const { overlay } = createOverlay();
    overlay.setState(makeState({ session, members }));

    const hint = inShadow<HTMLElement>(overlay, '.vr-sync-hint');
    expect(hint.hidden).toBe(true);
    overlay.setSyncHint('Press play on the Netflix player to rejoin room sync.');
    expect(hint.hidden).toBe(false);
    expect(hint.textContent).toBe('Press play on the Netflix player to rejoin room sync.');
    overlay.setSyncHint(null);
    expect(hint.hidden).toBe(true);
    overlay.setSyncHint('   ');
    expect(hint.hidden).toBe(true);

    const toast = inShadow<HTMLElement>(overlay, '.vr-toast');
    expect(toast.hidden).toBe(true);
    overlay.showToast('Could not send message', 'error');
    expect(toast.hidden).toBe(false);
    expect(toast.textContent).toBe('Could not send message');
    expect(toast.classList.contains('is-error')).toBe(true);
    expect(toast.getAttribute('role')).toBe('alert');

    vi.advanceTimersByTime(4_999);
    expect(toast.hidden).toBe(false);
    vi.advanceTimersByTime(1);
    expect(toast.hidden).toBe(true);
  });

  it('reparents the host into the fullscreen element and back', () => {
    const { overlay } = createOverlay();
    const fullscreenParent = document.createElement('div');
    document.body.appendChild(fullscreenParent);

    let fullscreenEl: Element | null = fullscreenParent;
    Object.defineProperty(document, 'fullscreenElement', {
      configurable: true,
      get: () => fullscreenEl,
    });
    try {
      document.dispatchEvent(new Event('fullscreenchange'));
      expect(overlay.host.parentElement).toBe(fullscreenParent);

      // When a video itself is fullscreen, the overlay attaches to its parent.
      const videoParent = document.createElement('div');
      const video = document.createElement('video');
      videoParent.appendChild(video);
      document.body.appendChild(videoParent);
      fullscreenEl = video;
      document.dispatchEvent(new Event('fullscreenchange'));
      expect(overlay.host.parentElement).toBe(videoParent);

      fullscreenEl = null;
      document.dispatchEvent(new Event('fullscreenchange'));
      expect(overlay.host.parentElement).toBe(document.body);
    } finally {
      delete (document as unknown as { fullscreenElement?: unknown }).fullscreenElement;
    }
  });
});
