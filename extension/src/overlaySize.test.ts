import { describe, expect, it, vi } from 'vitest';
import {
  OVERLAY_SIZE_KEY,
  createOverlaySizeStore,
  normalizeOverlaySize,
  type OverlaySize,
} from './overlaySize';

describe('overlay size storage', () => {
  it('normalizes valid sizes and rejects malformed values', () => {
    expect(normalizeOverlaySize({ width: 380, height: 510 })).toEqual({ width: 380, height: 510 });
    expect(normalizeOverlaySize({ width: 380.6, height: 510.2 })).toEqual({ width: 381, height: 510 });
    expect(normalizeOverlaySize(null)).toBeNull();
    expect(normalizeOverlaySize('big')).toBeNull();
    expect(normalizeOverlaySize({ width: 0, height: 400 })).toBeNull();
    expect(normalizeOverlaySize({ width: Number.NaN, height: 400 })).toBeNull();
    expect(normalizeOverlaySize({ width: '380', height: 510 })).toBeNull();
    expect(normalizeOverlaySize({})).toBeNull();
  });

  it('loads and saves the panel size through the storage area', async () => {
    let stored: unknown = { width: 420, height: 520 };
    const storage = {
      get: vi.fn((key: string, callback: (items: Record<string, unknown>) => void) => {
        callback({ [key]: stored });
      }),
      set: vi.fn((items: Record<string, unknown>) => {
        stored = items[OVERLAY_SIZE_KEY];
      }),
    };
    const store = createOverlaySizeStore(storage);

    await expect(store.load()).resolves.toEqual({ width: 420, height: 520 });
    expect(storage.get).toHaveBeenCalledWith(OVERLAY_SIZE_KEY, expect.any(Function));

    const next: OverlaySize = { width: 360, height: 440 };
    store.save(next);
    expect(storage.set).toHaveBeenCalledWith({ [OVERLAY_SIZE_KEY]: next });
    await expect(store.load()).resolves.toEqual(next);

    store.save(null);
    expect(stored).toBeNull();
    await expect(store.load()).resolves.toBeNull();
  });

  it('falls back to no saved size when storage is unavailable', async () => {
    const store = createOverlaySizeStore({
      get() {
        throw new Error('storage unavailable');
      },
      set() {
        throw new Error('storage unavailable');
      },
    });
    await expect(store.load()).resolves.toBeNull();
    expect(() => store.save({ width: 340, height: 480 })).not.toThrow();
  });
});
