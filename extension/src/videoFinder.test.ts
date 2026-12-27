import { afterEach, describe, expect, it, vi } from 'vitest';
import { NetflixVideoWatcher, pickMainVideo } from './videoFinder';

function setRect(element: Element, width: number, height: number) {
  Object.defineProperty(element, 'getBoundingClientRect', {
    configurable: true,
    value: () => ({
      x: 0,
      y: 0,
      left: 0,
      top: 0,
      right: width,
      bottom: height,
      width,
      height,
      toJSON: () => ({}),
    }),
  });
}

function makeVideo({
  width = 1280,
  height = 720,
  duration = Number.NaN,
  paused = true,
  readyState = 0,
}: {
  width?: number;
  height?: number;
  duration?: number;
  paused?: boolean;
  readyState?: number;
} = {}) {
  const video = document.createElement('video');
  setRect(video, width, height);
  Object.defineProperty(video, 'duration', { configurable: true, value: duration });
  Object.defineProperty(video, 'paused', { configurable: true, value: paused });
  Object.defineProperty(video, 'readyState', { configurable: true, value: readyState });
  return video;
}

describe('pickMainVideo', () => {
  afterEach(() => {
    document.body.innerHTML = '';
  });

  it('prefers the large video inside the Netflix player over a hover preview', () => {
    const player = document.createElement('div');
    player.setAttribute('data-uia', 'video-canvas');
    const main = makeVideo({ width: 900, height: 500, duration: 2_400 });
    player.appendChild(main);

    const preview = makeVideo({ width: 1_400, height: 800, duration: 45, paused: false });
    document.body.append(preview, player);

    expect(pickMainVideo(document, null)).toBe(main);
  });

  it('ignores disconnected, tiny, hidden, and zero-size videos', () => {
    const detached = makeVideo();
    const tiny = makeVideo({ width: 40, height: 30 });
    const hidden = makeVideo();
    hidden.style.display = 'none';
    const zero = makeVideo({ width: 0, height: 0 });
    document.body.append(tiny, hidden, zero);

    expect(pickMainVideo(document, null)).toBeNull();
    expect(detached.isConnected).toBe(false);

    const visible = makeVideo({ width: 640, height: 360 });
    document.body.appendChild(visible);
    expect(pickMainVideo(document, null)).toBe(visible);
  });

  it('prefers the fullscreen video and rates playing/longer/ready videos higher', () => {
    const a = makeVideo({ width: 800, height: 450, duration: 60 });
    const b = makeVideo({ width: 800, height: 450, duration: 2_400, paused: false, readyState: 2 });
    document.body.append(a, b);
    expect(pickMainVideo(document, null)).toBe(b);
    expect(pickMainVideo(document, a)).toBe(a);
  });

  it('finds videos inside any of the known player containers', () => {
    const containers = ['[data-uia="player"]', '.watch-video', '.NFPlayer', '.player'];
    for (const selector of containers) {
      document.body.innerHTML = '';
      const container = document.createElement('div');
      if (selector.startsWith('[')) {
        container.setAttribute('data-uia', 'player');
      } else {
        container.className = selector.slice(1);
      }
      const video = makeVideo({ width: 300, height: 200 });
      container.appendChild(video);
      const bigPreview = makeVideo({ width: 1_600, height: 900, paused: false, duration: 5_000 });
      document.body.append(bigPreview, container);
      expect(pickMainVideo(document, null)).toBe(video);
    }
  });

  it('falls back to open shadow roots when the light DOM has no qualifying video', () => {
    const host = document.createElement('div');
    const shadow = host.attachShadow({ mode: 'open' });
    const video = makeVideo({ width: 960, height: 540, duration: 2_400 });
    shadow.appendChild(video);
    document.body.appendChild(host);

    // Non-qualifying light-DOM previews should not block the shadow player.
    document.body.appendChild(makeVideo({ width: 0, height: 0 }));
    document.body.appendChild(makeVideo({ width: 40, height: 30 }));

    expect(pickMainVideo(document, null)).toBe(video);
  });

  it('finds videos in nested open shadow roots and ignores closed ones', () => {
    const outerHost = document.createElement('div');
    const outer = outerHost.attachShadow({ mode: 'open' });
    const innerHost = document.createElement('div');
    const inner = innerHost.attachShadow({ mode: 'open' });
    const nested = makeVideo({ width: 800, height: 450, duration: 1_800 });
    inner.appendChild(nested);
    outer.appendChild(innerHost);
    document.body.appendChild(outerHost);

    const closedHost = document.createElement('div');
    const closed = closedHost.attachShadow({ mode: 'closed' });
    closed.appendChild(makeVideo({ width: 1_920, height: 1_080, duration: 3_000 }));
    document.body.appendChild(closedHost);

    expect(pickMainVideo(document, null)).toBe(nested);
  });

  it('uses a qualifying light-DOM video without scanning shadow roots', () => {
    const light = makeVideo({ width: 640, height: 360 });
    const host = document.createElement('div');
    const shadow = host.attachShadow({ mode: 'open' });
    const shadowVideo = makeVideo({ width: 1_920, height: 1_080, duration: 3_000 });
    shadow.appendChild(shadowVideo);
    document.body.append(light, host);

    expect(pickMainVideo(document, null)).toBe(light);
  });
});

describe('NetflixVideoWatcher', () => {
  afterEach(() => {
    document.body.innerHTML = '';
    vi.useRealTimers();
  });

  it('polls for the active video, avoids duplicate callbacks, and stops cleanly', () => {
    vi.useFakeTimers();
    const onChange = vi.fn<(video: HTMLVideoElement | null) => void>();
    const watcher = new NetflixVideoWatcher(onChange, 100);

    watcher.start();
    // Nothing to report until a video exists.
    expect(onChange).not.toHaveBeenCalled();

    const first = makeVideo({ width: 800, height: 450 });
    document.body.appendChild(first);
    vi.advanceTimersByTime(100);
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenLastCalledWith(first);

    // Same video on the next poll: no callback.
    vi.advanceTimersByTime(200);
    expect(onChange).toHaveBeenCalledTimes(1);

    // Netflix swaps in a bigger player video.
    const second = makeVideo({ width: 1_200, height: 675 });
    document.body.appendChild(second);
    vi.advanceTimersByTime(100);
    expect(onChange).toHaveBeenCalledTimes(2);
    expect(onChange).toHaveBeenLastCalledWith(second);

    // Stopping clears the interval; restarting scans again.
    watcher.stop();
    first.remove();
    second.remove();
    vi.advanceTimersByTime(500);
    expect(onChange).toHaveBeenCalledTimes(2);

    const third = makeVideo({ width: 800, height: 450 });
    document.body.appendChild(third);
    watcher.start();
    expect(onChange).toHaveBeenCalledTimes(3);
    expect(onChange).toHaveBeenLastCalledWith(third);
    watcher.stop();
  });
});
