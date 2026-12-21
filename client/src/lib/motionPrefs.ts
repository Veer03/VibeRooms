import { useEffect, useState } from 'react';

export type MotionTier = 'fresh' | 'familiar' | 'fluent';

const STORAGE_KEY = 'vr-motion-frequency';

/** Fresh controls get the full flourish, familiar ones calm down, fluent ones just give feedback. */
export function tierForCount(count: number): MotionTier {
  if (count <= 0) return 'fresh';
  if (count < 3) return 'familiar';
  return 'fluent';
}

function readMap(): Record<string, number> {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const map: Record<string, number> = {};
    for (const [key, value] of Object.entries(parsed as Record<string, unknown>)) {
      if (typeof value === 'number' && Number.isFinite(value) && value >= 0) map[key] = value;
    }
    return map;
  } catch {
    return {};
  }
}

export function readMotionCount(key: string): number {
  return readMap()[key] ?? 0;
}

/** Records one use and returns how many times the control had been used before it. */
export function recordMotionUse(key: string): number {
  const map = readMap();
  const previous = map[key] ?? 0;
  map[key] = previous + 1;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(map));
  } catch {
    // Private modes can block storage; motion still adapts for this visit via the return value.
  }
  return previous;
}

export function tierForUse(key: string): MotionTier {
  return tierForCount(readMotionCount(key));
}

function prefersReducedMotion(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

/**
 * Adapts a repeatable flourish to how often this visitor has opened it.
 * Returns the tier based on uses *before* the current one, so the first open is fresh.
 */
export function useMotionTier(key: string, active: boolean): MotionTier {
  const [tier, setTier] = useState<MotionTier>(() => (active ? tierForUse(key) : 'fresh'));

  useEffect(() => {
    if (!active) return;
    const previous = recordMotionUse(key);
    setTier(prefersReducedMotion() ? 'fluent' : tierForCount(previous));
  }, [key, active]);

  return tier;
}
