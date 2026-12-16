import { useEffect, useState } from 'react';

export type LibrarySong = {
  /** Stable identity for a song, derived from artist + title. */
  key: string;
  artist: string;
  title: string;
};

export type FavoriteSong = LibrarySong & { addedAt: number };
export type HistoryEntry = LibrarySong & { playedAt: number };

export type Library = {
  favorites: FavoriteSong[];
  history: HistoryEntry[];
};

const STORAGE_KEY = 'viberooms.library.v1';
const CHANGE_EVENT = 'viberooms:library-changed';
const HISTORY_LIMIT = 50;
const FAVORITES_LIMIT = 200;

const EMPTY: Library = { favorites: [], history: [] };

export function libraryKey(artist: string, title: string): string {
  const normalize = (value: string) => value.toLowerCase().replace(/[^a-z0-9]+/g, '');
  return `${normalize(artist)}::${normalize(title)}`;
}

export function songQuery(song: Pick<LibrarySong, 'artist' | 'title'>): string {
  return `${song.artist} ${song.title}`.trim();
}

function isLibrarySong(value: unknown): value is LibrarySong {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as Partial<LibrarySong>;
  return (
    typeof candidate.key === 'string' &&
    typeof candidate.artist === 'string' &&
    typeof candidate.title === 'string'
  );
}

/** Read and sanitise the saved library. Never throws. */
export function readLibrary(): Library {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return EMPTY;
    const parsed = JSON.parse(raw) as Partial<Library>;
    const favorites = Array.isArray(parsed.favorites)
      ? parsed.favorites.filter(isLibrarySong).map((song) => ({
          key: song.key,
          artist: song.artist,
          title: song.title,
          addedAt: typeof (song as FavoriteSong).addedAt === 'number' ? (song as FavoriteSong).addedAt : 0,
        }))
      : [];
    const history = Array.isArray(parsed.history)
      ? parsed.history.filter(isLibrarySong).map((song) => ({
          key: song.key,
          artist: song.artist,
          title: song.title,
          playedAt: typeof (song as HistoryEntry).playedAt === 'number' ? (song as HistoryEntry).playedAt : 0,
        }))
      : [];
    return { favorites, history };
  } catch {
    return EMPTY;
  }
}

function writeLibrary(next: Library) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Storage can be full or blocked; keep the in-memory UI usable either way.
  }
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

function commit(mutate: (current: Library) => Library): Library {
  const next = mutate(readLibrary());
  writeLibrary(next);
  return next;
}

export function isFavorite(key: string): boolean {
  return readLibrary().favorites.some((song) => song.key === key);
}

/** Add the song to favorites, or remove it if it is already there. */
export function toggleFavorite(song: Pick<LibrarySong, 'artist' | 'title'>): boolean {
  const key = libraryKey(song.artist, song.title);
  let nowFavorite = false;
  commit((current) => {
    const exists = current.favorites.some((entry) => entry.key === key);
    nowFavorite = !exists;
    const favorites = exists
      ? current.favorites.filter((entry) => entry.key !== key)
      : [
          { key, artist: song.artist, title: song.title, addedAt: Date.now() },
          ...current.favorites,
        ].slice(0, FAVORITES_LIMIT);
    return { ...current, favorites };
  });
  return nowFavorite;
}

export function removeFavorite(key: string) {
  commit((current) => ({
    ...current,
    favorites: current.favorites.filter((entry) => entry.key !== key),
  }));
}

/** Move a song to the top of recently played, de-duplicated by identity. */
export function recordPlay(
  song: Pick<LibrarySong, 'artist' | 'title'>,
  playedAt = Date.now(),
) {
  const key = libraryKey(song.artist, song.title);
  commit((current) => {
    const history = [
      { key, artist: song.artist, title: song.title, playedAt },
      ...current.history.filter((entry) => entry.key !== key),
    ].slice(0, HISTORY_LIMIT);
    return { ...current, history };
  });
}

export function clearHistory() {
  commit((current) => ({ ...current, history: [] }));
}

/** Distinct artist names from favorites and history, most recent first. */
export function libraryArtists(library: Library = readLibrary(), limit = 20): string[] {
  const seen = new Set<string>();
  const artists: string[] = [];
  for (const song of [...library.favorites, ...library.history]) {
    const key = song.artist.trim().toLowerCase();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    artists.push(song.artist.trim());
    if (artists.length >= limit) break;
  }
  return artists;
}

/** Subscribe to library changes, including edits from other tabs. */
export function subscribeLibrary(listener: () => void): () => void {
  window.addEventListener(CHANGE_EVENT, listener);
  window.addEventListener('storage', listener);
  return () => {
    window.removeEventListener(CHANGE_EVENT, listener);
    window.removeEventListener('storage', listener);
  };
}

export function useLibrary(): Library {
  const [library, setLibrary] = useState<Library>(readLibrary);
  useEffect(() => subscribeLibrary(() => setLibrary(readLibrary())), []);
  return library;
}
