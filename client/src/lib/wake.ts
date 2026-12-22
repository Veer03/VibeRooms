import { apiUrl } from './api';

/**
 * Render's free web services spin down after ~15 minutes of inactivity. The
 * first request after that can take ~45 seconds while the instance boots, so
 * the frontend pings /health as soon as the page opens and retries room loads
 * instead of flashing an error.
 */
export const WAKE_HINT =
  'Waking up the server — the first load after a quiet spell can take about 45 seconds.';

const DEFAULT_RETRY_WINDOW_MS = 80_000;
const DEFAULT_RETRY_DELAY_MS = 2_500;
const DEFAULT_ATTEMPT_TIMEOUT_MS = 30_000;

let healthInFlight: Promise<boolean> | null = null;

/** Fire-and-forget GET /health to trigger a sleeping host's wake-up sequence. */
export function wakeServer(): Promise<boolean> {
  if (healthInFlight) return healthInFlight;
  healthInFlight = fetch(apiUrl('/health'), { method: 'GET', cache: 'no-store' })
    .then((res) => res.ok)
    .catch(() => false)
    .finally(() => {
      healthInFlight = null;
    });
  return healthInFlight;
}

/** Reset module state between unit tests. */
export function resetWakeForTests(): void {
  healthInFlight = null;
}

function abortError(): Error {
  return new DOMException('Aborted', 'AbortError');
}

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(abortError());
      return;
    }
    const onAbort = () => {
      window.clearTimeout(timer);
      reject(abortError());
    };
    const timer = window.setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

export type WakeRetryOptions = {
  /** How long to keep retrying while the server boots. */
  windowMs?: number;
  /** Delay between attempts. */
  retryDelayMs?: number;
  /** Per-attempt timeout so a hung request does not block retries. */
  attemptTimeoutMs?: number;
  /** Abort retries when the component unmounts. */
  signal?: AbortSignal;
};

/**
 * Run `attempt`, retrying with a short delay when it fails (e.g. while a
 * sleeping server boots). Gives up after `windowMs` and throws the last error.
 */
export async function fetchWithWakeRetry<T>(
  attempt: (signal: AbortSignal) => Promise<T>,
  options: WakeRetryOptions = {},
): Promise<T> {
  const windowMs = options.windowMs ?? DEFAULT_RETRY_WINDOW_MS;
  const retryDelayMs = options.retryDelayMs ?? DEFAULT_RETRY_DELAY_MS;
  const attemptTimeoutMs = options.attemptTimeoutMs ?? DEFAULT_ATTEMPT_TIMEOUT_MS;
  const deadline = Date.now() + windowMs;

  for (;;) {
    if (options.signal?.aborted) throw abortError();
    const controller = new AbortController();
    const onExternalAbort = () => controller.abort();
    options.signal?.addEventListener('abort', onExternalAbort, { once: true });
    const attemptTimer = window.setTimeout(() => controller.abort(), attemptTimeoutMs);
    try {
      return await attempt(controller.signal);
    } catch (error) {
      if (options.signal?.aborted) throw error;
      if (Date.now() >= deadline) throw error;
      await sleep(retryDelayMs, options.signal);
    } finally {
      window.clearTimeout(attemptTimer);
      options.signal?.removeEventListener('abort', onExternalAbort);
    }
  }
}
