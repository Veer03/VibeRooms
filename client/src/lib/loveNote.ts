/**
 * Love-note content for the hidden overlay.
 *
 * The generic fallback below is safe to commit. Personal wording can come from
 * two places, both of which stay out of git:
 *  - `loveNote.local.ts` (gitignored) for local builds, or
 *  - `VITE_LOVE_NOTE_*` environment variables for hosted builds (e.g. Vercel),
 *    where the build runs from GitHub and cannot see the local file.
 * Environment variables win when both are present.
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
type LoveNoteEnv = Record<string, string | undefined>;

/** Split an env message into paragraphs; supports `\n`, real newlines, and blank-line blocks. */
export function parseLoveNoteMessage(raw?: string | null): string[] {
  const normalized = raw?.replace(/\\n/g, '\n').replace(/\r\n?/g, '\n').trim();
  if (!normalized) return [];

  const blocks = /\n\s*\n/.test(normalized)
    ? normalized.split(/\n\s*\n/)
    : normalized.split('\n');

  return blocks.map((block) => block.replace(/\s*\n\s*/g, ' ').trim()).filter(Boolean);
}

/** Build a partial note from `VITE_LOVE_NOTE_*` values (blank values are ignored later). */
export function loveNoteFromEnv(env: LoveNoteEnv = import.meta.env as LoveNoteEnv): LocalLoveNote {
  return {
    eyebrow: env.VITE_LOVE_NOTE_EYEBROW,
    title: env.VITE_LOVE_NOTE_TITLE,
    message: parseLoveNoteMessage(env.VITE_LOVE_NOTE_MESSAGE),
    signature: env.VITE_LOVE_NOTE_SIGNATURE,
  };
}

function mergeLoveNote(base: LoveNoteContent, override?: LocalLoveNote | null): LoveNoteContent {
  if (!override) return base;

  const eyebrow = override.eyebrow?.trim();
  const title = override.title?.trim();
  const signature = override.signature?.trim();
  const message = Array.isArray(override.message)
    ? override.message.map((paragraph) => paragraph.trim()).filter(Boolean)
    : [];

  return {
    eyebrow: eyebrow || base.eyebrow,
    title: title || base.title,
    message: message.length > 0 ? message : base.message,
    signature: signature || base.signature,
  };
}

/** Merge overrides over the fallback, ignoring blank fields. Local file first, env wins. */
export function resolveLoveNote(
  local?: LocalLoveNote | null,
  env?: LocalLoveNote | null,
): LoveNoteContent {
  return mergeLoveNote(mergeLoveNote(FALLBACK_LOVE_NOTE, local), env);
}

const localModules = import.meta.glob<{ default: LocalLoveNote }>('./loveNote.local.ts', {
  eager: true,
});

export function getLoveNote(): LoveNoteContent {
  const local = Object.values(localModules)[0]?.default;
  return resolveLoveNote(local, loveNoteFromEnv());
}
