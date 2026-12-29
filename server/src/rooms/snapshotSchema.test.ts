import { describe, expect, it } from 'vitest';
import { sanitizeSnapshot } from './snapshotSchema.js';

type RawSnapshot = {
  version: number;
  config: Record<string, unknown>;
  queue: unknown[];
  messages: unknown[];
  playback: Record<string, unknown>;
  votes: Record<string, unknown>;
  settings: Record<string, unknown>;
  bannedUserIds: string[];
  bannedUsers: unknown[];
  reports: unknown[];
  savedAt: number;
};

const baseSnapshot = (): RawSnapshot => ({
  version: 1,
  config: {
    id: 'room-1',
    name: '  My   Room  ',
    slug: 'my-room-abc123',
    kind: 'mix',
    genre: 'English Pop',
    language: 'English',
    isPublic: true,
    maxMembers: 50,
    createdAt: 1000,
    hostId: 'host-1',
    hostCredentialHash: 'a'.repeat(64),
  },
  queue: [],
  messages: [],
  playback: {
    status: 'idle',
    song: null,
    source: null,
    startedAtServerMs: null,
    pausedPositionMs: null,
  },
  votes: {},
  settings: { matureFilter: true },
  bannedUserIds: [],
  bannedUsers: [],
  reports: [],
  savedAt: 2000,
});

describe('sanitizeSnapshot', () => {
  it('accepts and normalizes a valid snapshot', () => {
    const cleaned = sanitizeSnapshot(baseSnapshot());
    expect(cleaned).not.toBeNull();
    expect(cleaned?.config.name).toBe('My Room');
    expect(cleaned?.config.hostCredentialHash).toBe('a'.repeat(64));
    expect(cleaned?.settings).toEqual({ matureFilter: true });
  });

  it('rejects snapshots with an unknown version or missing config', () => {
    expect(sanitizeSnapshot({ ...baseSnapshot(), version: 2 })).toBeNull();
    expect(sanitizeSnapshot({ ...baseSnapshot(), config: null })).toBeNull();
    expect(sanitizeSnapshot('not an object')).toBeNull();
  });

  it('drops malformed queue items, non-https media, and oversized history', () => {
    const raw = baseSnapshot();
    raw.config.maxMembers = 9999;
    raw.config.hostCredentialHash = 'not-a-hash';
    raw.messages = Array.from({ length: 80 }, (_, index) => ({
      id: `m-${index}`,
      roomId: 'room-1',
      userId: 'u1',
      nickname: 'Aman',
      body: `message ${index}`,
      createdAt: index,
    }));
    raw.queue = [
      {
        id: 'good',
        roomId: 'room-1',
        song: {
          id: 's1',
          artist: 'Artist',
          title: 'Song',
          mbid: null,
          language: null,
          genres: [],
          blocked: false,
        },
        source: {
          source: 'jamendo',
          sourceId: '123',
          durationMs: 1000,
          embeddable: true,
          streamUrl: 'https://example.com/audio.mp3',
        },
        addedBy: 'u1',
        addedByNickname: 'Aman',
        isAuto: false,
        score: 0,
        createdAt: 1,
      },
      {
        id: 'bad-url',
        roomId: 'room-1',
        song: { id: 's2', artist: 'Artist', title: 'Song 2' },
        source: {
          source: 'jamendo',
          sourceId: '124',
          durationMs: 1000,
          embeddable: true,
          streamUrl: 'javascript:alert(1)',
        },
        addedBy: 'u1',
        addedByNickname: 'Aman',
      },
      { id: 'junk' },
    ];

    const cleaned = sanitizeSnapshot(raw);
    expect(cleaned).not.toBeNull();
    expect(cleaned?.config.maxMembers).toBe(100);
    expect(cleaned?.config.hostCredentialHash).toBeNull();
    expect(cleaned?.queue.map((item) => item.id)).toEqual(['good']);
    expect(cleaned?.messages).toHaveLength(50);
    expect(cleaned?.messages[0]?.body).toBe('message 30');
  });

  it('preserves a recorded empty timestamp and ignores malformed values', () => {
    expect(sanitizeSnapshot({ ...baseSnapshot(), emptySince: 1234 })?.emptySince).toBe(1234);
    expect(sanitizeSnapshot({ ...baseSnapshot(), emptySince: null })?.emptySince).toBeNull();
    expect(sanitizeSnapshot({ ...baseSnapshot(), emptySince: 'soon' })?.emptySince).toBeUndefined();
  });
});
