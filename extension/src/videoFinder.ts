const PLAYER_CONTAINER_SELECTORS = [
  '[data-uia="player"]',
  '[data-uia="video-canvas"]',
  '.watch-video',
  '.watch-video--player-view',
  '.NFPlayer',
  '.player',
].join(',');

/**
 * Pick the Netflix title currently playing rather than a muted hover preview.
 * Prefers a video inside the player/fullscreen container and the largest one.
 */
export function pickMainVideo(
  doc: Document,
  fullscreenElement: Element | null,
): HTMLVideoElement | null {
  const candidates = Array.from(doc.querySelectorAll('video'));
  let best: HTMLVideoElement | null = null;
  let bestScore = -1;

  for (const video of candidates) {
    if (!video.isConnected) continue;
    const rect = video.getBoundingClientRect();
    const area = Math.max(0, rect.width) * Math.max(0, rect.height);
    if (area < 4_000) continue;
    const view = doc.defaultView;
    if (view) {
      const style = view.getComputedStyle(video);
      if (style.display === 'none' || style.visibility === 'hidden') continue;
    }

    let score = area;
    if (video.closest(PLAYER_CONTAINER_SELECTORS)) score += 1_000_000_000;
    if (
      fullscreenElement &&
      (fullscreenElement === video || fullscreenElement.contains(video))
    ) {
      score += 2_000_000_000;
    }
    if (Number.isFinite(video.duration) && video.duration > 120) score += 500_000;
    if (!video.paused) score += 50_000;
    if (video.readyState >= 1) score += 10_000;

    if (score > bestScore) {
      bestScore = score;
      best = video;
    }
  }
  return best;
}

/** Poll for the active Netflix video; Netflix swaps/reuses players across episodes. */
export class NetflixVideoWatcher {
  private current: HTMLVideoElement | null = null;
  private timer: number | undefined;

  constructor(
    private readonly onChange: (video: HTMLVideoElement | null) => void,
    private readonly pollMs = 700,
  ) {}

  start(): void {
    if (this.timer !== undefined) return;
    this.scan();
    this.timer = window.setInterval(() => this.scan(), this.pollMs);
  }

  stop(): void {
    if (this.timer !== undefined) window.clearInterval(this.timer);
    this.timer = undefined;
    this.current = null;
  }

  private scan(): void {
    const doc = document as Document & { webkitFullscreenElement?: Element | null };
    const fullscreen = doc.fullscreenElement ?? doc.webkitFullscreenElement ?? null;
    const next = pickMainVideo(document, fullscreen);
    if (next === this.current) return;
    this.current = next;
    this.onChange(next);
  }
}
