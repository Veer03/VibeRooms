import { afterEach, describe, expect, it, vi } from 'vitest';
import { scanEmbeddedPlayerOrigins, scanTabEmbeddedPlayers } from './frameScan';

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

function addFrame(
  src: string,
  width = 800,
  height = 450,
  parent: Element | ShadowRoot = document.body,
): HTMLIFrameElement {
  const frame = document.createElement('iframe');
  frame.setAttribute('src', src);
  setRect(frame, width, height);
  parent.appendChild(frame);
  return frame;
}

afterEach(() => {
  document.body.innerHTML = '';
  vi.unstubAllGlobals();
});

describe('scanEmbeddedPlayerOrigins', () => {
  it('collects large visible cross-origin frames sorted by area and deduped', () => {
    addFrame('https://small-player.example/embed', 400, 300);
    addFrame('https://main-player.example/watch', 1280, 720);
    addFrame('https://main-player.example/other', 640, 360);
    addFrame('https://tiny.example/ad', 100, 100);

    expect(scanEmbeddedPlayerOrigins()).toEqual([
      { origin: 'https://main-player.example', area: 1280 * 720 },
      { origin: 'https://small-player.example', area: 400 * 300 },
    ]);
  });

  it('skips hidden, same-origin, and non-http frames', () => {
    const hidden = addFrame('https://hidden.example/embed');
    hidden.style.display = 'none';
    const invisible = addFrame('https://invisible.example/embed');
    invisible.style.visibility = 'hidden';
    addFrame(`${window.location.origin}/same-origin`);
    addFrame('about:blank', 800, 450);
    addFrame('blob:https://example.com/1234', 800, 450);

    expect(scanEmbeddedPlayerOrigins()).toEqual([]);
  });

  it('finds frames inside open shadow roots and skips the overlay host', () => {
    const host = document.createElement('div');
    document.body.appendChild(host);
    const shadow = host.attachShadow({ mode: 'open' });
    addFrame('https://shadow-player.example/embed', 900, 500, shadow);

    const closedHost = document.createElement('div');
    document.body.appendChild(closedHost);
    const closed = closedHost.attachShadow({ mode: 'closed' });
    addFrame('https://closed-player.example/embed', 900, 500, closed);

    const overlayHost = document.createElement('div');
    overlayHost.id = 'viberooms-netflix-overlay';
    document.body.appendChild(overlayHost);
    const overlayShadow = overlayHost.attachShadow({ mode: 'open' });
    addFrame('https://overlay-player.example/embed', 900, 500, overlayShadow);

    expect(scanEmbeddedPlayerOrigins()).toEqual([
      { origin: 'https://shadow-player.example', area: 900 * 500 },
    ]);
  });

  it('returns at most four candidates', () => {
    for (let index = 0; index < 6; index += 1) {
      addFrame(`https://player-${index}.example/embed`, 400 + index * 10, 300);
    }
    const candidates = scanEmbeddedPlayerOrigins();
    expect(candidates).toHaveLength(4);
    expect(candidates[0]?.origin).toBe('https://player-5.example');
  });
});

describe('scanTabEmbeddedPlayers', () => {
  it('merges frame results, filters top/builtin origins, and sorts by area', async () => {
    const calls: unknown[] = [];
    vi.stubGlobal('chrome', {
      runtime: {},
      scripting: {
        executeScript: (
          injection: unknown,
          done?: (results: Array<{ frameId: number; result: unknown }>) => void,
        ) => {
          calls.push(injection);
          done?.([
            {
              frameId: 0,
              result: [
                { origin: 'https://player.example', area: 500_000 },
                { origin: 'https://www.netflix.com', area: 900_000 },
              ],
            },
            {
              frameId: 4,
              result: [
                { origin: 'https://cdn-player.example', area: 900_000 },
                { origin: 'https://player.example', area: 700_000 },
                { origin: 'https://top.example', area: 999_999 },
                { origin: 'not a url', area: 1 },
              ],
            },
          ]);
        },
      },
    });

    await expect(scanTabEmbeddedPlayers(12, 'https://top.example')).resolves.toEqual([
      'https://cdn-player.example',
      'https://player.example',
    ]);
    expect(calls).toEqual([
      {
        target: { tabId: 12, allFrames: true },
        func: scanEmbeddedPlayerOrigins,
      },
    ]);
  });

  it('returns an empty list when injection fails', async () => {
    vi.stubGlobal('chrome', {
      runtime: {},
      scripting: {
        executeScript: () => {
          throw new Error('Cannot access contents of the page');
        },
      },
    });
    await expect(scanTabEmbeddedPlayers(12, 'https://top.example')).resolves.toEqual([]);
  });
});
