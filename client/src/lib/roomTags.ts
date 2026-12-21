import type { PublicRoom } from '@viberooms/shared';

/**
 * Curated genre/language suggestions for the create-room sheet. Rooms still
 * accept a custom tag, but these quick picks keep common tags spelled and
 * cased consistently so the lobby filter doesn't fill up with duplicates.
 */
export const GENRE_TAGS = [
  'English Pop',
  'Pop',
  'Punjabi',
  'Bollywood',
  'Hindi Pop',
  'Lo-fi',
  'Hip Hop',
  'Indie',
  'Rock',
  'R&B',
  'Electronic',
  'Jazz',
  'Classical',
  'Ghazal',
] as const;

export const LANGUAGE_TAGS = [
  'English',
  'Hindi',
  'Punjabi',
  'Urdu',
  'Spanish',
  'Korean',
  'Japanese',
  'French',
  'Instrumental',
] as const;

/** Shown as one-tap chips in the create-room sheet. */
export const QUICK_GENRE_TAGS = [
  'English Pop',
  'Punjabi',
  'Bollywood',
  'Lo-fi',
  'Hip Hop',
  'Indie',
] as const;

export const QUICK_LANGUAGE_TAGS = [
  'English',
  'Hindi',
  'Punjabi',
  'Urdu',
  'Spanish',
  'Korean',
  'Japanese',
] as const;

export const ROOM_GENRE_PLACEHOLDER = 'English Pop';
export const ROOM_LANGUAGE_PLACEHOLDER = 'English';

/** Common shorthand/typos that should resolve to a curated label. */
const TAG_ALIASES: Record<string, string> = {
  eng: 'English',
  en: 'English',
  english: 'English',
  hindi: 'Hindi',
  punjabi: 'Punjabi',
  panjabi: 'Punjabi',
  bollywood: 'Bollywood',
  pop: 'Pop',
  'english pop': 'English Pop',
  'englishpop': 'English Pop',
  'hindi pop': 'Hindi Pop',
  lofi: 'Lo-fi',
  'lo fi': 'Lo-fi',
  hiphop: 'Hip Hop',
  'hip-hop': 'Hip Hop',
  rnb: 'R&B',
  'r and b': 'R&B',
  edm: 'Electronic',
  instrumental: 'Instrumental',
};

export function normalizeTag(value: string): string {
  return value.trim().replace(/\s+/g, ' ').toLowerCase();
}

const CANONICAL_TAGS = new Map<string, string>();
for (const tag of [...GENRE_TAGS, ...LANGUAGE_TAGS]) {
  CANONICAL_TAGS.set(normalizeTag(tag), tag);
}
for (const [alias, tag] of Object.entries(TAG_ALIASES)) {
  CANONICAL_TAGS.set(normalizeTag(alias), tag);
}

/** Trim, collapse spacing, and snap known variants to a canonical label. */
export function canonicalTag(value: string | null | undefined): string {
  if (!value) return '';
  const cleaned = value.trim().replace(/\s+/g, ' ');
  if (!cleaned) return '';
  return CANONICAL_TAGS.get(cleaned.toLowerCase()) ?? cleaned;
}

/** Canonical genre/language labels for a room, without duplicates or blanks. */
export function roomTagLabels(room: Pick<PublicRoom, 'genre' | 'language'>): string[] {
  const labels: string[] = [];
  const seen = new Set<string>();
  for (const raw of [room.genre, room.language]) {
    const label = canonicalTag(raw);
    if (!label) continue;
    const key = normalizeTag(label);
    if (seen.has(key)) continue;
    seen.add(key);
    labels.push(label);
  }
  return labels;
}

export type TagSummary = {
  /** Case-insensitive key used for filtering. */
  key: string;
  /** Display label. */
  label: string;
  /** Number of rooms carrying this tag. */
  count: number;
};

/** Group every room tag into a ranked, de-duplicated list for the lobby filter. */
export function collectRoomTags(rooms: Pick<PublicRoom, 'genre' | 'language'>[]): TagSummary[] {
  const counts = new Map<string, { label: string; count: number }>();
  for (const room of rooms) {
    for (const label of roomTagLabels(room)) {
      const key = normalizeTag(label);
      const entry = counts.get(key);
      if (entry) entry.count += 1;
      else counts.set(key, { label, count: 1 });
    }
  }
  return [...counts.entries()]
    .map(([key, entry]) => ({ key, label: entry.label, count: entry.count }))
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
}
