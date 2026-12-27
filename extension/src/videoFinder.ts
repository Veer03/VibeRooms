const PLAYER_CONTAINER_SELECTORS = [
  '[data-uia="player"]',
  '[data-uia="video-canvas"]',
  '.watch-video',
  '.watch-video--player-view',
  '.NFPlayer',
  '.player',
].join(',');

function scoreVideo(
  video: HTMLVideoElement,
  doc: Document,
  fullscreenElement: Element | null,
): number {
  if (!video.isConnected) return -1;
  const rect = video.getBoundingClientRect();
  const area = Math.max(0, rect.width) * Math.max(0, rect.height);
  if (area < 4_000) return -1;
  const view = video.ownerDocument.defaultView ?? doc.defaultView;
  if (view) {
    const style = view.getComputedStyle(video);
    if (style.display === 'none' || style.visibility === 'hidden') return -1;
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
  return score;
}

function pickBestVideo(
  videos: HTMLVideoElement[],
  doc: Document,
  fullscreenElement: Element | null,
): HTMLVideoElement | null {
  let best: HTMLVideoElement | null = null;
  let bestScore = -1;
  for (const video of videos) {
    const score = scoreVideo(video, doc, fullscreenElement);
    if (score > bestScore) {
      bestScore = score;
      best = video;
    }
  }
  return best;
}

function collectShadowVideos(root: Document | ShadowRoot, out: HTMLVideoElement[]): void {
  for (const element of Array.from(root.querySelectorAll('*'))) {
    const shadow = element.shadowRoot;
    if (!shadow) continue;
    for (const video of Array.from(shadow.querySelectorAll('video'))) out.push(video);
    collectShadowVideos(shadow, out);
  }
}

/**
 * Pick the video currently playing rather than a muted hover preview.
 * Prefers a video inside the player/fullscreen container and the largest one.
 * Falls back to open shadow roots (custom players) when the light DOM has no
 * qualifying video, keeping Netflix's light-DOM scan fast.
 */
export function pickMainVideo(
  doc: Document,
  fullscreenElement: Element | null,
): HTMLVideoElement | null {
  const direct = pickBestVideo(
    Array.from(doc.querySelectorAll('video')),
    doc,
    fullscreenElement,
  );
  if (direct) return direct;

  const shadowVideos: HTMLVideoElement[] = [];
  collectShadowVideos(doc, shadowVideos);
  if (shadowVideos.length === 0) return null;
  return pickBestVideo(shadowVideos, doc, fullscreenElement);
}

/** Poll for the active video; players swap/reuse videos across episodes and frames. */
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
