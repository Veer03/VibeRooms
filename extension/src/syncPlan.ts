import type { NetflixSyncPayload } from '@viberooms/shared';

/** Correct drift with a seek once it passes this much. */
export const DEFAULT_DRIFT_SEEK_THRESHOLD_MS = 1_200;
/** While playing, advertise our position this often so stragglers catch up. */
export const PLAYING_HEARTBEAT_MS = 6_000;
/** Paused positions don't drift, so a slower heartbeat is enough. */
export const PAUSED_HEARTBEAT_MS = 20_000;

export type LocalPlayback = {
  positionMs: number;
  paused: boolean;
  durationMs?: number | null;
};

export type RemoteSyncPlan = {
  /** Position the player should be at right now on the room timeline (ms). */
  targetPositionMs: number;
  /** Positive when the remote is ahead of us. */
  driftMs: number;
  seek: boolean;
  play: boolean;
  pause: boolean;
};

export type SyncClock = {
  /** Local Date.now() when the update is being applied. */
  localNowMs: number;
  /** background clockOffsetMs = serverNow - localNow. */
  clockOffsetMs: number;
  thresholdMs?: number;
  /** Always seek (used when a fresh video element needs to catch up). */
  forceSeek?: boolean;
};

export function serverNowFromLocal(localNowMs: number, clockOffsetMs: number): number {
  return localNowMs + clockOffsetMs;
}

/** Project the server's reported position forward to now using the shared clock. */
export function computeTargetPositionMs(
  payload: Pick<NetflixSyncPayload, 'positionMs' | 'playing' | 'at'>,
  localNowMs: number,
  clockOffsetMs: number,
  durationMs?: number | null,
): number {
  const elapsed = payload.playing
    ? Math.max(0, serverNowFromLocal(localNowMs, clockOffsetMs) - payload.at)
    : 0;
  let target = payload.positionMs + elapsed;
  if (typeof durationMs === 'number' && Number.isFinite(durationMs) && durationMs > 0) {
    target = Math.max(0, Math.min(durationMs, target));
  } else {
    target = Math.max(0, target);
  }
  return target;
}

/** Decide how a player should react to a room playback update. */
export function planRemoteSync(
  payload: Pick<NetflixSyncPayload, 'action' | 'positionMs' | 'playing' | 'at'>,
  local: LocalPlayback,
  clock: SyncClock,
): RemoteSyncPlan {
  const targetPositionMs = computeTargetPositionMs(
    payload,
    clock.localNowMs,
    clock.clockOffsetMs,
    local.durationMs,
  );
  const driftMs = targetPositionMs - local.positionMs;
  const threshold = clock.thresholdMs ?? DEFAULT_DRIFT_SEEK_THRESHOLD_MS;
  const seek =
    Boolean(clock.forceSeek) ||
    payload.action === 'seek' ||
    Math.abs(driftMs) >= threshold;
  return {
    targetPositionMs,
    driftMs,
    seek,
    play: payload.playing && local.paused,
    pause: !payload.playing && !local.paused,
  };
}

export function heartbeatIntervalMs(playing: boolean): number {
  return playing ? PLAYING_HEARTBEAT_MS : PAUSED_HEARTBEAT_MS;
}

export function shouldSendHeartbeat(
  lastSentAtMs: number,
  localNowMs: number,
  playing: boolean,
): boolean {
  return localNowMs - lastSentAtMs >= heartbeatIntervalMs(playing);
}
