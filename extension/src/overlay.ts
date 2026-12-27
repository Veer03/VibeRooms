import { EMOJI_CATEGORIES, addRecentEmoji } from '@viberooms/shared';
import type { ChatMessage } from '@viberooms/shared';
import { OVERLAY_STYLES } from './overlayStyles';
import type { OverlaySize, OverlaySizeStore } from './overlaySize';
import type { ExtensionPublicState } from './protocol';
import type { RecentsStore } from './recents';

export type OverlayCallbacks = {
  onSendChat: (body: string) => void;
  recents: RecentsStore;
  /** Optional persisted panel size store (chrome.storage.local in the extension). */
  sizeStore?: OverlaySizeStore;
};

const DEFAULT_PANEL_WIDTH = 340;
const DEFAULT_PANEL_HEIGHT = 480;
const MIN_PANEL_WIDTH = 300;
const MIN_PANEL_HEIGHT = 340;
const VIEWPORT_MARGIN = 16;
const GROUP_GAP_MS = 5 * 60 * 1000;
const PEEK_DURATION_MS = 5_000;
const SVG_NS = 'http://www.w3.org/2000/svg';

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

function setText(element: HTMLElement, text: string): void {
  if (element.textContent !== text) element.textContent = text;
}

function nameColor(nickname: string): string {
  let hash = 0;
  for (let index = 0; index < nickname.length; index += 1) {
    hash = (hash * 31 + nickname.charCodeAt(index)) % 360;
  }
  return `hsl(${hash} 70% 72%)`;
}

/** VibeRooms arch + play mark (matches the dark-tile favicon/extension icon). */
function createBrandMark(): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 48 48');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('focusable', 'false');
  svg.setAttribute('aria-hidden', 'true');
  const arch = document.createElementNS(SVG_NS, 'path');
  arch.setAttribute('d', 'M12 40V23.5C12 16.6 17.2 11 24 11C30.8 11 36 16.6 36 23.5V40');
  arch.setAttribute('stroke', '#f4f0e3');
  arch.setAttribute('stroke-width', '3.6');
  arch.setAttribute('stroke-linecap', 'round');
  const play = document.createElementNS(SVG_NS, 'path');
  play.setAttribute('d', 'M21 20.6L30.6 27L21 33.4Z');
  play.setAttribute('fill', '#f0774f');
  play.setAttribute('stroke', '#f0774f');
  play.setAttribute('stroke-width', '2.6');
  play.setAttribute('stroke-linejoin', 'round');
  svg.append(arch, play);
  return svg;
}

function createBrandLogo(className = 'vr-logo'): HTMLSpanElement {
  const logo = createEl('span', className);
  logo.setAttribute('aria-hidden', 'true');
  logo.appendChild(createBrandMark());
  return logo;
}

function createPersonIcon(): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '2');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('focusable', 'false');
  svg.setAttribute('aria-hidden', 'true');
  const head = document.createElementNS(SVG_NS, 'circle');
  head.setAttribute('cx', '12');
  head.setAttribute('cy', '8');
  head.setAttribute('r', '3.5');
  const body = document.createElementNS(SVG_NS, 'path');
  body.setAttribute('d', 'M5 20a7 7 0 0 1 14 0');
  svg.append(head, body);
  return svg;
}

/**
 * Chat + emoji overlay rendered inside a Shadow DOM so page styles cannot leak
 * in and our styles cannot affect the page. Works on netflix.com and any site
 * the user enables from the extension popup.
 */
export class NetflixOverlay {
  readonly host: HTMLElement;
  readonly shadow: ShadowRoot;

  private readonly callbacks: OverlayCallbacks;
  private layer!: HTMLDivElement;
  private launcher!: HTMLButtonElement;
  private badge!: HTMLSpanElement;
  private membersChip!: HTMLSpanElement;
  private membersCount!: HTMLSpanElement;
  private peekEl!: HTMLButtonElement;
  private peekSender!: HTMLSpanElement;
  private peekBody!: HTMLSpanElement;
  private panel!: HTMLElement;
  private resizeHandle!: HTMLButtonElement;
  private headerDot!: HTMLSpanElement;
  private headerSubText!: HTMLSpanElement;
  private pairingSection!: HTMLDivElement;
  private pairingStatus!: HTMLParagraphElement;
  private pairedSection!: HTMLDivElement;
  private syncLineText!: HTMLSpanElement;
  private messagesEl!: HTMLDivElement;
  private jumpBtn!: HTMLButtonElement;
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
  private renderedIds: string[] = [];
  private lastRendered: ChatMessage | null = null;
  private unread = 0;
  private autoOpened = false;

  private panelSize: OverlaySize | null = null;
  private resizeStart: {
    pointerId: number;
    startX: number;
    startY: number;
    startWidth: number;
    startHeight: number;
  } | null = null;
  private hasUserResized = false;

  private recentEmojis: string[] = [];
  private emojiCategory = EMOJI_CATEGORIES[0]!.id;
  private pickerOpen = false;
  private toastTimer: number | undefined;
  private peekTimer: number | undefined;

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
    window.addEventListener('resize', this.onWindowResize);
    void this.callbacks.recents.load().then((list) => {
      if (!this.mounted) return;
      this.recentEmojis = list;
      if (this.pickerOpen) this.renderEmojiPicker();
    });
    void this.callbacks.sizeStore?.load().then((size) => {
      if (!this.mounted || !size || this.hasUserResized) return;
      this.applyPanelSize(size.width, size.height);
    });
  }

  destroy(): void {
    if (!this.mounted) return;
    this.mounted = false;
    document.removeEventListener('fullscreenchange', this.onFullscreenChange);
    document.removeEventListener('webkitfullscreenchange', this.onFullscreenChange);
    document.removeEventListener('pointerdown', this.onDocPointerDown, true);
    document.removeEventListener('keydown', this.onDocKeyDown, true);
    window.removeEventListener('resize', this.onWindowResize);
    this.stopResizeDrag();
    window.clearTimeout(this.toastTimer);
    window.clearTimeout(this.peekTimer);
    this.host.remove();
  }

  isOpen(): boolean {
    return this.openFlag;
  }

  open(focus = true): void {
    this.openFlag = true;
    this.hidePeek();
    this.panel.hidden = false;
    this.launcher.hidden = true;
    this.launcher.setAttribute('aria-expanded', 'true');
    this.unread = 0;
    this.updateBadge();
    this.hideJump();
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
      this.renderedIds = [];
      this.lastRendered = null;
      this.unread = 0;
      this.autoOpened = false;
      this.closePicker();
      this.hidePeek();
      this.hideJump();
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

    const memberCount = paired ? state.members.length : 0;
    this.membersChip.hidden = !paired;
    setText(this.membersCount, String(memberCount));
    this.membersChip.title = `${memberCount} ${memberCount === 1 ? 'member' : 'members'} in room`;

    if (paired && state.session) {
      setText(
        this.headerSubText,
        `${state.session.roomName} · ${state.members.length} in room`,
      );
      setText(
        this.syncLineText,
        state.connection === 'connected'
          ? state.latestSync
            ? 'Playback sync active'
            : 'Playback sync ready'
          : state.connection === 'connecting'
            ? 'Reconnecting to VibeRooms…'
            : 'Offline — chat and sync will resume',
      );
    } else {
      setText(this.headerSubText, 'Private rooms only');
      setText(this.syncLineText, 'Playback sync ready');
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
      setText(this.pairingStatus, status);
      this.pairingStatus.classList.toggle('is-error', isError);
    }

    const canChat = paired && state.connection === 'connected';
    this.inputEl.disabled = !canChat;
    this.emojiBtn.disabled = !canChat;
    this.sendBtn.disabled = !canChat;
    const placeholder = canChat ? 'Message the room…' : 'Reconnecting…';
    if (this.inputEl.placeholder !== placeholder) this.inputEl.placeholder = placeholder;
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
    this.launcher.setAttribute('aria-label', 'Open VibeRooms Sync chat');
    this.launcher.setAttribute('aria-expanded', 'false');
    this.launcher.addEventListener('click', () => this.open());
    const launcherLogo = createBrandLogo('vr-logo');
    const launcherLabel = createEl('span', 'vr-launcher-label', 'VibeRooms Sync');
    this.membersChip = createEl('span', 'vr-chip');
    this.membersChip.hidden = true;
    this.membersChip.setAttribute('aria-hidden', 'true');
    this.membersCount = createEl('span', 'vr-chip-count', '0');
    this.membersChip.append(createPersonIcon(), this.membersCount);
    this.badge = createEl('span', 'vr-badge');
    this.badge.hidden = true;
    this.launcher.append(launcherLogo, launcherLabel, this.membersChip, this.badge);

    this.peekEl = createEl('button', 'vr-peek');
    this.peekEl.type = 'button';
    this.peekEl.hidden = true;
    this.peekEl.setAttribute('aria-label', 'Open chat');
    this.peekSender = createEl('span', 'vr-peek-sender');
    this.peekBody = createEl('span', 'vr-peek-body');
    this.peekEl.append(this.peekSender, this.peekBody);
    this.peekEl.addEventListener('click', () => this.open());

    this.panel = createEl('section', 'vr-panel');
    this.panel.setAttribute('role', 'region');
    this.panel.setAttribute('aria-label', 'VibeRooms Sync chat');
    this.panel.hidden = true;

    this.resizeHandle = createEl('button', 'vr-resize');
    this.resizeHandle.type = 'button';
    this.resizeHandle.setAttribute('aria-label', 'Resize chat');
    this.resizeHandle.title = 'Drag to resize · double-click to reset';
    this.resizeHandle.addEventListener('pointerdown', this.onResizePointerDown);
    this.resizeHandle.addEventListener('dblclick', this.onResizeDoubleClick);

    const header = createEl('header', 'vr-header');
    const headerLogo = createBrandLogo('vr-logo');
    const headerText = createEl('div', 'vr-header-text');
    const title = createEl('h2', 'vr-title', 'VibeRooms Sync');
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
    const pairingTitle = createEl('h3', 'vr-pairing-title', 'Watch together');
    const pairingText = createEl(
      'p',
      undefined,
      'Open the VibeRooms Sync toolbar popup and enter your room’s pairing code.',
    );
    const pairingText2 = createEl(
      'p',
      undefined,
      'Chat lives here after pairing. Keep the VibeRooms tab open for voice.',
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
    this.messagesEl.addEventListener('scroll', this.onMessagesScroll, { passive: true });

    this.jumpBtn = createEl('button', 'vr-jump', 'New messages ↓');
    this.jumpBtn.type = 'button';
    this.jumpBtn.setAttribute('aria-label', 'Jump to new messages');
    this.jumpBtn.hidden = true;
    this.jumpBtn.addEventListener('click', () => {
      this.hideJump();
      this.scrollToBottom();
    });
    const chatWrap = createEl('div', 'vr-chat');
    chatWrap.append(this.messagesEl, this.jumpBtn);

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
      chatWrap,
      this.toastEl,
      this.syncHintEl,
      this.emojiPicker,
      this.formEl,
    );
    this.panel.append(this.resizeHandle, header, this.pairingSection, this.pairedSection);
    this.layer.append(this.peekEl, this.launcher, this.panel);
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
      this.renderAllMessages(messages, ownGuestId);
      this.scrollToBottom();
      return;
    }
    if (sig === this.messagesSig) return;

    let addedUnread = 0;
    let addedAny = false;
    let peekMessage: ChatMessage | null = null;
    for (const message of messages) {
      if (this.knownIds.has(message.id)) continue;
      this.knownIds.add(message.id);
      addedAny = true;
      if (!this.openFlag && !message.system) {
        if (message.userId === ownGuestId) {
          peekMessage = message;
        } else {
          addedUnread += 1;
          peekMessage = message;
        }
      }
    }
    this.messagesSig = sig;
    if (addedUnread > 0) {
      this.unread += addedUnread;
      this.updateBadge();
    }
    if (!this.openFlag && peekMessage) this.showPeek(peekMessage, ownGuestId);

    const stickToBottom = this.openFlag && this.isNearBottom();
    const previousScrollTop = this.messagesEl.scrollTop;

    if (this.appendNewMessages(messages, ownGuestId)) {
      if (this.openFlag) {
        this.afterMessagesChanged(stickToBottom, previousScrollTop, addedAny);
      }
      return;
    }

    this.renderAllMessages(messages, ownGuestId);
    if (this.openFlag) {
      this.afterMessagesChanged(stickToBottom, previousScrollTop, addedAny);
    }
  }

  private afterMessagesChanged(
    stickToBottom: boolean,
    previousScrollTop: number,
    hasNewMessages: boolean,
  ): void {
    if (stickToBottom) {
      this.hideJump();
      this.scrollToBottom();
      return;
    }
    if (this.messagesEl.scrollHeight > 0) this.messagesEl.scrollTop = previousScrollTop;
    if (hasNewMessages) this.showJump();
  }

  /** Append only newly arrived messages; returns false when a full re-render is needed. */
  private appendNewMessages(messages: ChatMessage[], ownGuestId: string): boolean {
    if (messages.length < this.renderedIds.length) return false;
    for (let index = 0; index < this.renderedIds.length; index += 1) {
      if (this.renderedIds[index] !== messages[index]!.id) return false;
    }
    if (messages.length === this.renderedIds.length) return true;

    if (this.renderedIds.length === 0) this.removeEmptyState();
    for (let index = this.renderedIds.length; index < messages.length; index += 1) {
      const message = messages[index]!;
      const continuation = this.isGroupContinuation(this.lastRendered, message);
      this.messagesEl.appendChild(this.buildMessageElement(message, ownGuestId, continuation));
      this.renderedIds.push(message.id);
      this.lastRendered = message;
    }
    return true;
  }

  private renderAllMessages(messages: ChatMessage[], ownGuestId: string): void {
    const fragment = document.createDocumentFragment();
    this.renderedIds = [];
    this.lastRendered = null;
    if (messages.length === 0) {
      fragment.appendChild(createEl('p', 'vr-empty', 'No messages yet. Say hi 👋'));
    } else {
      for (const message of messages) {
        const continuation = this.isGroupContinuation(this.lastRendered, message);
        fragment.appendChild(this.buildMessageElement(message, ownGuestId, continuation));
        this.renderedIds.push(message.id);
        this.lastRendered = message;
      }
    }
    this.messagesEl.replaceChildren(fragment);
  }

  private isGroupContinuation(previous: ChatMessage | null, next: ChatMessage): boolean {
    if (!previous || !next || previous.system || next.system) return false;
    if (previous.userId !== next.userId) return false;
    if (next.createdAt - previous.createdAt > GROUP_GAP_MS) return false;
    return true;
  }

  private buildMessageElement(
    message: ChatMessage,
    ownGuestId: string,
    continuation: boolean,
  ): HTMLElement {
    if (message.system) {
      const system = createEl('div', 'vr-message vr-message--system');
      system.appendChild(createEl('span', 'vr-sys-pill', message.body));
      return system;
    }
    const own = message.userId === ownGuestId;
    const row = createEl('div', 'vr-message');
    row.classList.add(own ? 'vr-message--own' : 'vr-message--other');
    row.classList.add(continuation ? 'vr-message--cont' : 'vr-message--start');
    row.dataset.messageId = message.id;
    if (!own && !continuation) {
      const meta = createEl('span', 'vr-message-meta', message.nickname);
      meta.style.color = nameColor(message.nickname);
      row.appendChild(meta);
    }
    row.appendChild(createEl('div', 'vr-message-body', message.body));
    return row;
  }

  private removeEmptyState(): void {
    this.messagesEl.querySelector('.vr-empty')?.remove();
  }

  private isNearBottom(): boolean {
    const el = this.messagesEl;
    return el.scrollHeight - el.scrollTop - el.clientHeight <= 48;
  }

  private scrollToBottom(): void {
    this.messagesEl.scrollTop = this.messagesEl.scrollHeight;
  }

  private showJump(): void {
    this.jumpBtn.hidden = false;
  }

  private hideJump(): void {
    this.jumpBtn.hidden = true;
  }

  private readonly onMessagesScroll = (): void => {
    if (this.isNearBottom()) this.hideJump();
  };

  private showPeek(message: ChatMessage, ownGuestId: string): void {
    const own = message.userId === ownGuestId;
    const sender = own ? 'You' : message.nickname;
    window.clearTimeout(this.peekTimer);
    setText(this.peekSender, sender);
    this.peekSender.style.color = own ? '#f0a37f' : nameColor(message.nickname);
    setText(this.peekBody, message.body);
    this.peekEl.setAttribute('aria-label', `${sender}: ${message.body}. Open chat`);
    this.peekEl.hidden = false;
    this.peekTimer = window.setTimeout(() => {
      this.peekTimer = undefined;
      this.peekEl.hidden = true;
    }, PEEK_DURATION_MS);
  }

  private hidePeek(): void {
    window.clearTimeout(this.peekTimer);
    this.peekTimer = undefined;
    this.peekEl.hidden = true;
  }

  private updateBadge(): void {
    const count = this.unread;
    setText(this.badge, count > 9 ? '9+' : String(count));
    this.badge.hidden = count === 0;
    this.launcher.setAttribute(
      'aria-label',
      count > 0 ? `Open VibeRooms Sync chat (${count} unread)` : 'Open VibeRooms Sync chat',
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

  private viewportSize(): { width: number; height: number } {
    const width = window.innerWidth || document.documentElement.clientWidth || 1024;
    const height = window.innerHeight || document.documentElement.clientHeight || 768;
    return { width, height };
  }

  private clampSize(width: number, height: number): OverlaySize {
    const viewport = this.viewportSize();
    const maxWidth = Math.max(200, viewport.width - VIEWPORT_MARGIN * 2);
    const maxHeight = Math.max(240, viewport.height - VIEWPORT_MARGIN * 2);
    const minWidth = Math.min(MIN_PANEL_WIDTH, maxWidth);
    const minHeight = Math.min(MIN_PANEL_HEIGHT, maxHeight);
    const safeWidth = Number.isFinite(width) ? width : DEFAULT_PANEL_WIDTH;
    const safeHeight = Number.isFinite(height) ? height : DEFAULT_PANEL_HEIGHT;
    return {
      width: Math.round(Math.min(maxWidth, Math.max(minWidth, safeWidth))),
      height: Math.round(Math.min(maxHeight, Math.max(minHeight, safeHeight))),
    };
  }

  private currentPanelSize(): OverlaySize {
    return this.panelSize
      ? { ...this.panelSize }
      : this.clampSize(DEFAULT_PANEL_WIDTH, DEFAULT_PANEL_HEIGHT);
  }

  private applyPanelSize(width: number, height: number): void {
    const clamped = this.clampSize(width, height);
    this.panelSize = clamped;
    this.panel.style.width = `${clamped.width}px`;
    this.panel.style.height = `${clamped.height}px`;
  }

  private resetPanelSize(): void {
    this.panelSize = null;
    this.panel.style.width = '';
    this.panel.style.height = '';
    this.callbacks.sizeStore?.save(null);
  }

  private readonly onResizePointerDown = (event: PointerEvent): void => {
    if (event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    this.hasUserResized = true;
    const current = this.currentPanelSize();
    this.resizeStart = {
      pointerId: event.pointerId ?? 0,
      startX: event.clientX,
      startY: event.clientY,
      startWidth: current.width,
      startHeight: current.height,
    };
    const target = event.currentTarget as HTMLElement | null;
    if (target?.setPointerCapture && typeof event.pointerId === 'number') {
      try {
        target.setPointerCapture(event.pointerId);
      } catch {
        // Pointer capture is best-effort; window listeners still track the drag.
      }
    }
    window.addEventListener('pointermove', this.onResizePointerMove);
    window.addEventListener('pointerup', this.onResizePointerUp);
    window.addEventListener('pointercancel', this.onResizePointerUp);
  };

  private readonly onResizePointerMove = (event: PointerEvent): void => {
    const start = this.resizeStart;
    if (!start) return;
    const width = start.startWidth + (start.startX - event.clientX);
    const height = start.startHeight + (start.startY - event.clientY);
    this.applyPanelSize(width, height);
  };

  private readonly onResizePointerUp = (): void => {
    if (!this.resizeStart) return;
    this.stopResizeDrag();
    if (this.panelSize) this.callbacks.sizeStore?.save({ ...this.panelSize });
  };

  private readonly onResizeDoubleClick = (event: MouseEvent): void => {
    event.preventDefault();
    event.stopPropagation();
    this.hasUserResized = true;
    this.resetPanelSize();
  };

  private readonly onWindowResize = (): void => {
    if (this.panelSize) this.applyPanelSize(this.panelSize.width, this.panelSize.height);
  };

  private stopResizeDrag(): void {
    this.resizeStart = null;
    window.removeEventListener('pointermove', this.onResizePointerMove);
    window.removeEventListener('pointerup', this.onResizePointerUp);
    window.removeEventListener('pointercancel', this.onResizePointerUp);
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
