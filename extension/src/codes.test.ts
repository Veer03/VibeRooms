import { describe, expect, it } from 'vitest';
import {
  CODE_LENGTH,
  formatNetflixCode,
  isCompleteNetflixCode,
  normalizeNetflixCode,
} from './codes';

describe('Netflix pairing codes', () => {
  it('normalizes lowercase and separator-heavy input to 8 characters', () => {
    expect(normalizeNetflixCode('abcd efgh')).toBe('ABCDEFGH');
    expect(normalizeNetflixCode('ab-cd--efgh')).toBe('ABCDEFGH');
    expect(normalizeNetflixCode('  a b c d e f g h i j  ')).toBe('ABCDEFGH');
    expect(normalizeNetflixCode('AB!CD@EF#GH')).toBe('ABCDEFGH');
    expect(normalizeNetflixCode('')).toBe('');
    expect(normalizeNetflixCode('abc')).toBe('ABC');
    expect(CODE_LENGTH).toBe(8);
  });

  it('formats complete and partial codes for display', () => {
    expect(formatNetflixCode('abcdefgh')).toBe('ABCD-EFGH');
    expect(formatNetflixCode('abcd')).toBe('ABCD');
    expect(formatNetflixCode('abc')).toBe('ABC');
    expect(formatNetflixCode('')).toBe('');
    expect(formatNetflixCode('abcdefghij')).toBe('ABCD-EFGH');
    expect(formatNetflixCode('ab cd ef gh')).toBe('ABCD-EFGH');
  });

  it('only accepts complete 8-character codes', () => {
    expect(isCompleteNetflixCode('ABCDEFGH')).toBe(true);
    expect(isCompleteNetflixCode('abcd-efgh')).toBe(true);
    expect(isCompleteNetflixCode('ABCDEFG')).toBe(false);
    expect(isCompleteNetflixCode('   ')).toBe(false);
  });
});
