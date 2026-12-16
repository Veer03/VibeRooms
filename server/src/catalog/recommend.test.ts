import { describe, expect, it } from 'vitest';
import { normalizeTag, recommendSongs, songKey } from './recommend.js';
import type { SeedSong } from './seedCatalog.js';

const catalog: SeedSong[] = [
  { artist: 'AP Dhillon', title: 'Excuses', genre: 'Punjabi', language: 'Punjabi' },
  { artist: 'Shubh', title: 'Cheques', genre: 'Punjabi', language: 'Punjabi' },
  { artist: 'Arijit Singh', title: 'Kesariya', genre: 'Bollywood', language: 'Hindi' },
  { artist: 'The Weeknd', title: 'Blinding Lights', genre: 'English Pop', language: 'English' },
  { artist: 'Nujabes', title: 'Feather', genre: 'Lo-fi', language: 'Instrumental' },
];

describe('recommendSongs', () => {
  it('normalizes tags', () => {
    expect(normalizeTag('Lo-fi')).toBe('lofi');
    expect(normalizeTag(' Hindi Pop ')).toBe('hindipop');
    expect(normalizeTag(null)).toBe('');
  });

  it('puts genre and language matches first', () => {
    const results = recommendSongs({ genre: 'punjabi', language: 'punjabi', catalog });
    expect(results.slice(0, 2).map((r) => r.title).sort()).toEqual(['Cheques', 'Excuses']);
    expect(results[0]?.score).toBe(5);
  });

  it('excludes songs already playing or queued', () => {
    const results = recommendSongs({
      genre: 'Punjabi',
      catalog,
      excludeKeys: [songKey('AP Dhillon', 'Excuses')],
    });
    expect(results.map((r) => r.title)).not.toContain('Excuses');
    expect(results.map((r) => r.title)).toContain('Cheques');
  });

  it('shows each artist at most once', () => {
    const results = recommendSongs({
      catalog: [
        { artist: 'Arijit Singh', title: 'One', genre: 'Bollywood', language: 'Hindi' },
        { artist: 'Arijit Singh', title: 'Two', genre: 'Bollywood', language: 'Hindi' },
      ],
    });
    expect(results).toHaveLength(1);
    expect(results[0]?.title).toBe('One');
  });

  it('honors the limit and attaches search queries', () => {
    const results = recommendSongs({ limit: 3, catalog });
    expect(results).toHaveLength(3);
    expect(results[0]?.query).toBe('AP Dhillon Excuses');
  });
});
