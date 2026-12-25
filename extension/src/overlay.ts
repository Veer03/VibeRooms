import { EMOJI_CATEGORIES, addRecentEmoji } from '@viberooms/shared';
import type { ChatMessage } from '@viberooms/shared';
import { OVERLAY_STYLES } from './overlayStyles';
import type { ExtensionPublicState } from './protocol';
import type { RecentsStore } from './recents';

export type OverlayCallbacks = {
  onSendChat: (body: string) => void;
  recents: RecentsStore;
};

function createEl<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className?: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text !== undefined) element.textContent = text;
  return element;
}

function nameColor(nickname: string): string {
  let hash = 0;
  for (let index = 0; index < nickname.length; index += 1) {
    hash = (hash * 31 + nickname.charCodeAt(index)) % 360;
  }
  return `hsl(${hash} 70% 72%)`;
}

/**
 * Netflix-styled chat + emoji overlay rendered inside a Shadow DOM so Netflix
 * styles cannot leak in and our styles cannot affect the page.
 */
export class NetflixOverlay {
  readonly host: HTMLElement;
  readonly shadow: ShadowRoot;

  private readonly callbacks: OverlayCallbacks;
  private layer!: HTMLDivElement;
  private launcher!: HTMLButtonElement;
  private badge!: HTMLSpanElement;
  private panel!: HTMLElement;
  private headerDot!: HTMLSpanElement;
  private headerSubText!: HTMLSpanElement;
  private pairingSection!: HTMLDivElement;
  private pairingStatus!: HTMLParagraphElement;
  private pairedSection!: HTMLDivElement;
  private syncLineText!: HTMLSpanElement;
  private messagesEl!: HTMLDivElement;
  private toastEl!: HTMLDivElement;
  private syncHintEl!: HTMLDivElement;
  private emojiPicker!: HTMLDivElement;
  private emojiRecentEl!: HTMLDivElement;
  private emojiTabsEl!: HTMLDivElement;
  private emojiPanelEl!: HTMLDivElement;
  private formEl!: HTMLFormElement;
  private inputEl!: HTMLInputElement;
  private emojiBtn!: HTMLButtonElement;
  private sendBtn!: HTMLButtonElement;

  private mounted = false;
  private openFlag = false;
  private lastState: ExtensionPublicState | null = null;
  private sessionKey: string | null = null;
  private sessionHasSnapshot = false;
  private knownIds = new Set<string>();
  private messagesSig = '';
  private unread = 0;
  private autoOpened = false;

  private recentEmojis: string[] = [];
  private emojiCategory = EMOJI_CATEGORIES[0]!.id;
  private pickerOpen = false;
  private toastTimer: number | undefined;

  constructor(callbacks: OverlayCallbacks, host?: HTMLElement) {
    this.callbacks = callbacks;
    this.host = host ?? document.createElement('div');
    if (!this.host.id) this.host.id = 'viberooms-netflix-overlay';
    this.host.setAttribute('data-viberooms', 'netflix-sync');
    Object.assign(this.host.style, {
      position: 'fixed',
      inset: '0',
      zIndex: '2147483647',
      pointerEvents: 'none',
      display: 'block',
      colorScheme: 'dark',
    });
    this.shadow = this.host.shadowRoot ?? this.host.attachShadow({ mode: 'open' });
    this.buildDom();
  }

  mount(): void {
    if (this.mounted) return;
    this.mounted = true;
    this.reparentForFullscreen();
    document.addEventListener('fullscreenchange', this.onFullscreenChange);
    document.addEventListener('webkitfullscreenchange', this.onFullscreenChange);
    document.addEventListener('pointerdown', this.onDocPointerDown, true);
    document.addEventListener('keydown', this.onDocKeyDown, true);
    void this.callbacks.recents.load().then((list) => {
      if (!this.mounted) return;
      this.recentEmojis = list;
      if (this.pickerOpen) this.renderEmojiPicker();
    });
  }

  destroy(): void {
    if (!this.mounted) return;
    this.mounted = false;
    document.removeEventListener('fullscreenchange', this.onFullscreenChange);
    document.removeEventListener('webkitfullscreenchange', this.onFullscreenChange);
    document.removeEventListener('pointerdown', this.onDocPointerDown, true);
    document.removeEventListener('keydown', this.onDocKeyDown, true);
    window.clearTimeout(this.toastTimer);
    this.host.remove();
  }

  isOpen(): boolean {
    return this.openFlag;
  }

  open(focus = true): void {
    this.openFlag = true;
    this.panel.hidden = false;
    this.launcher.hidden = true;
    this.launcher.setAttribute('aria-expanded', 'true');
    this.unread = 0;
    this.updateBadge();
    this.scrollToBottom();
    if (focus && this.lastState?.session && this.lastState.connection === 'connected') {
      this.inputEl.focus({ preventScroll: true });
    }
  }

  close(): void {
    this.openFlag = false;
    this.panel.hidden = true;
    this.launcher.hidden = false;
    this.launcher.setAttribute('aria-expanded', 'false');
    this.closePicker();
  }

  toggle(): void {
    if (this.openFlag) this.close();
    else this.open();
  }

  setState(state: ExtensionPublicState): void {
    this.lastState = state;
    const paired = Boolean(state.session);
    const sessionKey = state.session ? `${state.session.roomId}:${state.session.guestId}` : null;
    if (sessionKey !== this.sessionKey) {
      this.sessionKey = sessionKey;
      this.sessionHasSnapshot = false;
      this.knownIds = new Set();
      this.messagesSig = '';
      this.unread = 0;
      this.autoOpened = false;
      this.closePicker();
      this.updateBadge();
      this.messagesEl.replaceChildren();
    }

    // Keep pair instructions open if the user was reading them; otherwise only
    // auto-open once when a session becomes available.
    if (paired && !this.autoOpened) {
      this.autoOpened = true;
      if (!this.openFlag) this.open(false);
    }

    this.pairingSection.hidden = paired;
    this.pairedSection.hidden = !paired;
    this.headerDot.hidden = !paired;
    this.headerDot.dataset.status = state.connection;

    if (paired && state.session) {
      this.headerSubText.textContent = `${state.session.roomName} · ${state.members.length} in room`;
      this.syncLineText.textContent =
        state.connection === 'connected'
          ? state.latestSync
            ? 'Playback sync active'
            : 'Playback sync ready'
          : state.connection === 'connecting'
            ? 'Reconnecting to VibeRooms…'
            : 'Offline — chat and sync will resume';
    } else {
      this.headerSubText.textContent = 'Private rooms only';
      this.syncLineText.textContent = 'Playback sync ready';
      let status = 'Waiting for a pairing code.';
      let isError = false;
      if (state.pairing) {
        status = 'Pairing…';
      } else if (state.connection !== 'connected') {
        status = 'Connecting to VibeRooms…';
      } else if (state.error) {
        status = state.error;
        isError = true;
      }
      this.pairingStatus.textContent = status;
      this.pairingStatus.classList.toggle('is-error', isError);
    }

    const canChat = paired && state.connection === 'connected';
    this.inputEl.disabled = !canChat;
    this.emojiBtn.disabled = !canChat;
    this.sendBtn.disabled = !canChat;
    this.inputEl.placeholder = canChat ? 'Message the room…' : 'Reconnecting…';
    if (!canChat) this.closePicker();

    if (paired && state.session) {
      this.applyMessages(state.messages, state.session.guestId);
    }
  }

  showToast(text: string, kind: 'info' | 'error' = 'info'): void {
    window.clearTimeout(this.toastTimer);
    this.toastEl.textContent = text;
    this.toastEl.classList.toggle('is-error', kind === 'error');
    this.toastEl.setAttribute('role', kind === 'error' ? 'alert' : 'status');
    this.toastEl.hidden = false;
    this.toastTimer = window.setTimeout(() => {
      this.toastEl.hidden = true;
    }, 5000);
  }

  setSyncHint(text: string | null): void {
    const hint = text?.trim() ?? '';
    this.syncHintEl.textContent = hint;
    this.syncHintEl.hidden = hint.length === 0;
  }

  private buildDom(): void {
    this.shadow.replaceChildren();
    const style = document.createElement('style');
    style.textContent = OVERLAY_STYLES;
    this.shadow.appendChild(style);

    this.layer = createEl('div', 'vr-layer');

    this.launcher = createEl('button', 'vr-launcher');
    this.launcher.type = 'button';
    this.launcher.setAttribute('aria-label', 'Open Netflix night chat');
    this.launcher.setAttribute('aria-expanded', 'false');
    this.launcher.addEventListener('click', () => this.open());
    const launcherLogo = createEl('span', 'vr-logo', 'N');
    launcherLogo.setAttribute('aria-hidden', 'true');
    const launcherLabel = createEl('span', 'vr-launcher-label', 'Netflix night');
    this.badge = createEl('span', 'vr-badge');
    this.badge.hidden = true;
    this.launcher.append(launcherLogo, launcherLabel, this.badge);

    this.panel = createEl('section', 'vr-panel');
    this.panel.setAttribute('role', 'region');
    this.panel.setAttribute('aria-label', 'Netflix night chat');
    this.panel.hidden = true;

    const header = createEl('header', 'vr-header');
    const headerLogo = createEl('span', 'vr-logo', 'N');
    headerLogo.setAttribute('aria-hidden', 'true');
    const headerText = createEl('div', 'vr-header-text');
    const title = createEl('h2', 'vr-title', 'Netflix night');
    const sub = createEl('p', 'vr-sub');
    this.headerDot = createEl('span', 'vr-dot');
    this.headerDot.setAttribute('aria-hidden', 'true');
    this.headerSubText = createEl('span', 'vr-sub-text');
    sub.append(this.headerDot, this.headerSubText);
    headerText.append(title, sub);
    const collapseBtn = createEl('button', 'vr-icon-btn', '–');
    collapseBtn.type = 'button';
    collapseBtn.setAttribute('aria-label', 'Collapse chat');
    collapseBtn.addEventListener('click', () => this.close());
    header.append(headerLogo, headerText, collapseBtn);

    this.pairingSection = createEl('div', 'vr-pairing');
    const pairingTitle = createEl('h3', 'vr-pairing-title', 'Watch together on Netflix');
    const pairingText = createEl(
      'p',
      undefined,
      'Open the Netflix Sync extension from your toolbar and enter the code from your private VibeRooms room. Voice stays in the VibeRooms tab.',
    );
    const pairingText2 = createEl(
      'p',
      undefined,
      'Your VibeRooms tab can stay closed once paired — chat lives right here.',
    );
    this.pairingStatus = createEl('p', 'vr-pairing-status', 'Connecting to VibeRooms…');
    this.pairingSection.append(pairingTitle, pairingText, pairingText2, this.pairingStatus);

    this.pairedSection = createEl('div', 'vr-paired');
    this.pairedSection.hidden = true;

    const syncLine = createEl('div', 'vr-sync-line');
    const syncDot = createEl('span', 'vr-dot');
    syncDot.setAttribute('aria-hidden', 'true');
    this.syncLineText = createEl('span', undefined, 'Playback sync ready');
    syncLine.append(syncDot, this.syncLineText);

    this.messagesEl = createEl('div', 'vr-messages');
    this.messagesEl.setAttribute('role', 'log');
    this.messagesEl.setAttribute('aria-live', 'polite');
    this.messagesEl.setAttribute('aria-label', 'Room chat');
    this.messagesEl.tabIndex = 0;

    this.toastEl = createEl('div', 'vr-toast');
    this.toastEl.setAttribute('role', 'status');
    this.toastEl.hidden = true;

    this.syncHintEl = createEl('div', 'vr-sync-hint');
    this.syncHintEl.hidden = true;

    this.emojiPicker = createEl('div', 'vr-emoji-picker');
    this.emojiPicker.setAttribute('role', 'dialog');
    this.emojiPicker.setAttribute('aria-label', 'Emoji picker');
    this.emojiPicker.hidden = true;
    this.emojiRecentEl = createEl('div', 'vr-emoji-recent');
    this.emojiTabsEl = createEl('div', 'vr-emoji-tabs');
    this.emojiTabsEl.setAttribute('role', 'tablist');
    this.emojiTabsEl.setAttribute('aria-label', 'Emoji categories');
    this.emojiPanelEl = createEl('div', 'vr-emoji-panel');
    this.emojiPanelEl.setAttribute('role', 'tabpanel');
    this.emojiPicker.append(this.emojiRecentEl, this.emojiTabsEl, this.emojiPanelEl);

    this.formEl = createEl('form', 'vr-form');
    this.inputEl = createEl('input', 'vr-input');
    this.inputEl.type = 'text';
    this.inputEl.maxLength = 500;
    this.inputEl.placeholder = 'Message the room…';
    this.inputEl.autocomplete = 'off';
    this.inputEl.setAttribute('aria-label', 'Chat message');
    this.inputEl.disabled = true;
    this.emojiBtn = createEl('button', 'vr-emoji-trigger', '☺');
    this.emojiBtn.type = 'button';
    this.emojiBtn.setAttribute('aria-label', 'Add emoji');
    this.emojiBtn.title = 'Add emoji';
    this.emojiBtn.disabled = true;
    this.emojiBtn.setAttribute('aria-expanded', 'false');
    this.emojiBtn.addEventListener('click', () => this.togglePicker());
    this.sendBtn = createEl('button', 'vr-send', 'Send');
    this.sendBtn.type = 'submit';
    this.sendBtn.setAttribute('aria-label', 'Send message');
    this.sendBtn.disabled = true;
    this.formEl.append(this.inputEl, this.emojiBtn, this.sendBtn);
    this.formEl.addEventListener('submit', (event) => {
      event.preventDefault();
      this.submitChat();
    });

    this.pairedSection.append(
      syncLine,
      this.messagesEl,
      this.toastEl,
      this.syncHintEl,
      this.emojiPicker,
      this.formEl,
    );
    this.panel.append(header, this.pairingSection, this.pairedSection);
    this.layer.append(this.launcher, this.panel);
    this.shadow.appendChild(this.layer);

    this.renderEmojiPicker();
    this.updateBadge();
  }

  private applyMessages(messages: ChatMessage[], ownGuestId: string): void {
    const sig = messages.map((message) => message.id).join('|');
    if (!this.sessionHasSnapshot) {
      this.sessionHasSnapshot = true;
      this.knownIds = new Set(messages.map((message) => message.id));
      this.messagesSig = sig;
      this.renderMessages(messages, ownGuestId);
      this.scrollToBottom();
      return;
    }
    if (sig === this.messagesSig) return;

    let addedUnread = 0;
    for (const message of messages) {
      if (this.knownIds.has(message.id)) continue;
      this.knownIds.add(message.id);
      if (!this.openFlag && message.userId !== ownGuestId && !message.system) {
        addedUnread += 1;
      }
    }
    this.messagesSig = sig;
    if (addedUnread > 0) {
      this.unread += addedUnread;
      this.updateBadge();
    }
    this.renderMessages(messages, ownGuestId);
    if (this.openFlag) this.scrollToBottom();
  }

  private renderMessages(messages: ChatMessage[], ownGuestId: string): void {
    const fragment = document.createDocumentFragment();
    if (messages.length === 0) {
      fragment.appendChild(createEl('p', 'vr-empty', 'No messages yet. Say hi 👋'));
    } else {
      for (const message of messages) {
        if (message.system) {
          const system = createEl('div', 'vr-message vr-message--system');
          system.textContent = message.body;
          fragment.appendChild(system);
          continue;
        }
        const row = createEl('div', 'vr-message');
        if (message.userId === ownGuestId) row.classList.add('vr-message--own');
        const meta = createEl('span', 'vr-message-meta');
        meta.textContent = message.nickname;
        if (message.userId !== ownGuestId) meta.style.color = nameColor(message.nickname);
        const body = createEl('span', 'vr-message-body');
        body.textContent = message.body;
        row.append(meta, body);
        fragment.appendChild(row);
      }
    }
    this.messagesEl.replaceChildren(fragment);
  }

  private scrollToBottom(): void {
    this.messagesEl.scrollTop = this.messagesEl.scrollHeight;
  }

  private updateBadge(): void {
    const count = this.unread;
    this.badge.textContent = count > 9 ? '9+' : String(count);
    this.badge.hidden = count === 0;
    this.launcher.setAttribute(
      'aria-label',
      count > 0 ? `Open Netflix night chat (${count} unread)` : 'Open Netflix night chat',
    );
  }

  private submitChat(): void {
    const state = this.lastState;
    if (!state?.session || state.connection !== 'connected') return;
    const body = this.inputEl.value.trim();
    if (!body) return;
    this.callbacks.onSendChat(body);
    this.inputEl.value = '';
    this.closePicker();
    this.inputEl.focus({ preventScroll: true });
  }

  private togglePicker(): void {
    if (this.pickerOpen) {
      this.closePicker();
      return;
    }
    if (this.emojiBtn.disabled) return;
    this.pickerOpen = true;
    this.emojiPicker.hidden = false;
    this.emojiBtn.setAttribute('aria-expanded', 'true');
    this.renderEmojiPicker();
  }

  private closePicker(): void {
    if (!this.pickerOpen) return;
    this.pickerOpen = false;
    this.emojiPicker.hidden = true;
    this.emojiBtn.setAttribute('aria-expanded', 'false');
  }

  private renderEmojiPicker(): void {
    this.emojiRecentEl.replaceChildren();
    this.emojiRecentEl.hidden = this.recentEmojis.length === 0;
    if (this.recentEmojis.length > 0) {
      this.emojiRecentEl.appendChild(createEl('p', 'vr-emoji-label', 'Recent'));
      this.emojiRecentEl.appendChild(this.buildEmojiGrid(this.recentEmojis));
    }

    this.emojiTabsEl.replaceChildren();
    for (const category of EMOJI_CATEGORIES) {
      const tab = createEl('button', 'vr-emoji-tab', category.label);
      tab.type = 'button';
      tab.setAttribute('role', 'tab');
      tab.setAttribute('aria-selected', String(category.id === this.emojiCategory));
      tab.addEventListener('click', () => {
        this.emojiCategory = category.id;
        this.renderEmojiPicker();
      });
      this.emojiTabsEl.appendChild(tab);
    }

    const active =
      EMOJI_CATEGORIES.find((category) => category.id === this.emojiCategory) ?? EMOJI_CATEGORIES[0]!;
    this.emojiPanelEl.setAttribute('aria-label', active.label);
    this.emojiPanelEl.replaceChildren(this.buildEmojiGrid(active.emojis));
  }

  private buildEmojiGrid(emojis: string[]): HTMLDivElement {
    const grid = createEl('div', 'vr-emoji-grid');
    for (const emoji of emojis) {
      const button = createEl('button', 'vr-emoji-btn', emoji);
      button.type = 'button';
      button.setAttribute('aria-label', `Insert ${emoji}`);
      button.title = emoji;
      button.addEventListener('click', () => this.pickEmoji(emoji));
      grid.appendChild(button);
    }
    return grid;
  }

  private pickEmoji(emoji: string): void {
    this.recentEmojis = addRecentEmoji(this.recentEmojis, emoji);
    this.callbacks.recents.save(this.recentEmojis);
    this.insertAtCursor(emoji);
    this.renderEmojiPicker();
  }

  private insertAtCursor(text: string): void {
    const input = this.inputEl;
    const value = input.value;
    const start = input.selectionStart ?? value.length;
    const end = input.selectionEnd ?? value.length;
    input.value = `${value.slice(0, start)}${text}${value.slice(end)}`;
    const caret = start + text.length;
    input.focus({ preventScroll: true });
    input.setSelectionRange(caret, caret);
  }

  private readonly onFullscreenChange = (): void => {
    this.reparentForFullscreen();
  };

  private reparentForFullscreen(): void {
    if (!this.mounted) return;
    const doc = document as Document & { webkitFullscreenElement?: Element | null };
    const fullscreen = doc.fullscreenElement ?? doc.webkitFullscreenElement ?? null;
    let target: Element | null;
    if (fullscreen && fullscreen.tagName !== 'VIDEO') {
      target = fullscreen;
    } else if (fullscreen && fullscreen.tagName === 'VIDEO') {
      target = fullscreen.parentElement;
    } else {
      target = document.body ?? document.documentElement;
    }
    if (!target) return;
    if (this.host.parentElement !== target) target.appendChild(this.host);
  }

  private readonly onDocPointerDown = (event: Event): void => {
    if (!this.pickerOpen) return;
    const path = typeof event.composedPath === 'function' ? event.composedPath() : [];
    if (path.includes(this.emojiPicker) || path.includes(this.emojiBtn)) return;
    this.closePicker();
  };

  private readonly onDocKeyDown = (event: KeyboardEvent): void => {
    if (event.key !== 'Escape' || !this.pickerOpen) return;
    event.preventDefault();
    event.stopPropagation();
    this.closePicker();
  };
}
