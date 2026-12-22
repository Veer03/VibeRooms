import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fetchWithWakeRetry, resetWakeForTests, wakeServer } from './wake';

describe('wakeServer', () => {
  beforeEach(() => resetWakeForTests());
  afterEach(() => {
    resetWakeForTests();
    vi.unstubAllGlobals();
  });

  it('pings /health without caching and dedupes concurrent calls', async () => {
    let resolveFetch: (value: { ok: boolean }) => void = () => undefined;
    const fetchMock = vi.fn(
      () =>
        new Promise<{ ok: boolean }>((resolve) => {
          resolveFetch = resolve;
        }),
    );
    vi.stubGlobal('fetch', fetchMock);

    const first = wakeServer();
    const second = wakeServer();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toMatch(/\/health$/);
    expect(init.cache).toBe('no-store');

    resolveFetch({ ok: true });
    await expect(first).resolves.toBe(true);
    await expect(second).resolves.toBe(true);

    fetchMock.mockResolvedValueOnce({ ok: false });
    await expect(wakeServer()).resolves.toBe(false);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('swallows network failures instead of throwing', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new Error('offline');
      }),
    );
    await expect(wakeServer()).resolves.toBe(false);
  });
});

describe('fetchWithWakeRetry', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('retries failed attempts until the server answers', async () => {
    let calls = 0;
    const result = await fetchWithWakeRetry(
      async () => {
        calls += 1;
        if (calls < 3) throw new Error('502');
        return 'ok';
      },
      { retryDelayMs: 0, windowMs: 5_000 },
    );
    expect(result).toBe('ok');
    expect(calls).toBe(3);
  });

  it('times out a hung attempt and retries', async () => {
    let calls = 0;
    const result = await fetchWithWakeRetry(
      (signal) =>
        new Promise<string>((resolve, reject) => {
          calls += 1;
          if (calls === 1) {
            signal.addEventListener('abort', () =>
              reject(new DOMException('Aborted', 'AbortError')),
            );
            return;
          }
          resolve('awake');
        }),
      { attemptTimeoutMs: 10, retryDelayMs: 0, windowMs: 500 },
    );
    expect(result).toBe('awake');
    expect(calls).toBe(2);
  });

  it('gives up after the retry window', async () => {
    let calls = 0;
    await expect(
      fetchWithWakeRetry(
        async () => {
          calls += 1;
          throw new Error('still sleeping');
        },
        { retryDelayMs: 0, windowMs: 0 },
      ),
    ).rejects.toThrow('still sleeping');
    expect(calls).toBe(1);
  });

  it('aborts promptly when the caller cancels', async () => {
    const controller = new AbortController();
    controller.abort();
    await expect(
      fetchWithWakeRetry(async () => 'never', { signal: controller.signal }),
    ).rejects.toMatchObject({ name: 'AbortError' });
  });
});
