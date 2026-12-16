import { beforeEach, describe, expect, it } from 'vitest';
import {
  clearHistory,
  libraryArtists,
  libraryKey,
  readLibrary,
  recordPlay,
  removeFavorite,
  songQuery,
  toggleFavorite,
} from './library';

describe('local library', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('toggles favorites on and off', () => {
    const song = { artist: 'The Weeknd', title: 'Blinding Lights' };
    expect(toggleFavorite(song)).toBe(true);
    expect(readLibrary().favorites).toHaveLength(1);
    expect(readLibrary().favorites[0]?.key).toBe(libraryKey(song.artist, song.title));

    expect(toggleFavorite(song)).toBe(false);
    expect(readLibrary().favorites).toHaveLength(0);
  });

  it('records plays once and moves repeats to the top', () => {
    recordPlay({ artist: 'Dua Lipa', title: 'Levitating' }, 1);
    recordPlay({ artist: 'Drake', title: "God's Plan" }, 2);
    recordPlay({ artist: 'Dua Lipa', title: 'Levitating' }, 3);

    const { history } = readLibrary();
    expect(history).toHaveLength(2);
    expect(history[0]?.title).toBe('Levitating');
    expect(history[0]?.playedAt).toBe(3);
  });

  it('clears history without touching favorites', () => {
    toggleFavorite({ artist: 'Drake', title: "God's Plan" });
    recordPlay({ artist: 'Drake', title: "God's Plan" }, 10);
    clearHistory();
    expect(readLibrary().history).toHaveLength(0);
    expect(readLibrary().favorites).toHaveLength(1);

    removeFavorite(libraryKey('Drake', "God's Plan"));
    expect(readLibrary().favorites).toHaveLength(0);
  });

  it('builds a de-duplicated artist taste list and query strings', () => {
    toggleFavorite({ artist: 'Dua Lipa', title: 'Levitating' });
    recordPlay({ artist: 'dua lipa', title: 'Houdini' }, 5);
    recordPlay({ artist: 'Drake', title: "God's Plan" }, 6);

    expect(libraryArtists()).toEqual(['Dua Lipa', 'Drake']);
    expect(songQuery({ artist: 'Dua Lipa', title: 'Levitating' })).toBe('Dua Lipa Levitating');
  });

  it('ignores corrupt stored data', () => {
    localStorage.setItem('viberooms.library.v1', '{not json');
    expect(readLibrary()).toEqual({ favorites: [], history: [] });
  });
});
