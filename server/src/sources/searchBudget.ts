import { config } from '../config.js';
import { getSupabaseAdmin, isSupabaseConfigured } from '../db/supabase.js';

/**
 * YouTube Data API quota is weighted, not call-counted:
 *   search.list = 100 units, videos.list = 1 unit, default limit = 10,000/day.
 * Search calls are capped so a reserve stays available for direct-link lookups.
 */
export const YOUTUBE_DAILY_UNITS = 10_000;
export const SEARCH_LIST_UNITS = 100;
export const VIDEOS_LIST_UNITS = 1;
export const RESERVED_LINK_UNITS = 1_000;
export const SEARCH_COST_UNITS = SEARCH_LIST_UNITS + VIDEOS_LIST_UNITS;
export const SEARCH_CALLS_PER_DAY = Math.floor(
  (YOUTUBE_DAILY_UNITS - RESERVED_LINK_UNITS) / SEARCH_COST_UNITS,
);

const PERSIST = isSupabaseConfigured() && config.NODE_ENV !== 'test';

export class QuotaExceededError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'QuotaExceededError';
  }
}

export type SearchQuota = {
  /** Uncached YouTube searches used today. */
  used: number;
  limit: number;
  day: string;
  /** Weighted YouTube API units used today. */
  unitsUsed: number;
  unitsLimit: number;
  /** Units kept back for direct-link / video metadata lookups. */
  unitsReserved: number;
};

let loadedDay: string | null = null;
let searches = 0;
let units = 0;
let loadingDay: string | null = null;
let loadingPromise: Promise<void> | null = null;
let warned = false;

/** YouTube quota resets at midnight Pacific; approximate with the UTC-8 date label. */
export function quotaDay(now = Date.now()): string {
  return new Date(now - 8 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

function warnOnce(error: unknown): void {
  if (warned) return;
  warned = true;
  console.error(
    '[search-budget] Supabase quota_log unavailable; tracking quota in memory. Did you run supabase/migrations/0004_search_grants.sql?',
    error,
  );
}

async function ensureLoaded(day: string): Promise<void> {
  if (loadedDay === day) return;
  if (loadingDay === day && loadingPromise) {
    await loadingPromise;
    return;
  }

  loadingDay = day;
  loadingPromise = (async () => {
    let loadedSearches = 0;
    let loadedUnits = 0;
    if (PERSIST) {
      try {
        const { data, error } = await getSupabaseAdmin()
          .from('quota_log')
          .select('youtube_searches,youtube_units')
          .eq('day', day)
          .maybeSingle();
        if (error) throw error;
        if (data) {
          const row = data as { youtube_searches?: number; youtube_units?: number };
          loadedSearches = Math.max(0, row.youtube_searches ?? 0);
          loadedUnits = Math.max(0, row.youtube_units ?? 0);
        }
      } catch (error) {
        warnOnce(error);
      }
    }
    // Ignore a load that finished after the UTC day rolled over.
    if (quotaDay() === day) {
      loadedDay = day;
      searches = loadedSearches;
      units = loadedUnits;
    }
  })();

  try {
    await loadingPromise;
  } finally {
    if (loadingDay === day) {
      loadingDay = null;
      loadingPromise = null;
    }
  }
}

async function persist(day: string): Promise<void> {
  if (!PERSIST) return;
  try {
    const { error } = await getSupabaseAdmin().from('quota_log').upsert({
      day,
      youtube_searches: searches,
      youtube_units: units,
    });
    if (error) throw error;
  } catch (error) {
    warnOnce(error);
  }
}

export function searchQuota(now = Date.now()): SearchQuota {
  const day = quotaDay(now);
  const current = loadedDay === day;
  return {
    used: current ? searches : 0,
    limit: SEARCH_CALLS_PER_DAY,
    day,
    unitsUsed: current ? units : 0,
    unitsLimit: YOUTUBE_DAILY_UNITS,
    unitsReserved: RESERVED_LINK_UNITS,
  };
}

/** Reserve budget for one search.list + one videos.list call. */
export async function reserveYouTubeSearch(): Promise<void> {
  const day = quotaDay();
  await ensureLoaded(day);
  const searchBudgetEnd = YOUTUBE_DAILY_UNITS - RESERVED_LINK_UNITS;
  if (units + SEARCH_COST_UNITS > searchBudgetEnd) {
    throw new QuotaExceededError(
      'Daily YouTube search limit reached. Try a direct link or use Audius/Jamendo.',
    );
  }
  searches += 1;
  units += SEARCH_COST_UNITS;
  await persist(day);
}

/** Reserve budget for a single videos.list lookup (uses the reserved link budget). */
export async function reserveYouTubeLookup(): Promise<void> {
  const day = quotaDay();
  await ensureLoaded(day);
  if (units + VIDEOS_LIST_UNITS > YOUTUBE_DAILY_UNITS) {
    throw new QuotaExceededError('Daily YouTube API quota reached. Try again after midnight Pacific.');
  }
  units += VIDEOS_LIST_UNITS;
  await persist(day);
}

/** Clear in-memory quota state (used by tests). */
export function resetSearchBudgetForTests(): void {
  loadedDay = null;
  loadingDay = null;
  loadingPromise = null;
  searches = 0;
  units = 0;
  warned = false;
}
