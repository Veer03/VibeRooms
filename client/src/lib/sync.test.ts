import { describe, expect, it } from 'vitest';
import type { PlaybackState } from '@viberooms/shared';
import {
  DEFAULT_DRIFT_THRESHOLD_SECONDS,
  DRIFT_CHECK_INTERVAL_MS,
  medianOffset,
  shouldResync,
  targetSeconds,
} from './sync';

const playback: PlaybackState = {
  status: 'playing',
  song: null,
  source: { source: 'youtube', sourceId: 'abc', durationMs: 100_000, embeddable: true },
  startedAtServerMs: 10_000,
  pausedPositionMs: null,
};

describe('clock sync', () => {
  it('takes the median of samples', () => {
    expect(medianOffset([10, 30, 20])).toBe(20);
    expect(medianOffset([10, 20, 30, 40])).toBe(25);
    expect(medianOffset([])).toBe(0);
  });

  it('computes target seconds from server time', () => {
    expect(targetSeconds(playback, 2_000, 3_000)).toBe(0);
    expect(targetSeconds(playback, 0, 15_000)).toBe(5);
    expect(targetSeconds(playback, -5_000, 15_000)).toBe(0);
  });

  it('uses paused position when paused', () => {
    expect(targetSeconds({ ...playback, status: 'paused', pausedPositionMs: 12_000 }, 99_000)).toBe(12);
  });

  it('only resyncs past the threshold', () => {
    expect(DEFAULT_DRIFT_THRESHOLD_SECONDS).toBe(1.0);
    expect(DRIFT_CHECK_INTERVAL_MS).toBe(2_000);
    expect(shouldResync(5, playback, 0, 15_000)).toBe(false);
    expect(shouldResync(4.2, playback, 0, 15_000)).toBe(false);
    expect(shouldResync(3.9, playback, 0, 15_000)).toBe(true);
    expect(shouldResync(2.5, playback, 0, 15_000)).toBe(true);
    // 5s of drift is within a 10s threshold (no resync) but past a 3s threshold (resync).
    expect(shouldResync(10, playback, 0, 15_000, 10)).toBe(false);
    expect(shouldResync(10, playback, 0, 15_000, 3)).toBe(true);
  });
});
