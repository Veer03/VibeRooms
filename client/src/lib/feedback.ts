/**
 * Feedback submissions go straight from the browser to Supabase's REST API
 * using the public anon key. The `feedback` table is insert-only under RLS, so
 * the anon key can never read, update, or delete submissions. No socket or
 * server route is involved.
 */

export const FEEDBACK_CATEGORIES = ['bug', 'feature', 'other'] as const;
export type FeedbackCategory = (typeof FEEDBACK_CATEGORIES)[number];

export const FEEDBACK_MIN_MESSAGE = 10;
export const FEEDBACK_MAX_MESSAGE = 2000;
export const FEEDBACK_MAX_ROOM_ID = 128;
export const FEEDBACK_MAX_TRACK = 300;
export const FEEDBACK_MAX_SESSION_ID = 128;
export const FEEDBACK_COOLDOWN_MS = 60_000;
export const FEEDBACK_TIMEOUT_MS = 15_000;
export const FEEDBACK_COOLDOWN_KEY = 'viberooms.feedback.last';

export type FeedbackEnv = {
  VITE_SUPABASE_URL?: string;
  VITE_SUPABASE_ANON_KEY?: string;
};

export type FeedbackConfig = {
  url: string;
  anonKey: string;
};

export function feedbackConfigFromEnv(
  env: FeedbackEnv = import.meta.env as FeedbackEnv,
): FeedbackConfig | null {
  const url = env.VITE_SUPABASE_URL?.trim().replace(/\/+$/, '');
  const anonKey = env.VITE_SUPABASE_ANON_KEY?.trim();
  if (!url || !anonKey) return null;
  return { url, anonKey };
}

export type FeedbackDraft = {
  category: string;
  message: string;
  roomId?: string | null;
  currentTrack?: string | null;
};

export type FeedbackField = 'category' | 'message' | 'roomId' | 'currentTrack';

export type FeedbackFieldErrors = Partial<Record<FeedbackField, string>>;

export type ValidFeedback = {
  category: FeedbackCategory;
  message: string;
  roomId: string | null;
  currentTrack: string | null;
};

export type FeedbackValidation =
  | { ok: true; value: ValidFeedback }
  | { ok: false; errors: FeedbackFieldErrors };

export function validateFeedback(draft: FeedbackDraft): FeedbackValidation {
  const errors: FeedbackFieldErrors = {};

  const category = FEEDBACK_CATEGORIES.includes(draft.category as FeedbackCategory)
    ? (draft.category as FeedbackCategory)
    : null;
  if (!category) errors.category = 'Choose bug, feature, or other.';

  const message = draft.message.trim();
  if (message.length < FEEDBACK_MIN_MESSAGE) {
    errors.message = `Add a little more detail (at least ${FEEDBACK_MIN_MESSAGE} characters).`;
  } else if (message.length > FEEDBACK_MAX_MESSAGE) {
    errors.message = `Keep the message under ${FEEDBACK_MAX_MESSAGE.toLocaleString('en-US')} characters.`;
  }

  const roomId = draft.roomId?.trim() || null;
  if (roomId && roomId.length > FEEDBACK_MAX_ROOM_ID) {
    errors.roomId = 'Room reference is too long.';
  }

  const currentTrack = draft.currentTrack?.trim() || null;
  if (currentTrack && currentTrack.length > FEEDBACK_MAX_TRACK) {
    errors.currentTrack = 'Track reference is too long.';
  }

  if (Object.keys(errors).length > 0 || !category) {
    return { ok: false, errors };
  }

  return {
    ok: true,
    value: { category, message, roomId, currentTrack },
  };
}

type CooldownStorage = Pick<Storage, 'getItem' | 'setItem'>;

function defaultStorage(): CooldownStorage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

/** Milliseconds left in the local send cooldown (0 when ready). */
export function feedbackCooldownRemaining(
  now = Date.now(),
  storage: Pick<Storage, 'getItem'> | null = defaultStorage(),
): number {
  if (!storage) return 0;
  try {
    const raw = storage.getItem(FEEDBACK_COOLDOWN_KEY);
    const last = raw ? Number(raw) : NaN;
    if (!Number.isFinite(last)) return 0;
    return Math.min(FEEDBACK_COOLDOWN_MS, Math.max(0, FEEDBACK_COOLDOWN_MS - (now - last)));
  } catch {
    return 0;
  }
}

export function markFeedbackSent(
  now = Date.now(),
  storage: CooldownStorage | null = defaultStorage(),
): void {
  if (!storage) return;
  try {
    storage.setItem(FEEDBACK_COOLDOWN_KEY, String(now));
  } catch {
    // Private browsing / full storage: the server-side guard still applies.
  }
}

export function formatCooldown(ms: number): string {
  const seconds = Math.max(1, Math.ceil(ms / 1000));
  if (seconds >= 60) {
    const minutes = Math.ceil(seconds / 60);
    return `${minutes} min`;
  }
  return `${seconds}s`;
}

export type FeedbackFeedItem = {
  id: string;
  category: FeedbackCategory;
  message: string;
  currentTrack: string | null;
  createdAt: string;
};

export type FeedbackFeedResult =
  | { ok: true; items: FeedbackFeedItem[] }
  | { ok: false; error: string };

export type FetchFeedbackFeedOptions = {
  config?: FeedbackConfig | null;
  fetchImpl?: typeof fetch;
  limit?: number;
  timeoutMs?: number;
};

/**
 * Reads the safe public projection (`feedback_feed` view) of recent feedback.
 * The view omits session_id, user_id, and room_id, so no private identifiers
 * are ever sent to the browser.
 */
export async function fetchFeedbackFeed(
  options: FetchFeedbackFeedOptions = {},
): Promise<FeedbackFeedResult> {
  const config =
    options.config === undefined ? feedbackConfigFromEnv() : options.config;
  if (!config) {
    return {
      ok: false,
      error: 'Community feedback isn’t connected on this deployment yet. Please try again later.',
    };
  }

  const limit = Math.min(100, Math.max(1, Math.trunc(options.limit ?? 50)));
  const fetchImpl = options.fetchImpl ?? fetch;
  const controller =
    typeof AbortController === 'undefined' ? null : new AbortController();
  const timeoutMs = options.timeoutMs ?? FEEDBACK_TIMEOUT_MS;
  const timer = controller
    ? globalThis.setTimeout(() => controller.abort(), timeoutMs)
    : null;

  const url =
    `${config.url}/rest/v1/feedback_feed` +
    `?select=id,category,message,current_track,created_at` +
    `&order=created_at.desc&limit=${limit}`;

  let response: Response;
  try {
    response = await fetchImpl(url, {
      method: 'GET',
      headers: {
        apikey: config.anonKey,
        Authorization: `Bearer ${config.anonKey}`,
        Accept: 'application/json',
      },
      cache: 'no-store',
      signal: controller?.signal,
    });
  } catch (error) {
    const name = (error as { name?: string } | null)?.name;
    return {
      ok: false,
      error:
        name === 'AbortError'
          ? 'Loading community feedback timed out. Please try again.'
          : 'Couldn’t load community feedback. Check your connection and try again.',
    };
  } finally {
    if (timer !== null) globalThis.clearTimeout(timer);
  }

  if (!response.ok) {
    if (response.status === 404) {
      return {
        ok: false,
        error: 'Community feedback isn’t available on this deployment yet. Please try again later.',
      };
    }
    if (response.status === 401 || response.status === 403) {
      return {
        ok: false,
        error: 'Community feedback couldn’t be loaded right now. Please try again later.',
      };
    }
    if (response.status >= 500) {
      return {
        ok: false,
        error: 'The feedback service is taking a break. Please try again in a moment.',
      };
    }
    return {
      ok: false,
      error: 'Couldn’t load community feedback right now. Please try again.',
    };
  }

  let raw: unknown;
  try {
    raw = await response.json();
  } catch {
    return {
      ok: false,
      error: 'Community feedback couldn’t be read right now. Please try again.',
    };
  }

  if (!Array.isArray(raw)) {
    return {
      ok: false,
      error: 'Community feedback couldn’t be read right now. Please try again.',
    };
  }

  const items: FeedbackFeedItem[] = [];
  for (const entry of raw) {
    if (!entry || typeof entry !== 'object') continue;
    const row = entry as Record<string, unknown>;
    if (
      typeof row.id !== 'string' ||
      typeof row.message !== 'string' ||
      typeof row.created_at !== 'string'
    ) {
      continue;
    }
    const category = FEEDBACK_CATEGORIES.includes(row.category as FeedbackCategory)
      ? (row.category as FeedbackCategory)
      : 'other';
    const currentTrack =
      typeof row.current_track === 'string' && row.current_track.trim()
        ? row.current_track.trim()
        : null;
    items.push({
      id: row.id,
      category,
      message: row.message,
      currentTrack,
      createdAt: row.created_at,
    });
  }

  return { ok: true, items };
}

export type FeedbackPayload = FeedbackDraft & {
  sessionId: string;
  userId?: string | null;
};

export type FeedbackResult =
  | { ok: true }
  | { ok: false; error: string; retryAfterMs?: number };

export type SubmitFeedbackOptions = {
  /** Explicit config for tests; omit to read VITE_SUPABASE_* at build time. */
  config?: FeedbackConfig | null;
  fetchImpl?: typeof fetch;
  now?: () => number;
  timeoutMs?: number;
  storage?: CooldownStorage | null;
};

function retryAfterMs(response: Response, fallback = FEEDBACK_COOLDOWN_MS): number {
  const raw = response.headers?.get?.('Retry-After')?.trim();
  if (!raw) return fallback;
  const seconds = Number(raw);
  if (Number.isFinite(seconds) && seconds > 0) {
    return Math.min(60 * 60_000, Math.max(1_000, seconds * 1000));
  }
  const date = Date.parse(raw);
  if (!Number.isNaN(date)) {
    return Math.min(60 * 60_000, Math.max(1_000, date - Date.now()));
  }
  return fallback;
}

export async function submitFeedback(
  payload: FeedbackPayload,
  options: SubmitFeedbackOptions = {},
): Promise<FeedbackResult> {
  const validation = validateFeedback(payload);
  if (!validation.ok) {
    const first = Object.values(validation.errors)[0];
    return { ok: false, error: first ?? 'Check your feedback and try again.' };
  }

  const sessionId = payload.sessionId.trim();
  if (sessionId.length < 8 || sessionId.length > FEEDBACK_MAX_SESSION_ID) {
    return {
      ok: false,
      error: 'Couldn’t identify this browser session. Refresh the page and try again.',
    };
  }

  const now = options.now ?? (() => Date.now());
  const storage = options.storage === undefined ? defaultStorage() : options.storage;
  const remaining = feedbackCooldownRemaining(now(), storage);
  if (remaining > 0) {
    return {
      ok: false,
      error: `You just sent feedback. Try again in ${formatCooldown(remaining)}.`,
      retryAfterMs: remaining,
    };
  }

  const config =
    options.config === undefined ? feedbackConfigFromEnv() : options.config;
  if (!config) {
    return {
      ok: false,
      error: 'Feedback isn’t connected on this deployment yet. Please try again later.',
    };
  }

  const fetchImpl = options.fetchImpl ?? fetch;
  const controller =
    typeof AbortController === 'undefined' ? null : new AbortController();
  const timeoutMs = options.timeoutMs ?? FEEDBACK_TIMEOUT_MS;
  const timer = controller
    ? globalThis.setTimeout(() => controller.abort(), timeoutMs)
    : null;

  const body = {
    category: validation.value.category,
    message: validation.value.message,
    room_id: validation.value.roomId,
    current_track: validation.value.currentTrack,
    user_id: payload.userId?.trim() || null,
    session_id: sessionId,
  };

  let response: Response;
  try {
    response = await fetchImpl(`${config.url}/rest/v1/feedback`, {
      method: 'POST',
      headers: {
        apikey: config.anonKey,
        Authorization: `Bearer ${config.anonKey}`,
        'Content-Type': 'application/json',
        Prefer: 'return=minimal',
      },
      body: JSON.stringify(body),
      signal: controller?.signal,
    });
  } catch (error) {
    const name = (error as { name?: string } | null)?.name;
    return {
      ok: false,
      error:
        name === 'AbortError'
          ? 'Sending feedback timed out. Please try again.'
          : 'Couldn’t reach the feedback service. Check your connection and try again.',
    };
  } finally {
    if (timer !== null) globalThis.clearTimeout(timer);
  }

  if (response.ok) {
    markFeedbackSent(now(), storage);
    return { ok: true };
  }

  if (response.status === 429) {
    const wait = retryAfterMs(response);
    return {
      ok: false,
      error: `You’re sending feedback too quickly. Try again in ${formatCooldown(wait)}.`,
      retryAfterMs: wait,
    };
  }

  if (response.status === 400 || response.status === 422) {
    return {
      ok: false,
      error: 'That feedback couldn’t be saved. Check the message and try again.',
    };
  }

  if (response.status === 401 || response.status === 403) {
    return {
      ok: false,
      error: 'Feedback couldn’t be saved right now. Please try again later.',
    };
  }

  if (response.status === 404) {
    return {
      ok: false,
      error: 'Feedback isn’t available on this deployment yet. Please try again later.',
    };
  }

  if (response.status >= 500) {
    return {
      ok: false,
      error: 'The feedback service is taking a break. Please try again in a moment.',
    };
  }

  return {
    ok: false,
    error: 'Feedback couldn’t be saved right now. Please try again later.',
  };
}
