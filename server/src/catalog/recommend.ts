import { SEED_CATALOG, seedQuery, type SeedSong } from './seedCatalog.js';

export type Suggestion = SeedSong & { query: string; score: number };

export function normalizeTag(value: string | null | undefined): string {
  return (value ?? '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '');
}

export function songKey(artist: string, title: string): string {
  return `${normalizeTag(artist)}::${normalizeTag(title)}`;
}

export type RecommendInput = {
  genre?: string | null;
  language?: string | null;
  /** Keys from `songKey` for songs already playing or queued. */
  excludeKeys?: Iterable<string>;
  /** Artists already in the room, used as a light taste signal. */
  recentArtists?: Iterable<string>;
  limit?: number;
  catalog?: SeedSong[];
};

/**
 * Rank the seed catalog for a room. Genre and language matches dominate; recent
 * artists add a small boost. Already queued songs are excluded and each artist
 * appears at most once.
 */
export function recommendSongs(input: RecommendInput): Suggestion[] {
  const genre = normalizeTag(input.genre);
  const language = normalizeTag(input.language);
  const exclude = new Set(input.excludeKeys ?? []);
  const recent = new Set([...(input.recentArtists ?? [])].map(normalizeTag));
  const catalog = input.catalog ?? SEED_CATALOG;
  const limit = Math.max(0, input.limit ?? 6);

  const scored = catalog
    .filter((song) => !exclude.has(songKey(song.artist, song.title)))
    .map((song, index) => {
      let score = 0;
      if (genre && normalizeTag(song.genre) === genre) score += 3;
      if (language && normalizeTag(song.language) === language) score += 2;
      if (recent.has(normalizeTag(song.artist))) score += 1;
      return { song, score, index };
    })
    .sort((a, b) => b.score - a.score || a.index - b.index);

  const seenArtists = new Set<string>();
  const picked: Suggestion[] = [];
  for (const entry of scored) {
    const artist = normalizeTag(entry.song.artist);
    if (seenArtists.has(artist)) continue;
    seenArtists.add(artist);
    picked.push({ ...entry.song, query: seedQuery(entry.song), score: entry.score });
    if (picked.length >= limit) break;
  }
  return picked;
}
