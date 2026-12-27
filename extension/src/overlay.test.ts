import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ChatMessage, RoomMember } from '@viberooms/shared';
import { NetflixOverlay } from './overlay';
import type { OverlaySize, OverlaySizeStore } from './overlaySize';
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
    extensionVersion: '0.3.0',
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

  function createOverlay(initialRecents: string[] = [], sizeStore?: OverlaySizeStore) {
    let recents = [...initialRecents];
    const recentsStore = {
      load: vi.fn(async () => [...recents]),
      save: vi.fn((list: string[]) => {
        recents = [...list];
      }),
    };
    const overlay = new NetflixOverlay({
      onSendChat: sendChat,
      recents: recentsStore,
      sizeStore,
    });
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
    expect(launcher.textContent).toContain('VibeRooms Sync');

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
    expect(launcher.getAttribute('aria-label')).toBe('Open VibeRooms Sync chat (1 unread)');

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
    expect(launcher.getAttribute('aria-label')).toBe('Open VibeRooms Sync chat');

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
    expect(launcher.getAttribute('aria-label')).toBe('Open VibeRooms Sync chat (10 unread)');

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

  it('uses the dark-tile brand mark and shows the room member count in the launcher chip', () => {
    const { overlay } = createOverlay();
    const launcherLogo = inShadow<SVGSVGElement>(overlay, '.vr-launcher .vr-logo svg');
    const headerLogo = inShadow<SVGSVGElement>(overlay, '.vr-header .vr-logo svg');
    expect(launcherLogo.getAttribute('viewBox')).toBe('0 0 48 48');
    expect(headerLogo.getAttribute('viewBox')).toBe('0 0 48 48');
    for (const logo of [launcherLogo, headerLogo]) {
      expect(logo.querySelector('path[stroke="#f4f0e3"]')).not.toBeNull();
      expect(logo.querySelector('path[fill="#f0774f"]')).not.toBeNull();
    }

    const chip = inShadow<HTMLElement>(overlay, '.vr-chip');
    const count = inShadow<HTMLElement>(overlay, '.vr-chip-count');
    expect(chip.hidden).toBe(true);
    expect(chip.querySelector('svg')).not.toBeNull();

    overlay.setState(makeState({ session, members }));
    expect(chip.hidden).toBe(false);
    expect(count.textContent).toBe('2');
    expect(chip.title).toBe('2 members in room');

    overlay.setState(makeState({ session, members: members.slice(0, 1) }));
    expect(count.textContent).toBe('1');
    expect(chip.title).toBe('1 member in room');

    overlay.setState(makeState());
    expect(chip.hidden).toBe(true);
  });

  it('groups consecutive bubbles, right-aligns own messages, and appends without replacing old nodes', () => {
    const { overlay } = createOverlay();
    const initial = [
      message('m1', { userId: 'guest-2', nickname: 'Sam', body: 'hi', createdAt: 1_000 }),
      message('m2', { userId: 'guest-2', nickname: 'Sam', body: 'there', createdAt: 2_000 }),
      message('m3', { userId: 'guest-1', nickname: 'Veer', body: 'hey', createdAt: 3_000 }),
      message('m4', { userId: 'guest-2', nickname: 'Sam', body: 'yo', createdAt: 4_000 }),
    ];
    overlay.setState(makeState({ session, members, messages: initial }));
    const messagesEl = inShadow<HTMLElement>(overlay, '.vr-messages');
    expect(messagesEl.querySelectorAll('.vr-message--own')).toHaveLength(1);
    expect(messagesEl.querySelectorAll('.vr-message--other')).toHaveLength(3);
    expect(messagesEl.querySelectorAll('.vr-message-meta')).toHaveLength(2);
    const rows = Array.from(messagesEl.querySelectorAll<HTMLElement>('.vr-message'));
    expect(rows[1]?.classList.contains('vr-message--cont')).toBe(true);
    expect(rows[1]?.querySelector('.vr-message-meta')).toBeNull();
    // Own messages never show the sender name.
    expect(rows[2]?.querySelector('.vr-message-meta')).toBeNull();

    const firstBody = messagesEl.querySelector('.vr-message-body');
    const m5 = message('m5', {
      userId: 'guest-2',
      nickname: 'Sam',
      body: 'again',
      createdAt: 5_000,
    });
    overlay.setState(makeState({ session, members, messages: [...initial, m5] }));
    expect(messagesEl.querySelector('.vr-message-body')).toBe(firstBody);
    const latestRow = messagesEl.querySelector<HTMLElement>('[data-message-id="m5"]');
    expect(latestRow?.classList.contains('vr-message--cont')).toBe(true);
    expect(latestRow?.querySelector('.vr-message-meta')).toBeNull();
    expect(messagesEl.querySelectorAll('.vr-message-meta')).toHaveLength(2);

    // A system line renders as a pill and breaks the sender grouping.
    const withSystem = [
      ...initial,
      m5,
      message('m6', {
        body: 'Sam left the room',
        system: true,
        nickname: 'System',
        createdAt: 6_000,
      }),
      message('m7', {
        userId: 'guest-2',
        nickname: 'Sam',
        body: 'back',
        createdAt: 7_000,
      }),
    ];
    overlay.setState(makeState({ session, members, messages: withSystem }));
    const pill = inShadow<HTMLElement>(overlay, '.vr-sys-pill');
    expect(pill.textContent).toBe('Sam left the room');
    const backRow = messagesEl.querySelector<HTMLElement>('[data-message-id="m7"]');
    expect(backRow?.classList.contains('vr-message--start')).toBe(true);
    expect(backRow?.querySelector('.vr-message-meta')?.textContent).toBe('Sam');
  });

  it('keeps the reader position and shows a jump pill when new messages arrive while scrolled up', () => {
    const { overlay } = createOverlay();
    const initial = [message('m1', { body: 'one' }), message('m2', { body: 'two' })];
    overlay.setState(makeState({ session, members, messages: initial }));
    const messagesEl = inShadow<HTMLElement>(overlay, '.vr-messages');
    const jump = inShadow<HTMLButtonElement>(overlay, '.vr-jump');
    let scrollTop = 0;
    Object.defineProperty(messagesEl, 'clientHeight', { configurable: true, get: () => 200 });
    Object.defineProperty(messagesEl, 'scrollHeight', {
      configurable: true,
      get: () => 360 + messagesEl.querySelectorAll('.vr-message').length * 40,
    });
    Object.defineProperty(messagesEl, 'scrollTop', {
      configurable: true,
      get: () => scrollTop,
      set: (value: number) => {
        scrollTop = value;
      },
    });

    // Scroll up to read history; a new message must not yank the viewport.
    scrollTop = 0;
    expect(jump.hidden).toBe(true);
    overlay.setState(
      makeState({ session, members, messages: [...initial, message('m3', { body: 'three' })] }),
    );
    expect(jump.hidden).toBe(false);
    expect(scrollTop).toBe(0);

    jump.click();
    expect(jump.hidden).toBe(true);
    expect(scrollTop).toBe(messagesEl.scrollHeight);

    // When already near the bottom, a new message keeps the chat pinned there.
    scrollTop = messagesEl.scrollHeight - 200 - 20;
    overlay.setState(
      makeState({
        session,
        members,
        messages: [...initial, message('m3', { body: 'three' }), message('m4', { body: 'four' })],
      }),
    );
    expect(jump.hidden).toBe(true);
    expect(scrollTop).toBe(messagesEl.scrollHeight);

    // Jump pill hides once the user scrolls back to the bottom.
    scrollTop = 0;
    overlay.setState(
      makeState({
        session,
        members,
        messages: [
          ...initial,
          message('m3', { body: 'three' }),
          message('m4', { body: 'four' }),
          message('m5', { body: 'five' }),
        ],
      }),
    );
    expect(jump.hidden).toBe(false);
    scrollTop = messagesEl.scrollHeight;
    messagesEl.dispatchEvent(new Event('scroll'));
    expect(jump.hidden).toBe(true);
  });

  it('shows a timed message peek while minimized for incoming and own messages', () => {
    vi.useFakeTimers();
    const { overlay } = createOverlay();
    const seed = [message('m1', { userId: 'guest-2', nickname: 'Sam', body: 'seed' })];
    overlay.setState(makeState({ session, members, messages: seed }));
    const collapseBtn = inShadow<HTMLButtonElement>(overlay, 'button[aria-label="Collapse chat"]');
    collapseBtn.click();

    const peek = inShadow<HTMLButtonElement>(overlay, '.vr-peek');
    const sender = inShadow<HTMLElement>(overlay, '.vr-peek-sender');
    const body = inShadow<HTMLElement>(overlay, '.vr-peek-body');
    const badge = inShadow<HTMLElement>(overlay, '.vr-badge');
    const panel = inShadow<HTMLElement>(overlay, '.vr-panel');
    expect(peek.hidden).toBe(true);

    const incoming = [
      ...seed,
      message('m2', {
        userId: 'guest-2',
        nickname: 'Sam',
        body: 'starting episode 3',
        createdAt: 2_000,
      }),
    ];
    overlay.setState(makeState({ session, members, messages: incoming }));
    expect(peek.hidden).toBe(false);
    expect(sender.textContent).toBe('Sam');
    expect(body.textContent).toBe('starting episode 3');
    expect(badge.textContent).toBe('1');
    vi.advanceTimersByTime(4_999);
    expect(peek.hidden).toBe(false);
    vi.advanceTimersByTime(1);
    expect(peek.hidden).toBe(true);

    // Own messages echoed back while minimized peek too, without raising unread.
    const withOwn = [
      ...incoming,
      message('m3', {
        userId: 'guest-1',
        nickname: 'Veer',
        body: 'my sent text',
        createdAt: 3_000,
      }),
    ];
    overlay.setState(makeState({ session, members, messages: withOwn }));
    expect(peek.hidden).toBe(false);
    expect(sender.textContent).toBe('You');
    expect(body.textContent).toBe('my sent text');
    expect(badge.textContent).toBe('1');

    peek.click();
    expect(panel.hidden).toBe(false);
    expect(peek.hidden).toBe(true);
    expect(badge.hidden).toBe(true);

    // Own message peek also auto-hides.
    collapseBtn.click();
    overlay.setState(
      makeState({
        session,
        members,
        messages: [
          ...withOwn,
          message('m4', {
            userId: 'guest-1',
            nickname: 'Veer',
            body: 'one more',
            createdAt: 4_000,
          }),
        ],
      }),
    );
    expect(peek.hidden).toBe(false);
    expect(sender.textContent).toBe('You');
    vi.advanceTimersByTime(5_000);
    expect(peek.hidden).toBe(true);
  });

  it('resizes the panel with a top-left drag, clamps to the viewport, persists, restores, and resets', async () => {
    let savedSize: OverlaySize | null = null;
    const sizeStore: OverlaySizeStore = {
      load: vi.fn(async () => (savedSize ? { ...savedSize } : null)),
      save: vi.fn((size: OverlaySize | null) => {
        savedSize = size ? { ...size } : null;
      }),
    };
    const { overlay } = createOverlay([], sizeStore);
    await Promise.resolve();
    await Promise.resolve();
    const panel = inShadow<HTMLElement>(overlay, '.vr-panel');
    const handle = inShadow<HTMLButtonElement>(overlay, '.vr-resize');

    handle.dispatchEvent(
      new MouseEvent('pointerdown', {
        bubbles: true,
        cancelable: true,
        button: 0,
        clientX: 500,
        clientY: 500,
      }),
    );
    window.dispatchEvent(new MouseEvent('pointermove', { clientX: 460, clientY: 470 }));
    expect(panel.style.width).toBe('380px');
    expect(panel.style.height).toBe('510px');
    expect(sizeStore.save).not.toHaveBeenCalled();
    window.dispatchEvent(new MouseEvent('pointerup'));
    expect(sizeStore.save).toHaveBeenCalledWith({ width: 380, height: 510 });
    expect(savedSize).toEqual({ width: 380, height: 510 });

    // Dragging far past the edges clamps to the viewport and minimum size.
    const maxWidth = window.innerWidth - 32;
    const maxHeight = window.innerHeight - 32;
    handle.dispatchEvent(
      new MouseEvent('pointerdown', {
        bubbles: true,
        cancelable: true,
        button: 0,
        clientX: 500,
        clientY: 500,
      }),
    );
    window.dispatchEvent(new MouseEvent('pointermove', { clientX: -2000, clientY: -2000 }));
    expect(panel.style.width).toBe(`${maxWidth}px`);
    expect(panel.style.height).toBe(`${maxHeight}px`);
    window.dispatchEvent(new MouseEvent('pointermove', { clientX: 5000, clientY: 5000 }));
    expect(panel.style.width).toBe('300px');
    expect(panel.style.height).toBe('340px');
    window.dispatchEvent(new MouseEvent('pointerup'));
    expect(savedSize).toEqual({ width: 300, height: 340 });

    // Double-clicking the handle resets to the CSS default and clears the saved size.
    handle.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, cancelable: true }));
    expect(panel.style.width).toBe('');
    expect(panel.style.height).toBe('');
    expect(savedSize).toBeNull();

    // A saved size (even an oversized one) is restored clamped on mount.
    savedSize = { width: 2000, height: 1000 };
    const second = createOverlay([], sizeStore).overlay;
    expect(panel.style.width).toBe('');
    await Promise.resolve();
    await Promise.resolve();
    const secondPanel = inShadow<HTMLElement>(second, '.vr-panel');
    expect(secondPanel.style.width).toBe(`${maxWidth}px`);
    expect(secondPanel.style.height).toBe(`${maxHeight}px`);
  });
});
