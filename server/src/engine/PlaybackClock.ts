import type { PlaybackState } from '@viberooms/shared';

export const SONG_GAP_MS = 1_500;

/** Milliseconds into the current song at a given server time. */
export function positionMsAt(playback: PlaybackState, serverNow: number): number {
  if (playback.status === 'paused' && playback.pausedPositionMs !== null) {
    return Math.max(0, playback.pausedPositionMs);
  }
  if (playback.startedAtServerMs === null) return 0;
  return Math.max(0, serverNow - playback.startedAtServerMs);
}

export function targetSecondsAt(playback: PlaybackState, serverNow: number): number {
  return positionMsAt(playback, serverNow) / 1000;
}

export function isFinished(playback: PlaybackState, serverNow: number, gapMs = SONG_GAP_MS): boolean {
  if (playback.status !== 'playing' || !playback.source || playback.startedAtServerMs === null) {
    return false;
  }
  return serverNow >= playback.startedAtServerMs + playback.source.durationMs + gapMs;
}
