import { beforeEach, describe, expect, it } from 'vitest';
import {
  QuotaExceededError,
  RESERVED_LINK_UNITS,
  SEARCH_CALLS_PER_DAY,
  SEARCH_COST_UNITS,
  VIDEOS_LIST_UNITS,
  YOUTUBE_DAILY_UNITS,
  quotaDay,
  reserveYouTubeLookup,
  reserveYouTubeSearch,
  resetSearchBudgetForTests,
  searchQuota,
} from './searchBudget.js';

describe('YouTube search budget', () => {
  beforeEach(() => resetSearchBudgetForTests());

  it('weights search.list at 100 units and keeps a reserve for link lookups', () => {
    expect(SEARCH_COST_UNITS).toBe(101);
    expect(VIDEOS_LIST_UNITS).toBe(1);
    expect(RESERVED_LINK_UNITS).toBe(1_000);
    expect(SEARCH_CALLS_PER_DAY).toBe(89);
    expect(Math.floor((YOUTUBE_DAILY_UNITS - RESERVED_LINK_UNITS) / SEARCH_COST_UNITS)).toBe(
      SEARCH_CALLS_PER_DAY,
    );
  });

  it('tracks weighted units and stops at the daily search limit', async () => {
    for (let i = 0; i < SEARCH_CALLS_PER_DAY; i += 1) {
      await reserveYouTubeSearch();
    }
    const quota = searchQuota();
    expect(quota.used).toBe(SEARCH_CALLS_PER_DAY);
    expect(quota.limit).toBe(SEARCH_CALLS_PER_DAY);
    expect(quota.unitsUsed).toBe(SEARCH_CALLS_PER_DAY * SEARCH_COST_UNITS);
    expect(quota.unitsUsed).toBeLessThanOrEqual(YOUTUBE_DAILY_UNITS - RESERVED_LINK_UNITS);
    await expect(reserveYouTubeSearch()).rejects.toBeInstanceOf(QuotaExceededError);
  });

  it('keeps reserved units available for video lookups after searches are exhausted', async () => {
    for (let i = 0; i < SEARCH_CALLS_PER_DAY; i += 1) {
      await reserveYouTubeSearch();
    }
    const remaining = YOUTUBE_DAILY_UNITS - SEARCH_CALLS_PER_DAY * SEARCH_COST_UNITS;
    expect(remaining).toBeGreaterThanOrEqual(RESERVED_LINK_UNITS);
    for (let i = 0; i < remaining; i += 1) {
      await reserveYouTubeLookup();
    }
    expect(searchQuota().unitsUsed).toBe(YOUTUBE_DAILY_UNITS);
    await expect(reserveYouTubeLookup()).rejects.toBeInstanceOf(QuotaExceededError);
  });

  it('uses a Pacific-style day label for quota resets', () => {
    const now = Date.UTC(2026, 11, 17, 3, 0, 0); // 03:00 UTC = 19:00 previous day PST
    expect(quotaDay(now)).toBe('2026-12-16');
  });
});
