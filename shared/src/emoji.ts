export type EmojiCategory = {
  id: string;
  label: string;
  emojis: string[];
};

/** Shared emoji palette used by VibeRooms chat and the Netflix Sync overlay. */
export const EMOJI_CATEGORIES: EmojiCategory[] = [
  {
    id: 'smileys',
    label: 'Smileys',
    emojis: [
      '😀', '😃', '😄', '😁', '😆', '😅', '😂', '🤣',
      '🙂', '😉', '😊', '😇', '🥰', '😍', '🤩', '😘',
      '😋', '😜', '🤪', '🤨', '🧐', '🤓', '😎', '🥳', '😴',
    ],
  },
  {
    id: 'hearts',
    label: 'Hearts',
    emojis: [
      '❤️', '🧡', '💛', '💚', '💙', '💜', '🖤', '🤍',
      '🤎', '💔', '❣️', '💕', '💞', '💓', '💗', '💖',
      '💘', '💝',
    ],
  },
  {
    id: 'hands',
    label: 'Hands',
    emojis: [
      '👍', '👎', '👌', '✌️', '🤞', '🤟', '🤘', '🤙',
      '👏', '🙌', '🙏', '👋', '🤚', '🖐️', '🖖', '🤝',
      '💪', '👀',
    ],
  },
  {
    id: 'party',
    label: 'Party',
    emojis: [
      '🎉', '🎊', '🎈', '🎂', '🍾', '🥂', '✨', '🎁',
      '🎆', '🎇', '🪩', '🎵', '🎶', '🎤', '🎧', '🎬', '🍿',
    ],
  },
  {
    id: 'animals',
    label: 'Animals',
    emojis: [
      '🐶', '🐱', '🐭', '🐹', '🐰', '🦊', '🐻', '🐼',
      '🐨', '🐯', '🦁', '🐮', '🐷', '🐸', '🐵', '🐔',
      '🐧', '🐦', '🦄', '🐝', '🐢', '🐙',
    ],
  },
  {
    id: 'food',
    label: 'Food',
    emojis: [
      '🍕', '🍔', '🍟', '🌭', '🍩', '🍪', '🍰', '🍫',
      '🍎', '🍉', '🍇', '🍓', '🥑', '🍜', '🍣', '☕',
      '🧋', '🥤', '🍦', '🥪',
    ],
  },
];

export const RECENT_EMOJIS_KEY = 'viberooms.recentEmojis';
export const MAX_RECENT_EMOJIS = 16;

/** De-duplicate and cap a persisted recent-emoji list. */
export function normalizeRecentEmojis(parsed: unknown): string[] {
  if (!Array.isArray(parsed)) return [];
  const seen = new Set<string>();
  const emojis: string[] = [];
  for (const value of parsed) {
    if (typeof value !== 'string' || !value || seen.has(value)) continue;
    seen.add(value);
    emojis.push(value);
    if (emojis.length >= MAX_RECENT_EMOJIS) break;
  }
  return emojis;
}

/** Return the next recent-emoji list, newest first. */
export function addRecentEmoji(existing: string[], emoji: string): string[] {
  return [emoji, ...existing.filter((value) => value !== emoji)].slice(0, MAX_RECENT_EMOJIS);
}

export function loadRecentEmojis(): string[] {
  try {
    const raw = window.localStorage.getItem(RECENT_EMOJIS_KEY);
    if (!raw) return [];
    return normalizeRecentEmojis(JSON.parse(raw) as unknown);
  } catch {
    return [];
  }
}

export function rememberEmoji(emoji: string): string[] {
  const next = addRecentEmoji(loadRecentEmojis(), emoji);
  try {
    window.localStorage.setItem(RECENT_EMOJIS_KEY, JSON.stringify(next));
  } catch {
    // Storage can be unavailable in private browsing; recents just won't stick.
  }
  return next;
}
