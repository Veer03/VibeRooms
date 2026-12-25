import { describe, expect, it } from 'vitest';
import {
  DEFAULT_DRIFT_SEEK_THRESHOLD_MS,
  PAUSED_HEARTBEAT_MS,
  PLAYING_HEARTBEAT_MS,
  computeTargetPositionMs,
  heartbeatIntervalMs,
  planRemoteSync,
  serverNowFromLocal,
  shouldSendHeartbeat,
} from './syncPlan';

const basePayload = {
  action: 'play' as const,
  positionMs: 10_000,
  playing: true,
  at: 50_000,
};

describe('syncPlan', () => {
  it('converts local time to server time with the clock offset', () => {
    expect(serverNowFromLocal(1_000, 250)).toBe(1_250);
    expect(serverNowFromLocal(1_000, -250)).toBe(750);
  });

  it('projects the reported position forward while playing', () => {
    // server now = 51_500, so 1.5s have elapsed since payload.at.
    expect(computeTargetPositionMs(basePayload, 51_250, 250)).toBe(11_500);
    // A stale local clock with a positive offset still projects correctly.
    expect(computeTargetPositionMs(basePayload, 50_000, 1_500)).toBe(11_500);
  });

  it('does not project paused payloads and never reports negative positions', () => {
    expect(computeTargetPositionMs({ ...basePayload, playing: false }, 99_000, 0)).toBe(10_000);
    expect(
      computeTargetPositionMs({ ...basePayload, positionMs: 100, playing: true }, 49_000, 0),
    ).toBe(100);
    expect(
      computeTargetPositionMs({ ...basePayload, positionMs: -500, playing: false }, 60_000, 0),
    ).toBe(0);
  });

  it('clamps the target to the video duration when known', () => {
    expect(computeTargetPositionMs(basePayload, 110_000, 0, 60_000)).toBe(60_000);
    expect(computeTargetPositionMs(basePayload, 51_000, 0, 0)).toBe(11_000);
    expect(computeTargetPositionMs(basePayload, 51_000, 0, Number.NaN)).toBe(11_000);
  });

  it('plans seek + play for a paused remote player that is behind', () => {
    const plan = planRemoteSync(
      { ...basePayload, action: 'seek', positionMs: 40_000, playing: true, at: 50_000 },
      { positionMs: 10_000, paused: true, durationMs: 300_000 },
      { localNowMs: 51_000, clockOffsetMs: 0 },
    );
    expect(plan.targetPositionMs).toBe(41_000);
    expect(plan.driftMs).toBe(31_000);
    expect(plan.seek).toBe(true);
    expect(plan.play).toBe(true);
    expect(plan.pause).toBe(false);
  });

  it('plans pause without seeking when the remote pauses near our position', () => {
    const plan = planRemoteSync(
      { ...basePayload, action: 'pause', positionMs: 20_000, playing: false, at: 50_000 },
      { positionMs: 20_500, paused: false, durationMs: 300_000 },
      { localNowMs: 60_000, clockOffsetMs: 0 },
    );
    expect(plan.targetPositionMs).toBe(20_000);
    expect(plan.driftMs).toBe(-500);
    expect(plan.seek).toBe(false);
    expect(plan.pause).toBe(true);
    expect(plan.play).toBe(false);
  });

  it('seeks only when drift passes the threshold unless forced', () => {
    const justUnder = planRemoteSync(
      { ...basePayload, action: 'sync', positionMs: 10_000, playing: true, at: 50_000 },
      { positionMs: 11_199, paused: false },
      { localNowMs: 50_000, clockOffsetMs: 0 },
    );
    expect(justUnder.driftMs).toBe(-1_199);
    expect(justUnder.seek).toBe(false);

    const atThreshold = planRemoteSync(
      { ...basePayload, action: 'sync', positionMs: 10_000, playing: true, at: 50_000 },
      { positionMs: 11_200, paused: false },
      { localNowMs: 50_000, clockOffsetMs: 0 },
    );
    expect(atThreshold.driftMs).toBe(-DEFAULT_DRIFT_SEEK_THRESHOLD_MS);
    expect(atThreshold.seek).toBe(true);

    const forced = planRemoteSync(
      { ...basePayload, action: 'sync', positionMs: 10_000, playing: true, at: 50_000 },
      { positionMs: 10_000, paused: false },
      { localNowMs: 50_000, clockOffsetMs: 0, forceSeek: true },
    );
    expect(forced.seek).toBe(true);
  });

  it('honours a custom threshold and does not re-issue play/pause when settled', () => {
    const custom = planRemoteSync(
      { ...basePayload, action: 'sync', positionMs: 10_000, playing: true, at: 50_000 },
      { positionMs: 10_400, paused: false },
      { localNowMs: 50_000, clockOffsetMs: 0, thresholdMs: 300 },
    );
    expect(custom.seek).toBe(true);
    expect(custom.play).toBe(false);
    expect(custom.pause).toBe(false);

    const settled = planRemoteSync(
      { ...basePayload, action: 'play', positionMs: 10_000, playing: true, at: 50_000 },
      { positionMs: 10_000, paused: false },
      { localNowMs: 50_000, clockOffsetMs: 0 },
    );
    expect(settled.seek).toBe(false);
    expect(settled.play).toBe(false);
    expect(settled.pause).toBe(false);
  });

  it('schedules heartbeats faster while playing than while paused', () => {
    expect(heartbeatIntervalMs(true)).toBe(PLAYING_HEARTBEAT_MS);
    expect(heartbeatIntervalMs(false)).toBe(PAUSED_HEARTBEAT_MS);
    expect(PLAYING_HEARTBEAT_MS).toBeLessThan(PAUSED_HEARTBEAT_MS);

    const start = 1_000_000;
    expect(shouldSendHeartbeat(start, start + PLAYING_HEARTBEAT_MS - 1, true)).toBe(false);
    expect(shouldSendHeartbeat(start, start + PLAYING_HEARTBEAT_MS, true)).toBe(true);
    expect(shouldSendHeartbeat(start, start + PLAYING_HEARTBEAT_MS, false)).toBe(false);
    expect(shouldSendHeartbeat(start, start + PAUSED_HEARTBEAT_MS, false)).toBe(true);
  });
});
