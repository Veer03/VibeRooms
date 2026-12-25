import { RECENT_EMOJIS_KEY, normalizeRecentEmojis } from '@viberooms/shared';

export interface RecentsStore {
  load(): Promise<string[]>;
  save(list: string[]): void;
}

export interface StorageAreaLike {
  get(key: string, callback: (items: Record<string, unknown>) => void): void;
  set(items: Record<string, unknown>, callback?: () => void): void;
}

/**
 * Persist recent emojis in extension storage (never page localStorage) so the
 * overlay and popup share recents without touching netflix.com data.
 */
export function createRecentsStore(storage: StorageAreaLike): RecentsStore {
  return {
    load() {
      return new Promise((resolve) => {
        try {
          storage.get(RECENT_EMOJIS_KEY, (items) => {
            resolve(normalizeRecentEmojis(items?.[RECENT_EMOJIS_KEY]));
          });
        } catch {
          resolve([]);
        }
      });
    },
    save(list) {
      try {
        storage.set({ [RECENT_EMOJIS_KEY]: list });
      } catch {
        // Storage can be unavailable; recents simply won't stick.
      }
    },
  };
}

export function chromeRecentsStore(): RecentsStore {
  return createRecentsStore(chrome.storage.local);
}
