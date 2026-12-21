import { describe, expect, it } from 'vitest';
import {
  canonicalTag,
  collectRoomTags,
  normalizeTag,
  roomTagLabels,
} from './roomTags';

describe('room tags', () => {
  it('normalizes whitespace and case', () => {
    expect(normalizeTag('  English   Pop ')).toBe('english pop');
    expect(canonicalTag('  english   pop ')).toBe('English Pop');
    expect(canonicalTag('PUNJABI')).toBe('Punjabi');
  });

  it('maps common shorthand and aliases to curated labels', () => {
    expect(canonicalTag('eng')).toBe('English');
    expect(canonicalTag('lofi')).toBe('Lo-fi');
    expect(canonicalTag('hip-hop')).toBe('Hip Hop');
    expect(canonicalTag('rnb')).toBe('R&B');
  });

  it('keeps custom tags but trims them and treats blanks as empty', () => {
    expect(canonicalTag('  Synth   Wave  ')).toBe('Synth Wave');
    expect(canonicalTag('   ')).toBe('');
    expect(canonicalTag(null)).toBe('');
    expect(canonicalTag(undefined)).toBe('');
  });

  it('returns unique canonical labels for a room', () => {
    expect(roomTagLabels({ genre: 'punjabi', language: 'eng' })).toEqual([
      'Punjabi',
      'English',
    ]);
    expect(roomTagLabels({ genre: 'Punjabi', language: 'Punjabi' })).toEqual(['Punjabi']);
    expect(roomTagLabels({ genre: null, language: '  ' })).toEqual([]);
  });

  it('groups tag variants, counts rooms once per tag, and sorts by popularity then name', () => {
    const summary = collectRoomTags([
      { genre: 'punjabi', language: 'eng' },
      { genre: 'Punjabi', language: 'English' },
      { genre: 'Lo-fi', language: null },
      { genre: 'Bollywood', language: 'Hindi' },
      { genre: null, language: 'Hindi' },
    ]);
    expect(summary).toEqual([
      { key: 'english', label: 'English', count: 2 },
      { key: 'hindi', label: 'Hindi', count: 2 },
      { key: 'punjabi', label: 'Punjabi', count: 2 },
      { key: 'bollywood', label: 'Bollywood', count: 1 },
      { key: 'lo-fi', label: 'Lo-fi', count: 1 },
    ]);
  });
});
