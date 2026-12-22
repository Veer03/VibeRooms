import { describe, expect, it, vi } from 'vitest';
import {
  FEEDBACK_COOLDOWN_KEY,
  FEEDBACK_COOLDOWN_MS,
  feedbackConfigFromEnv,
  feedbackCooldownRemaining,
  fetchFeedbackFeed,
  formatCooldown,
  markFeedbackSent,
  submitFeedback,
  validateFeedback,
} from './feedback';

function memoryStorage() {
  const data = new Map<string, string>();
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => {
      data.set(key, value);
    },
  };
}

function response(
  status: number,
  headers: Record<string, string> = {},
  body: unknown = null,
): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: { get: (name: string) => headers[name] ?? null },
    json: async () => body,
  } as unknown as Response;
}

const config = { url: 'https://example.supabase.co', anonKey: 'anon-key' };
const validPayload = {
  category: 'bug' as const,
  message: 'The queue skipped my song twice.',
  roomId: 'room-123',
  currentTrack: 'Artist — Track',
  sessionId: 'session-12345678',
  userId: null,
};

describe('validateFeedback', () => {
  it('accepts and trims valid feedback with optional context', () => {
    const result = validateFeedback({
      category: 'feature',
      message: '  Please add a sleep timer for rooms.  ',
      roomId: '  room-1  ',
      currentTrack: '  Artist — Track  ',
    });
    expect(result).toEqual({
      ok: true,
      value: {
        category: 'feature',
        message: 'Please add a sleep timer for rooms.',
        roomId: 'room-1',
        currentTrack: 'Artist — Track',
      },
    });
  });

  it('treats blank optional context as null', () => {
    const result = validateFeedback({
      category: 'other',
      message: 'A long enough message.',
      roomId: '   ',
      currentTrack: '',
    });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value.roomId).toBeNull();
      expect(result.value.currentTrack).toBeNull();
    }
  });

  it('rejects short, long, invalid category, and overlong context', () => {
    const short = validateFeedback({ category: 'bug', message: 'too short' });
    expect(short.ok).toBe(false);
    if (!short.ok) expect(short.errors.message).toMatch(/at least 10 characters/i);

    const long = validateFeedback({ category: 'bug', message: 'x'.repeat(2001) });
    expect(long.ok).toBe(false);
    if (!long.ok) expect(long.errors.message).toMatch(/2,000 characters/i);

    const category = validateFeedback({ category: 'spam', message: 'A long enough message.' });
    expect(category.ok).toBe(false);
    if (!category.ok) expect(category.errors.category).toBeTruthy();

    const context = validateFeedback({
      category: 'bug',
      message: 'A long enough message.',
      roomId: 'r'.repeat(129),
      currentTrack: 't'.repeat(301),
    });
    expect(context.ok).toBe(false);
    if (!context.ok) {
      expect(context.errors.roomId).toBeTruthy();
      expect(context.errors.currentTrack).toBeTruthy();
    }
  });
});

describe('feedbackConfigFromEnv', () => {
  it('returns null when Supabase vars are missing', () => {
    expect(feedbackConfigFromEnv({})).toBeNull();
    expect(feedbackConfigFromEnv({ VITE_SUPABASE_URL: 'https://x.supabase.co' })).toBeNull();
    expect(feedbackConfigFromEnv({ VITE_SUPABASE_ANON_KEY: 'key' })).toBeNull();
  });

  it('trims the URL and trailing slashes', () => {
    expect(
      feedbackConfigFromEnv({
        VITE_SUPABASE_URL: ' https://example.supabase.co/ ',
        VITE_SUPABASE_ANON_KEY: ' anon ',
      }),
    ).toEqual({ url: 'https://example.supabase.co', anonKey: 'anon' });
  });
});

describe('feedback cooldown', () => {
  it('tracks the local 60 second window', () => {
    const storage = memoryStorage();
    markFeedbackSent(1_000, storage);
    expect(storage.getItem(FEEDBACK_COOLDOWN_KEY)).toBe('1000');
    expect(feedbackCooldownRemaining(1_000, storage)).toBe(FEEDBACK_COOLDOWN_MS);
    expect(feedbackCooldownRemaining(31_000, storage)).toBe(30_000);
    expect(feedbackCooldownRemaining(61_000, storage)).toBe(0);
  });

  it('formats waits in seconds and minutes', () => {
    expect(formatCooldown(500)).toBe('1s');
    expect(formatCooldown(12_100)).toBe('13s');
    expect(formatCooldown(61_000)).toBe('2 min');
  });
});

describe('submitFeedback', () => {
  it('inserts directly into Supabase REST with minimal return and marks cooldown', async () => {
    const storage = memoryStorage();
    const fetchMock = vi.fn(async () => response(201));
    const result = await submitFeedback(validPayload, {
      config,
      fetchImpl: fetchMock as unknown as typeof fetch,
      storage,
      now: () => 5_000,
    });

    expect(result).toEqual({ ok: true });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://example.supabase.co/rest/v1/feedback');
    expect(init.method).toBe('POST');
    expect(init.headers).toMatchObject({
      apikey: 'anon-key',
      Authorization: 'Bearer anon-key',
      'Content-Type': 'application/json',
      Prefer: 'return=minimal',
    });
    expect(JSON.parse(String(init.body))).toEqual({
      category: 'bug',
      message: 'The queue skipped my song twice.',
      room_id: 'room-123',
      current_track: 'Artist — Track',
      user_id: null,
      session_id: 'session-12345678',
    });
    expect(storage.getItem(FEEDBACK_COOLDOWN_KEY)).toBe('5000');

    const again = await submitFeedback(validPayload, {
      config,
      fetchImpl: fetchMock as unknown as typeof fetch,
      storage,
      now: () => 10_000,
    });
    expect(again.ok).toBe(false);
    if (!again.ok) {
      expect(again.error).toMatch(/55s/);
      expect(again.retryAfterMs).toBe(55_000);
    }
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('sends null optional fields and rejects before fetch when invalid', async () => {
    const storage = memoryStorage();
    const fetchMock = vi.fn(async () => response(201));
    const result = await submitFeedback(
      { ...validPayload, roomId: null, currentTrack: null },
      { config, fetchImpl: fetchMock as unknown as typeof fetch, storage, now: () => 1 },
    );
    expect(result.ok).toBe(true);
    const body = JSON.parse(
      String((fetchMock.mock.calls[0] as unknown as [string, RequestInit])[1].body),
    );
    expect(body.room_id).toBeNull();
    expect(body.current_track).toBeNull();

    const invalid = await submitFeedback(
      { ...validPayload, message: 'short' },
      { config, fetchImpl: fetchMock as unknown as typeof fetch, storage: memoryStorage() },
    );
    expect(invalid.ok).toBe(false);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('returns a friendly error when Supabase is not configured', async () => {
    const fetchMock = vi.fn();
    const result = await submitFeedback(validPayload, {
      config: null,
      fetchImpl: fetchMock as unknown as typeof fetch,
      storage: memoryStorage(),
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toMatch(/isn’t connected/i);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('handles HTTP 429 Retry-After without burning the local cooldown', async () => {
    const storage = memoryStorage();
    const fetchMock = vi.fn(async () => response(429, { 'Retry-After': '30' }));
    const result = await submitFeedback(validPayload, {
      config,
      fetchImpl: fetchMock as unknown as typeof fetch,
      storage,
    });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error).toMatch(/too quickly/i);
      expect(result.error).toMatch(/30s/);
      expect(result.retryAfterMs).toBe(30_000);
    }
    expect(storage.getItem(FEEDBACK_COOLDOWN_KEY)).toBeNull();
  });

  it('maps server, validation, network, and timeout failures', async () => {
    const run = (impl: () => Promise<Response>) =>
      submitFeedback(validPayload, {
        config,
        fetchImpl: impl as unknown as typeof fetch,
        storage: memoryStorage(),
      });

    const server = await run(async () => response(503));
    expect(server.ok).toBe(false);
    if (!server.ok) expect(server.error).toMatch(/taking a break/i);

    const bad = await run(async () => response(400));
    expect(bad.ok).toBe(false);
    if (!bad.ok) expect(bad.error).toMatch(/couldn’t be saved/i);

    const denied = await run(async () => response(403));
    expect(denied.ok).toBe(false);
    if (!denied.ok) expect(denied.error).toMatch(/couldn’t be saved/i);

    const offline = await run(async () => {
      throw new TypeError('Failed to fetch');
    });
    expect(offline.ok).toBe(false);
    if (!offline.ok) expect(offline.error).toMatch(/Couldn’t reach/i);

    const timeout = await run(async () => {
      const error = new Error('Aborted');
      error.name = 'AbortError';
      throw error;
    });
    expect(timeout.ok).toBe(false);
    if (!timeout.ok) expect(timeout.error).toMatch(/timed out/i);
  });

  it('rejects a missing or too-short session id', async () => {
    const fetchMock = vi.fn();
    const result = await submitFeedback(
      { ...validPayload, sessionId: 'short' },
      { config, fetchImpl: fetchMock as unknown as typeof fetch, storage: memoryStorage() },
    );
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toMatch(/browser session/i);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe('fetchFeedbackFeed', () => {
  it('reads the safe public view columns and maps rows', async () => {
    const fetchMock = vi.fn(async () =>
      response(200, {}, [
        {
          id: 'f1',
          category: 'bug',
          message: 'Queue bug',
          current_track: 'Artist — Track',
          created_at: '2026-01-02T03:04:05Z',
        },
        {
          id: 'f2',
          category: 'weird',
          message: 'Other note',
          current_track: null,
          created_at: '2026-01-01T00:00:00Z',
        },
        { id: 'bad' },
      ]),
    );
    const result = await fetchFeedbackFeed({
      config,
      fetchImpl: fetchMock as unknown as typeof fetch,
      limit: 25,
    });
    expect(result).toEqual({
      ok: true,
      items: [
        {
          id: 'f1',
          category: 'bug',
          message: 'Queue bug',
          currentTrack: 'Artist — Track',
          createdAt: '2026-01-02T03:04:05Z',
        },
        {
          id: 'f2',
          category: 'other',
          message: 'Other note',
          currentTrack: null,
          createdAt: '2026-01-01T00:00:00Z',
        },
      ],
    });
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toContain('https://example.supabase.co/rest/v1/feedback_feed?');
    expect(url).toContain('select=id,category,message,current_track,created_at');
    expect(url).toContain('order=created_at.desc');
    expect(url).toContain('limit=25');
    expect(url).not.toContain('session_id');
    expect(url).not.toContain('user_id');
    expect(url).not.toContain('room_id');
    expect(init.method).toBe('GET');
    expect(init.headers).toMatchObject({
      apikey: 'anon-key',
      Authorization: 'Bearer anon-key',
      Accept: 'application/json',
    });
  });

  it('returns friendly errors for missing config, missing view, and network failure', async () => {
    const noConfig = await fetchFeedbackFeed({
      config: null,
      fetchImpl: vi.fn() as unknown as typeof fetch,
    });
    expect(noConfig.ok).toBe(false);
    if (!noConfig.ok) expect(noConfig.error).toMatch(/isn’t connected/i);

    const missingView = await fetchFeedbackFeed({
      config,
      fetchImpl: vi.fn(async () => response(404)) as unknown as typeof fetch,
    });
    expect(missingView.ok).toBe(false);
    if (!missingView.ok) expect(missingView.error).toMatch(/isn’t available/i);

    const offline = await fetchFeedbackFeed({
      config,
      fetchImpl: vi.fn(async () => {
        throw new TypeError('Failed to fetch');
      }) as unknown as typeof fetch,
    });
    expect(offline.ok).toBe(false);
    if (!offline.ok) expect(offline.error).toMatch(/Couldn’t load community feedback/i);

    const badBody = await fetchFeedbackFeed({
      config,
      fetchImpl: vi.fn(async () => response(200, {}, { nope: true })) as unknown as typeof fetch,
    });
    expect(badBody.ok).toBe(false);
    if (!badBody.ok) expect(badBody.error).toMatch(/couldn’t be read/i);
  });
});
