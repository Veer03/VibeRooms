import { BUILTIN_SITE_ORIGIN, parseSiteOrigin } from './siteAccess';

export type EmbeddedPlayerCandidate = {
  origin: string;
  area: number;
};

const MAX_EMBEDDED_PLAYER_CANDIDATES = 4;

/**
 * Runs inside the inspected tab via chrome.scripting.executeScript, so it
 * must stay fully self-contained: no references to outer functions/constants.
 * It collects visible, large http(s) frame origins from this document, open
 * shadow roots, and accessible same-origin child documents.
 */
export function scanEmbeddedPlayerOrigins(): EmbeddedPlayerCandidate[] {
  const MIN_AREA = 40_000;
  const MAX_CANDIDATES = 4;
  const found = new Map<string, number>();
  const selfOrigin = location.origin;
  const seen = new Set<Document | ShadowRoot>();

  const addFrame = (frame: Element): void => {
    try {
      const rect = frame.getBoundingClientRect();
      const area = Math.max(0, rect.width) * Math.max(0, rect.height);
      if (area < MIN_AREA) return;
      const view = frame.ownerDocument.defaultView;
      if (view) {
        const style = view.getComputedStyle(frame);
        if (style.display === 'none' || style.visibility === 'hidden') return;
      }
      const raw =
        frame.getAttribute('src') || (frame as HTMLIFrameElement).src || '';
      if (!raw) return;
      const url = new URL(raw, frame.ownerDocument.baseURI);
      if (url.protocol !== 'http:' && url.protocol !== 'https:') return;
      if (url.origin === selfOrigin) return;
      const previous = found.get(url.origin) ?? 0;
      if (area > previous) found.set(url.origin, area);
    } catch {
      // Ignore malformed URLs or detached frames.
    }
  };

  const walk = (root: Document | ShadowRoot): void => {
    if (seen.has(root)) return;
    seen.add(root);
    for (const element of Array.from(root.querySelectorAll('*'))) {
      if (element.id === 'viberooms-netflix-overlay') continue;
      if (element.shadowRoot) walk(element.shadowRoot);
      const tag = element.tagName;
      if (tag !== 'IFRAME' && tag !== 'FRAME') continue;
      addFrame(element);
      let childDocument: Document | null = null;
      try {
        childDocument = (element as HTMLIFrameElement).contentDocument;
      } catch {
        childDocument = null;
      }
      if (childDocument) walk(childDocument);
    }
  };

  walk(document);

  return Array.from(found, ([origin, area]) => ({ origin, area }))
    .sort((a, b) => b.area - a.area)
    .slice(0, MAX_CANDIDATES);
}

/**
 * Ask every frame we can reach for visible embedded iframe origins and merge
 * them, excluding the top site itself and the built-in Netflix origin.
 */
export function scanTabEmbeddedPlayers(tabId: number, topOrigin: string): Promise<string[]> {
  return new Promise((resolve) => {
    try {
      chrome.scripting.executeScript(
        { target: { tabId, allFrames: true }, func: scanEmbeddedPlayerOrigins },
        (results) => {
          void chrome.runtime.lastError;
          const frames = Array.isArray(results) ? results : [];
          const areas = new Map<string, number>();
          for (const frame of frames) {
            const candidates = frame?.result;
            if (!Array.isArray(candidates)) continue;
            for (const candidate of candidates) {
              if (!candidate || typeof candidate.origin !== 'string') continue;
              const origin = parseSiteOrigin(candidate.origin);
              if (!origin || origin === topOrigin || origin === BUILTIN_SITE_ORIGIN) continue;
              const area = typeof candidate.area === 'number' ? candidate.area : 0;
              if (area > (areas.get(origin) ?? 0)) areas.set(origin, area);
            }
          }
          resolve(
            [...areas.entries()]
              .sort((a, b) => b[1] - a[1])
              .slice(0, MAX_EMBEDDED_PLAYER_CANDIDATES)
              .map(([origin]) => origin),
          );
        },
      );
    } catch {
      resolve([]);
    }
  });
}
