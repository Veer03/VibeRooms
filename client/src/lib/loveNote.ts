/**
 * Love-note content for the hidden overlay.
 *
 * The generic fallback below is safe to commit. The personal note lives in
 * `loveNote.local.ts`, which is gitignored and loaded automatically at build
 * time when present on the machine (so the deployed site still shows it, but
 * it never lands in the repository).
 */
export type LoveNoteContent = {
  eyebrow: string;
  title: string;
  /** One string per paragraph. */
  message: string[];
  signature: string;
};

export const FALLBACK_LOVE_NOTE: LoveNoteContent = {
  eyebrow: 'A little secret, just for you',
  title: 'You make the whole world softer',
  message: [
    'Somehow you turned ordinary days into my favorite memories, and quiet moments into the ones I keep replaying.',
    'If I could bottle the way your laugh makes everything feel lighter, I would carry it with me everywhere.',
    'Out of every song, every room, every timeline — I would still choose you. Thank you for being exactly who you are.',
  ],
  signature: 'Made with all my heart, only for you ♥',
};

type LocalLoveNote = Partial<LoveNoteContent>;

/** Merge a local override over the fallback, ignoring blank fields. */
export function resolveLoveNote(local?: LocalLoveNote | null): LoveNoteContent {
  if (!local) return FALLBACK_LOVE_NOTE;

  const eyebrow = local.eyebrow?.trim();
  const title = local.title?.trim();
  const signature = local.signature?.trim();
  const message = Array.isArray(local.message)
    ? local.message.map((paragraph) => paragraph.trim()).filter(Boolean)
    : [];

  return {
    eyebrow: eyebrow || FALLBACK_LOVE_NOTE.eyebrow,
    title: title || FALLBACK_LOVE_NOTE.title,
    message: message.length > 0 ? message : FALLBACK_LOVE_NOTE.message,
    signature: signature || FALLBACK_LOVE_NOTE.signature,
  };
}

const localModules = import.meta.glob<{ default: LocalLoveNote }>('./loveNote.local.ts', {
  eager: true,
});

export function getLoveNote(): LoveNoteContent {
  const local = Object.values(localModules)[0]?.default;
  return resolveLoveNote(local);
}
