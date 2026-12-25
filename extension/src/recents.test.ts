import { describe, expect, it } from 'vitest';
import { MAX_RECENT_EMOJIS, RECENT_EMOJIS_KEY } from '@viberooms/shared';
import { createRecentsStore, type StorageAreaLike } from './recents';

function makeStorage(initial: Record<string, unknown> = {}) {
  const items: Record<string, unknown> = { ...initial };
  const calls: Array<{ op: 'get' | 'set'; key: string; value?: unknown }> = [];
  const storage: StorageAreaLike = {
    get(key, callback) {
      calls.push({ op: 'get', key });
      callback({ [key]: items[key] });
    },
    set(entries, callback) {
      calls.push({ op: 'set', key: Object.keys(entries)[0] ?? '', value: entries[RECENT_EMOJIS_KEY] });
      Object.assign(items, entries);
      callback?.();
    },
  };
  return { storage, items, calls };
}

describe('extension recents store', () => {
  it('loads the shared recents key from extension storage', async () => {
    const { storage, calls } = makeStorage({
      [RECENT_EMOJIS_KEY]: ['🔥', '😂', '🔥', 42, '', '🥰'],
    });
    const store = createRecentsStore(storage);
    await expect(store.load()).resolves.toEqual(['🔥', '😂', '🥰']);
    expect(calls[0]).toEqual({ op: 'get', key: RECENT_EMOJIS_KEY });
  });

  it('returns an empty list when storage holds nothing or non-array data', async () => {
    await expect(createRecentsStore(makeStorage().storage).load()).resolves.toEqual([]);
    await expect(
      createRecentsStore(makeStorage({ [RECENT_EMOJIS_KEY]: 'not-an-array' }).storage).load(),
    ).resolves.toEqual([]);
  });

  it('caps loaded recents at the shared limit', async () => {
    const many = Array.from({ length: MAX_RECENT_EMOJIS + 5 }, (_, index) => `e${index}`);
    const store = createRecentsStore(makeStorage({ [RECENT_EMOJIS_KEY]: many }).storage);
    const loaded = await store.load();
    expect(loaded).toHaveLength(MAX_RECENT_EMOJIS);
    expect(loaded[0]).toBe('e0');
  });

  it('saves the list under the recents key', () => {
    const { storage, items, calls } = makeStorage();
    const store = createRecentsStore(storage);
    store.save(['😂', '🔥']);
    expect(items[RECENT_EMOJIS_KEY]).toEqual(['😂', '🔥']);
    expect(calls.at(-1)).toEqual({
      op: 'set',
      key: RECENT_EMOJIS_KEY,
      value: ['😂', '🔥'],
    });
  });

  it('degrades gracefully when storage throws', async () => {
    const broken: StorageAreaLike = {
      get() {
        throw new Error('storage unavailable');
      },
      set() {
        throw new Error('storage unavailable');
      },
    };
    const store = createRecentsStore(broken);
    await expect(store.load()).resolves.toEqual([]);
    expect(() => store.save(['🔥'])).not.toThrow();
  });
});
