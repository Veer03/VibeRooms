import type { NetflixSyncAction, NetflixSyncPayload } from '@viberooms/shared';
import { planRemoteSync, shouldSendHeartbeat } from './syncPlan';

export type SyncControllerCallbacks = {
  onSendSync: (action: NetflixSyncAction, positionMs: number, playing: boolean) => void;
  onHint?: (text: string | null) => void;
};

const SUPPRESS_PLAY_PAUSE_MS = 900;
const SUPPRESS_SEEK_TIMEOUT_MS = 3_000;
const IGNORE_REMOTE_AFTER_LOCAL_ACTION_MS = 600;
const HEARTBEAT_TICK_MS = 1_000;
const HEARTBEAT_GRACE_MS = 2_500;

type PendingRemote = {
  payload: NetflixSyncPayload;
  clockOffsetMs: number;
  forceSeek: boolean;
};

/**
 * Bridges one <video> element to room playback sync:
 * - forwards user play/pause/seek + periodic drift heartbeats
 * - applies remote updates at the right shared-clock position
 * - suppresses echoes caused by our own programmatic play/pause/seek calls
 */
export class NetflixSyncController {
  private video: HTMLVideoElement | null = null;
  private active = false;
  private suppressPlayPauseUntil = 0;
  private suppressSeekEvents = 0;
  private seekSuppressTimer: number | undefined;
  private ignoreRemoteUntil = 0;
  private heartbeatTimer: number | undefined;
  private lastHeartbeatAt = 0;
  private heartbeatReadyAt = 0;
  private pendingRemote: PendingRemote | null = null;
  private blockedPlay: { payload: NetflixSyncPayload; clockOffsetMs: number } | null = null;

  constructor(private readonly callbacks: SyncControllerCallbacks) {}

  start(): void {
    if (this.heartbeatTimer !== undefined) return;
    this.heartbeatTimer = window.setInterval(() => this.tick(), HEARTBEAT_TICK_MS);
  }

  destroy(): void {
    this.setActive(false);
    this.detach();
    if (this.heartbeatTimer !== undefined) window.clearInterval(this.heartbeatTimer);
    this.heartbeatTimer = undefined;
    this.clearSeekSuppressTimer();
  }

  setActive(active: boolean): void {
    if (this.active === active) return;
    this.active = active;
    if (active) {
      this.lastHeartbeatAt = Date.now();
      this.heartbeatReadyAt = Date.now() + HEARTBEAT_GRACE_MS;
    } else {
      this.pendingRemote = null;
      this.blockedPlay = null;
      this.callbacks.onHint?.(null);
    }
  }

  attach(video: HTMLVideoElement | null): void {
    if (video === this.video) return;
    this.detach();
    this.video = video;
    if (!video) return;
    this.suppressPlayPauseUntil = 0;
    this.suppressSeekEvents = 0;
    this.clearSeekSuppressTimer();
    this.lastHeartbeatAt = Date.now();
    this.heartbeatReadyAt = Date.now() + HEARTBEAT_GRACE_MS;
    video.addEventListener('play', this.onPlay);
    video.addEventListener('pause', this.onPause);
    video.addEventListener('seeked', this.onSeeked);
    video.addEventListener('loadedmetadata', this.onLoadedMetadata);
    if (this.pendingRemote) this.flushPendingRemote();
  }

  detach(): void {
    const video = this.video;
    if (!video) return;
    video.removeEventListener('play', this.onPlay);
    video.removeEventListener('pause', this.onPause);
    video.removeEventListener('seeked', this.onSeeked);
    video.removeEventListener('loadedmetadata', this.onLoadedMetadata);
    this.video = null;
    this.clearSeekSuppressTimer();
    this.blockedPlay = null;
    this.callbacks.onHint?.(null);
  }

  applyRemote(
    payload: NetflixSyncPayload,
    clockOffsetMs: number,
    opts?: { forceSeek?: boolean },
  ): void {
    if (!this.active) return;
    if (Date.now() < this.ignoreRemoteUntil) return;
    this.blockedPlay = null;
    const forceSeek = opts?.forceSeek ?? false;
    if (!this.video || this.video.readyState < 1) {
      this.pendingRemote = { payload, clockOffsetMs, forceSeek };
      this.callbacks.onHint?.(null);
      return;
    }
    this.pendingRemote = null;
    this.applyPlan(payload, clockOffsetMs, forceSeek);
  }

  /** Retry a remote play() that the browser blocked until the next user gesture. */
  retryBlocked(): void {
    if (!this.active || !this.blockedPlay || !this.video) return;
    const { payload, clockOffsetMs } = this.blockedPlay;
    this.blockedPlay = null;
    if (this.video.readyState < 1) {
      this.pendingRemote = { payload, clockOffsetMs, forceSeek: true };
      return;
    }
    this.applyPlan(payload, clockOffsetMs, true);
  }

  private readonly onLoadedMetadata = (): void => {
    this.flushPendingRemote();
  };

  private flushPendingRemote(): void {
    const pending = this.pendingRemote;
    if (!pending || !this.video || this.video.readyState < 1) return;
    this.pendingRemote = null;
    this.applyPlan(pending.payload, pending.clockOffsetMs, pending.forceSeek);
  }

  private applyPlan(payload: NetflixSyncPayload, clockOffsetMs: number, forceSeek: boolean): void {
    const video = this.video;
    if (!video) return;
    const now = Date.now();
    const durationMs =
      Number.isFinite(video.duration) && video.duration > 0 ? video.duration * 1000 : null;
    const plan = planRemoteSync(
      payload,
      { positionMs: video.currentTime * 1000, paused: video.paused, durationMs },
      { localNowMs: now, clockOffsetMs, forceSeek },
    );
    // Give the freshly applied state time to settle before our next heartbeat.
    this.heartbeatReadyAt = Math.max(this.heartbeatReadyAt, now + 1_200);
    this.lastHeartbeatAt = Math.max(this.lastHeartbeatAt, now);
    if (plan.seek) this.seekLocal(plan.targetPositionMs / 1000);
    if (plan.pause) this.pauseLocal();
    else if (plan.play) this.playLocal(payload, clockOffsetMs);
  }

  private seekLocal(targetSeconds: number): void {
    const video = this.video;
    if (!video) return;
    if (Math.abs(video.currentTime - targetSeconds) < 0.05) return;
    this.suppressSeekEvents += 1;
    this.clearSeekSuppressTimer();
    this.seekSuppressTimer = window.setTimeout(() => {
      this.suppressSeekEvents = 0;
      this.seekSuppressTimer = undefined;
    }, SUPPRESS_SEEK_TIMEOUT_MS);
    try {
      video.currentTime = targetSeconds;
    } catch {
      this.suppressSeekEvents = Math.max(0, this.suppressSeekEvents - 1);
      if (this.suppressSeekEvents === 0) this.clearSeekSuppressTimer();
    }
  }

  private playLocal(payload: NetflixSyncPayload, clockOffsetMs: number): void {
    const video = this.video;
    if (!video) return;
    this.suppressPlayPauseUntil = Date.now() + SUPPRESS_PLAY_PAUSE_MS;
    let result: Promise<void> | undefined;
    try {
      result = video.play();
    } catch {
      result = undefined;
    }
    if (result && typeof result.then === 'function') {
      result
        .then(() => {
          if (this.blockedPlay?.payload === payload) this.blockedPlay = null;
          this.callbacks.onHint?.(null);
        })
        .catch(() => {
          this.blockedPlay = { payload, clockOffsetMs };
          this.callbacks.onHint?.('Press play on the Netflix player to rejoin room sync.');
        });
    }
  }

  private pauseLocal(): void {
    const video = this.video;
    if (!video) return;
    this.suppressPlayPauseUntil = Date.now() + SUPPRESS_PLAY_PAUSE_MS;
    video.pause();
  }

  private readonly onPlay = (): void => {
    if (!this.active || !this.video) return;
    if (Date.now() < this.suppressPlayPauseUntil) return;
    this.blockedPlay = null;
    this.callbacks.onHint?.(null);
    this.ignoreRemoteUntil = Date.now() + IGNORE_REMOTE_AFTER_LOCAL_ACTION_MS;
    this.emitLocal('play', this.video);
  };

  private readonly onPause = (): void => {
    if (!this.active || !this.video) return;
    if (Date.now() < this.suppressPlayPauseUntil) return;
    this.ignoreRemoteUntil = Date.now() + IGNORE_REMOTE_AFTER_LOCAL_ACTION_MS;
    this.emitLocal('pause', this.video);
  };

  private readonly onSeeked = (): void => {
    if (!this.active || !this.video) return;
    if (this.suppressSeekEvents > 0) {
      this.suppressSeekEvents -= 1;
      if (this.suppressSeekEvents === 0) this.clearSeekSuppressTimer();
      return;
    }
    this.ignoreRemoteUntil = Date.now() + IGNORE_REMOTE_AFTER_LOCAL_ACTION_MS;
    this.emitLocal('seek', this.video);
  };

  private emitLocal(action: NetflixSyncAction, video: HTMLVideoElement): void {
    this.lastHeartbeatAt = Date.now();
    this.callbacks.onSendSync(
      action,
      Math.max(0, Math.round(video.currentTime * 1000)),
      !video.paused,
    );
  }

  private tick(): void {
    if (!this.active) return;
    const video = this.video;
    if (!video || video.readyState < 2) return;
    if (!Number.isFinite(video.duration) || video.duration <= 0) return;
    const now = Date.now();
    if (now < this.heartbeatReadyAt) return;
    const playing = !video.paused;
    if (!playing && video.currentTime <= 0.25) return;
    if (!shouldSendHeartbeat(this.lastHeartbeatAt, now, playing)) return;
    this.lastHeartbeatAt = now;
    this.callbacks.onSendSync(
      'sync',
      Math.max(0, Math.round(video.currentTime * 1000)),
      playing,
    );
  }

  private clearSeekSuppressTimer(): void {
    if (this.seekSuppressTimer !== undefined) {
      window.clearTimeout(this.seekSuppressTimer);
      this.seekSuppressTimer = undefined;
    }
  }
}
