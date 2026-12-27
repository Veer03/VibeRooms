import type { StorageAreaLike } from './recents';

export const OVERLAY_SIZE_KEY = 'viberooms.overlay.size.v1';

export type OverlaySize = {
  width: number;
  height: number;
};

export interface OverlaySizeStore {
  load(): Promise<OverlaySize | null>;
  save(size: OverlaySize | null): void;
}

export function normalizeOverlaySize(value: unknown): OverlaySize | null {
  if (!value || typeof value !== 'object') return null;
  const { width, height } = value as { width?: unknown; height?: unknown };
  if (typeof width !== 'number' || typeof height !== 'number') return null;
  if (!Number.isFinite(width) || !Number.isFinite(height)) return null;
  if (width <= 0 || height <= 0) return null;
  return { width: Math.round(width), height: Math.round(height) };
}

/**
 * Persist the overlay panel size in extension storage so a resized chat stays
 * resized across Netflix tabs without touching the page's own storage.
 */
export function createOverlaySizeStore(storage: StorageAreaLike): OverlaySizeStore {
  return {
    load() {
      return new Promise((resolve) => {
        try {
          storage.get(OVERLAY_SIZE_KEY, (items) => {
            resolve(normalizeOverlaySize(items?.[OVERLAY_SIZE_KEY]));
          });
        } catch {
          resolve(null);
        }
      });
    },
    save(size) {
      try {
        storage.set({ [OVERLAY_SIZE_KEY]: size ? normalizeOverlaySize(size) : null });
      } catch {
        // Storage can be unavailable; resizing still works for this page.
      }
    },
  };
}

export function chromeOverlaySizeStore(): OverlaySizeStore {
  return createOverlaySizeStore(chrome.storage.local);
}
