import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { NetflixSyncPayload } from '@viberooms/shared';
import { NetflixSyncController } from './syncController';

class FakeVideo {
  currentTime = 0;
  paused = true;
  duration = 300;
  readyState = 2;
  playCalls = 0;
  pauseCalls = 0;
  playOutcome: 'ok' | 'blocked' = 'ok';
  private readonly listeners = new Map<string, Set<EventListener>>();

  addEventListener(type: string, listener: EventListenerOrEventListenerObject): void {
    const fn =
      typeof listener === 'function' ? listener : listener.handleEvent.bind(listener);
    const set = this.listeners.get(type) ?? new Set<EventListener>();
    set.add(fn as EventListener);
    this.listeners.set(type, set);
  }

  removeEventListener(type: string, listener: EventListenerOrEventListenerObject): void {
    const fn =
      typeof listener === 'function' ? listener : listener.handleEvent.bind(listener);
    this.listeners.get(type)?.delete(fn as EventListener);
  }

  listenerCount(type: string): number {
    return this.listeners.get(type)?.size ?? 0;
  }

  dispatch(type: string): void {
    for (const listener of [...(this.listeners.get(type) ?? [])]) {
      listener.call(this, new Event(type));
    }
  }

  play(): Promise<void> {
    this.playCalls += 1;
    if (this.playOutcome === 'blocked') {
      return Promise.reject(new Error('NotAllowedError'));
    }
    this.paused = false;
    this.dispatch('play');
    return Promise.resolve();
  }

  pause(): void {
    this.pauseCalls += 1;
    if (this.paused) return;
    this.paused = true;
    this.dispatch('pause');
  }

  asVideo(): HTMLVideoElement {
    return this as unknown as HTMLVideoElement;
  }
}

function syncPayload(overrides: Partial<NetflixSyncPayload> = {}): NetflixSyncPayload {
  return {
    roomId: 'room-1',
    fromId: 'guest-2',
    fromNickname: 'Sam',
    action: 'play',
    positionMs: 10_000,
    playing: true,
    at: Date.now(),
    ...overrides,
  };
}

async function flushMicrotasks(): Promise<void> {
  await Promise.resolve();
  await Promise.resolve();
}

describe('NetflixSyncController', () => {
  const controllers: NetflixSyncController[] = [];

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(100_000);
  });

  afterEach(() => {
    for (const controller of controllers.splice(0)) controller.destroy();
    vi.useRealTimers();
  });

  function createController() {
    const onSendSync = vi.fn<
      (action: 'play' | 'pause' | 'seek' | 'sync', positionMs: number, playing: boolean) => void
    >();
    const onHint = vi.fn<(text: string | null) => void>();
    const controller = new NetflixSyncController({ onSendSync, onHint });
    controllers.push(controller);
    return { controller, onSendSync, onHint };
  }

  it('forwards local play, pause, and seek events only while active and attached', () => {
    const { controller, onSendSync } = createController();
    const video = new FakeVideo();

    controller.attach(video.asVideo());
    expect(video.listenerCount('play')).toBe(1);
    expect(video.listenerCount('pause')).toBe(1);
    expect(video.listenerCount('seeked')).toBe(1);
    expect(video.listenerCount('loadedmetadata')).toBe(1);

    // Inactive by default: local events are ignored.
    video.currentTime = 5;
    video.paused = false;
    video.dispatch('play');
    expect(onSendSync).not.toHaveBeenCalled();

    controller.setActive(true);
    video.currentTime = 12.3456;
    video.dispatch('play');
    expect(onSendSync).toHaveBeenLastCalledWith('play', 12_346, true);

    video.paused = true;
    video.dispatch('pause');
    expect(onSendSync).toHaveBeenLastCalledWith('pause', 12_346, false);

    video.currentTime = 42;
    video.dispatch('seeked');
    expect(onSendSync).toHaveBeenLastCalledWith('seek', 42_000, false);

    // Remote updates are ignored briefly right after a local action.
    const callsAfterLocal = onSendSync.mock.calls.length;
    controller.applyRemote(
      syncPayload({ action: 'seek', positionMs: 90_000, playing: false }),
      0,
      { forceSeek: true },
    );
    expect(video.currentTime).toBe(42);
    expect(onSendSync).toHaveBeenCalledTimes(callsAfterLocal);

    // After the grace window, remote updates apply again.
    vi.advanceTimersByTime(601);
    controller.applyRemote(
      syncPayload({ action: 'seek', positionMs: 90_000, playing: false }),
      0,
      { forceSeek: true },
    );
    expect(video.currentTime).toBe(90);

    // Detaching removes listeners and stops forwarding.
    controller.detach();
    expect(video.listenerCount('play')).toBe(0);
    expect(video.listenerCount('pause')).toBe(0);
    expect(video.listenerCount('seeked')).toBe(0);
    expect(video.listenerCount('loadedmetadata')).toBe(0);
    const callsAfterDetach = onSendSync.mock.calls.length;
    video.currentTime = 100;
    video.dispatch('seeked');
    expect(onSendSync).toHaveBeenCalledTimes(callsAfterDetach);

    // Inactive controllers ignore remote updates entirely.
    controller.setActive(false);
    controller.applyRemote(
      syncPayload({ action: 'seek', positionMs: 5_000, playing: true }),
      0,
      { forceSeek: true },
    );
    expect(video.currentTime).toBe(100);
  });

  it('applies remote play and pause at the shared-clock position without echoing', async () => {
    const { controller, onSendSync, onHint } = createController();
    const video = new FakeVideo();
    controller.setActive(true);
    controller.attach(video.asVideo());

    // Play at 99_000ms with clock offset +500 means server now is 100_500ms:
    // 1.5s have elapsed since the update, so target is 21_500ms.
    controller.applyRemote(
      syncPayload({ action: 'play', positionMs: 20_000, playing: true, at: 99_000 }),
      500,
      { forceSeek: true },
    );
    expect(video.currentTime).toBe(21.5);
    expect(video.playCalls).toBe(1);
    expect(video.paused).toBe(false);
    await flushMicrotasks();
    expect(onSendSync).not.toHaveBeenCalled();
    expect(onHint).toHaveBeenLastCalledWith(null);

    // A remote pause at our position pauses without seeking and without echo.
    video.currentTime = 21.5;
    controller.applyRemote(
      syncPayload({ action: 'pause', positionMs: 21_500, playing: false, at: 99_000 }),
      500,
    );
    expect(video.pauseCalls).toBe(1);
    expect(video.paused).toBe(true);
    expect(onSendSync).not.toHaveBeenCalled();

    // Once the suppression window passes, a local pause is reported again.
    vi.advanceTimersByTime(1_000);
    video.paused = false;
    video.currentTime = 30;
    controller.applyRemote(
      syncPayload({ action: 'sync', positionMs: 30_000, playing: false, at: 99_000 }),
      500,
    );
    expect(video.paused).toBe(true);
    await flushMicrotasks();
    vi.advanceTimersByTime(1_000);
    video.paused = false;
    video.dispatch('play');
    expect(onSendSync).toHaveBeenCalledTimes(1);
    expect(onSendSync).toHaveBeenLastCalledWith('play', 30_000, true);
  });

  it('buffers a remote update until metadata is ready and flushes it on load', () => {
    const { controller } = createController();
    controller.setActive(true);
    const video = new FakeVideo();
    video.readyState = 0;
    controller.attach(video.asVideo());

    controller.applyRemote(
      syncPayload({ action: 'play', positionMs: 10_000, playing: true }),
      0,
      { forceSeek: true },
    );
    expect(video.playCalls).toBe(0);
    expect(video.currentTime).toBe(0);

    video.readyState = 1;
    video.dispatch('loadedmetadata');
    // time hasn't advanced since the payload was created.
    expect(video.currentTime).toBe(10);
    expect(video.playCalls).toBe(1);
    expect(video.paused).toBe(false);

    // A remote update that arrives before any video is attached is applied on attach.
    const second = createController();
    second.controller.setActive(true);
    second.controller.applyRemote(
      syncPayload({ action: 'seek', positionMs: 55_000, playing: false }),
      0,
      { forceSeek: true },
    );
    const lateVideo = new FakeVideo();
    second.controller.attach(lateVideo.asVideo());
    expect(lateVideo.currentTime).toBe(55);
    expect(lateVideo.playCalls).toBe(0);
  });

  it('shows a hint when autoplay is blocked and retries on the next user gesture', async () => {
    const { controller, onHint } = createController();
    const video = new FakeVideo();
    video.playOutcome = 'blocked';
    controller.setActive(true);
    controller.attach(video.asVideo());

    controller.applyRemote(
      syncPayload({ action: 'play', positionMs: 12_000, playing: true }),
      0,
      { forceSeek: true },
    );
    await flushMicrotasks();
    expect(video.paused).toBe(true);
    expect(video.currentTime).toBe(12);
    expect(onHint).toHaveBeenLastCalledWith(
      'Press play on the Netflix player to rejoin room sync.',
    );

    video.playOutcome = 'ok';
    controller.retryBlocked();
    expect(video.playCalls).toBe(2);
    expect(video.paused).toBe(false);
    expect(video.currentTime).toBe(12);
    await flushMicrotasks();
    expect(onHint).toHaveBeenLastCalledWith(null);

    // No blocked play pending: retry is a no-op.
    controller.retryBlocked();
    expect(video.playCalls).toBe(2);
  });

  it('sends periodic drift heartbeats faster while playing than while paused', async () => {
    const { controller, onSendSync } = createController();
    const video = new FakeVideo();
    video.currentTime = 30;
    video.paused = false;
    controller.setActive(true);
    controller.attach(video.asVideo());
    controller.start();

    // 2.5s grace after attach/setActive; the first eligible tick is 3s in.
    await vi.advanceTimersByTimeAsync(2_500);
    expect(onSendSync).not.toHaveBeenCalled();

    // Playing heartbeat needs 6s since the last heartbeat (attach at t=0).
    await vi.advanceTimersByTimeAsync(3_499);
    expect(onSendSync).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(onSendSync).toHaveBeenCalledTimes(1);
    expect(onSendSync).toHaveBeenLastCalledWith('sync', 30_000, true);

    // Next playing heartbeat 6s later.
    await vi.advanceTimersByTimeAsync(5_999);
    expect(onSendSync).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(onSendSync).toHaveBeenCalledTimes(2);

    // Paused heartbeats use the 20s interval.
    video.paused = true;
    video.currentTime = 40;
    await vi.advanceTimersByTimeAsync(19_999);
    expect(onSendSync).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(1);
    expect(onSendSync).toHaveBeenCalledTimes(3);
    expect(onSendSync).toHaveBeenLastCalledWith('sync', 40_000, false);
  });

  it('skips heartbeats before playback starts or when duration is unknown', async () => {
    const { controller, onSendSync } = createController();
    const video = new FakeVideo();
    video.paused = true;
    video.currentTime = 0;
    controller.setActive(true);
    controller.attach(video.asVideo());
    controller.start();

    await vi.advanceTimersByTimeAsync(30_000);
    expect(onSendSync).not.toHaveBeenCalled();

    video.paused = false;
    video.currentTime = 12;
    video.duration = Number.POSITIVE_INFINITY;
    await vi.advanceTimersByTimeAsync(30_000);
    expect(onSendSync).not.toHaveBeenCalled();

    video.duration = 300;
    await vi.advanceTimersByTimeAsync(6_000);
    expect(onSendSync).toHaveBeenCalledWith('sync', 12_000, true);

    // setActive(false) clears any hint and pauses the heartbeat.
    controller.setActive(false);
    const calls = onSendSync.mock.calls.length;
    await vi.advanceTimersByTimeAsync(60_000);
    expect(onSendSync).toHaveBeenCalledTimes(calls);
  });

  it('destroy removes listeners, timers, and clears remote state', () => {
    const { controller, onHint } = createController();
    const video = new FakeVideo();
    controller.setActive(true);
    controller.attach(video.asVideo());
    controller.start();

    controller.destroy();
    expect(video.listenerCount('play')).toBe(0);
    expect(video.listenerCount('pause')).toBe(0);
    expect(video.listenerCount('seeked')).toBe(0);
    expect(video.listenerCount('loadedmetadata')).toBe(0);
    expect(onHint).toHaveBeenLastCalledWith(null);
  });
});
