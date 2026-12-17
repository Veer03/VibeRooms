import type { PlaybackState } from '@viberooms/shared';

export const DEFAULT_DRIFT_THRESHOLD_SECONDS = 1.0;
/** How often each player checks its drift against the room clock. */
export const DRIFT_CHECK_INTERVAL_MS = 2_000;

/** Median of server-clock minus client-clock samples, in milliseconds. */
export function medianOffset(samples: number[]): number {
  if (samples.length === 0) return 0;
  const sorted = [...samples].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0
    ? ((sorted[mid - 1] ?? 0) + (sorted[mid] ?? 0)) / 2
    : (sorted[mid] ?? 0);
}

export function serverNow(offsetMs: number, clientNow = Date.now()): number {
  return clientNow + offsetMs;
}

export function targetSeconds(playback: PlaybackState, offsetMs: number, clientNow = Date.now()): number {
  if (playback.status === 'paused' && playback.pausedPositionMs !== null) {
    return Math.max(0, playback.pausedPositionMs / 1000);
  }
  if (playback.startedAtServerMs === null) return 0;
  return Math.max(0, (serverNow(offsetMs, clientNow) - playback.startedAtServerMs) / 1000);
}

export function shouldResync(
  currentSeconds: number,
  playback: PlaybackState,
  offsetMs: number,
  clientNow = Date.now(),
  threshold = DEFAULT_DRIFT_THRESHOLD_SECONDS,
): boolean {
  return Math.abs(currentSeconds - targetSeconds(playback, offsetMs, clientNow)) > threshold;
}
