import { config } from '../config.js';
import { getSupabaseAdmin, isSupabaseConfigured } from '../db/supabase.js';

/**
 * Shared search/lookup cache backed by the `search_cache` table.
 * Falls back to an in-memory map when Supabase is not configured (or in tests).
 * Keys are namespaced by provider, e.g. `yt:search:<query>`.
 */
const PERSIST = isSupabaseConfigured() && config.NODE_ENV !== 'test';

type CacheEntry = { at: number; value: unknown };

const memory = new Map<string, CacheEntry>();
let warned = false;

function warnOnce(error: unknown): void {
  if (warned) return;
  warned = true;
  console.error(
    '[search-cache] Supabase cache unavailable; using in-memory cache. Did you run supabase/migrations/0004_search_grants.sql?',
    error,
  );
}

/**
 * Read a cached value. Stale entries are ignored (and deleted). Any Supabase
 * failure degrades gracefully to a cache miss.
 */
export async function cacheGet<T>(key: string, maxAgeMs: number): Promise<T | null> {
  const now = Date.now();
  const mem = memory.get(key);
  if (mem) {
    if (now - mem.at <= maxAgeMs) return mem.value as T;
    memory.delete(key);
  }
  if (!PERSIST) return null;

  try {
    const { data, error } = await getSupabaseAdmin()
      .from('search_cache')
      .select('result,created_at')
      .eq('query_norm', key)
      .maybeSingle();
    if (error) throw error;
    if (!data) return null;

    const row = data as { result: unknown; created_at: string };
    const at = Date.parse(row.created_at);
    if (!Number.isFinite(at) || now - at > maxAgeMs) {
      void cacheDelete(key);
      return null;
    }
    memory.set(key, { at, value: row.result });
    return row.result as T;
  } catch (error) {
    warnOnce(error);
    return null;
  }
}

export async function cacheSet<T>(key: string, value: T): Promise<void> {
  const at = Date.now();
  memory.set(key, { at, value });
  if (!PERSIST) return;

  try {
    const { error } = await getSupabaseAdmin().from('search_cache').upsert({
      query_norm: key,
      result: value,
      created_at: new Date(at).toISOString(),
    });
    if (error) throw error;
  } catch (error) {
    warnOnce(error);
  }
}

export async function cacheDelete(key: string): Promise<void> {
  memory.delete(key);
  if (!PERSIST) return;
  try {
    await getSupabaseAdmin().from('search_cache').delete().eq('query_norm', key);
  } catch (error) {
    warnOnce(error);
  }
}

/** Best-effort housekeeping for old cache rows (called at startup). */
export async function pruneSearchCache(maxAgeMs = 7 * 24 * 60 * 60 * 1000): Promise<number> {
  if (!PERSIST) return 0;
  const cutoff = new Date(Date.now() - maxAgeMs).toISOString();
  try {
    const { data, error } = await getSupabaseAdmin()
      .from('search_cache')
      .delete()
      .lt('created_at', cutoff)
      .select('query_norm');
    if (error) throw error;
    return data?.length ?? 0;
  } catch (error) {
    warnOnce(error);
    return 0;
  }
}

/** Clear the in-memory cache (used by tests). */
export function clearSearchStoreForTests(): void {
  memory.clear();
  warned = false;
}
