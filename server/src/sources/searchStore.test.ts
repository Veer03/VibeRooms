import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cacheDelete, cacheGet, cacheSet, clearSearchStoreForTests } from './searchStore.js';

describe('search store (in-memory fallback)', () => {
  beforeEach(() => clearSearchStoreForTests());
  afterEach(() => vi.useRealTimers());

  it('stores and returns values by key', async () => {
    await cacheSet('yt:search:hello', [{ id: 'one' }]);
    await expect(cacheGet('yt:search:hello', 60_000)).resolves.toEqual([{ id: 'one' }]);
    await expect(cacheGet('yt:search:missing', 60_000)).resolves.toBeNull();
  });

  it('expires stale entries', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-17T00:00:00Z'));
    await cacheSet('key', 'value');
    await expect(cacheGet('key', 5_000)).resolves.toBe('value');
    vi.advanceTimersByTime(5_001);
    await expect(cacheGet('key', 5_000)).resolves.toBeNull();
  });

  it('deletes cached values', async () => {
    await cacheSet('key', 'value');
    await cacheDelete('key');
    await expect(cacheGet('key', 60_000)).resolves.toBeNull();
  });
});
