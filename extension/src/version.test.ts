import { describe, expect, it } from 'vitest';
import { compareVersions, isNewerVersion, parseVersion } from './version';

describe('extension version helpers', () => {
  it('parses plain, prefixed, and suffixed versions', () => {
    expect(parseVersion('0.2.0')).toEqual([0, 2, 0]);
    expect(parseVersion('v1.4')).toEqual([1, 4]);
    expect(parseVersion(' 2.0.0-beta.1 ')).toEqual([2, 0, 0]);
    expect(parseVersion('')).toBeNull();
    expect(parseVersion('latest')).toBeNull();
    expect(parseVersion('1.x.0')).toBeNull();
  });

  it('compares versions numerically, padding missing segments', () => {
    expect(compareVersions('0.2.0', '0.1.9')).toBe(1);
    expect(compareVersions('0.1.0', '0.2.0')).toBe(-1);
    expect(compareVersions('0.2.0', '0.2')).toBe(0);
    expect(compareVersions('1.10.0', '1.9.0')).toBe(1);
    expect(compareVersions('nope', '0.2.0')).toBeNull();
  });

  it('only flags a valid version that is strictly newer than the installed one', () => {
    expect(isNewerVersion('0.2.0', '0.1.0')).toBe(true);
    expect(isNewerVersion('v0.2.0', '0.2.0')).toBe(false);
    expect(isNewerVersion('0.1.0', '0.2.0')).toBe(false);
    expect(isNewerVersion(null, '0.2.0')).toBe(false);
    expect(isNewerVersion('0.2.0', null)).toBe(false);
    expect(isNewerVersion('garbage', '0.2.0')).toBe(false);
  });
});
