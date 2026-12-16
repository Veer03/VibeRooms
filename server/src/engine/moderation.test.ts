import { describe, expect, it } from 'vitest';
import type { Playable, RoomSettings, Song } from '@viberooms/shared';
import { QUEUE_ADD_RATE_LIMIT, RoomEngine } from './RoomEngine.js';

const song = (id: string, title = `Song ${id}`): Song => ({
  id,
  artist: 'Artist',
  title,
  mbid: null,
  language: null,
  genres: [],
  blocked: false,
});

const source: Playable = {
  source: 'youtube',
  sourceId: 'dQw4w9WgXcQ',
  durationMs: 180_000,
  embeddable: true,
};

function makeRoom(settings?: Partial<RoomSettings>) {
  const room = new RoomEngine({
    id: 'room-1',
    name: 'Room',
    slug: 'room',
    genre: null,
    language: null,
    isPublic: true,
    maxMembers: 10,
    createdAt: 0,
    hostId: 'host',
    settings,
  });
  room.join({ userId: 'host', nickname: 'Host', now: 0 });
  room.join({ userId: 'u1', nickname: 'Aman', now: 1 });
  return room;
}

describe('room settings', () => {
  it('only lets the host change settings and clamps values', () => {
    const room = makeRoom();
    expect(room.updateSettings('u1', { slowModeSeconds: 5 }).ok).toBe(false);

    const result = room.updateSettings('host', {
      slowModeSeconds: 999,
      maxSongsPerUser: 0,
      skipThreshold: 5,
      matureFilter: true,
    });
    expect(result.ok).toBe(true);
    expect(room.getSettings()).toMatchObject({
      slowModeSeconds: 120,
      maxSongsPerUser: 1,
      skipThreshold: 0.9,
      matureFilter: true,
    });
    expect(room.snapshot().settings.matureFilter).toBe(true);
  });

  it('blocks songs caught by the mature filter', () => {
    const room = makeRoom({ matureFilter: true });
    const blocked = room.addSongToQueue({
      song: song('x', 'XXX Tape'),
      source,
      addedBy: 'u1',
      addedByNickname: 'Aman',
    });
    expect(blocked.ok).toBe(false);
    if (!blocked.ok) expect(blocked.error).toMatch(/mature/i);

    expect(
      room.addSongToQueue({
        song: song('ok', 'Clean Song'),
        source,
        addedBy: 'u1',
        addedByNickname: 'Aman',
      }).ok,
    ).toBe(true);
  });
});

describe('kick and ban', () => {
  it('lets the host kick someone, who can rejoin', () => {
    const room = makeRoom();
    expect(room.kickMember('u1', 'u1').ok).toBe(false);
    expect(room.kickMember('u1', 'host').ok).toBe(true);
    expect(room.getMembers().map((m) => m.userId)).not.toContain('u1');

    expect(room.join({ userId: 'u1', nickname: 'Aman', now: 5 }).ok).toBe(true);
  });

  it('bans someone so they cannot rejoin, and cannot ban the host', () => {
    const room = makeRoom();
    expect(room.banMember('host', 'u1').ok).toBe(false);
    expect(room.banMember('host', 'host').ok).toBe(false);
    expect(room.banMember('u1', 'host').ok).toBe(true);
    expect(room.isBanned('u1')).toBe(true);

    const rejoin = room.join({ userId: 'u1', nickname: 'Aman', now: 5 });
    expect(rejoin.ok).toBe(false);
    if (!rejoin.ok) expect(rejoin.error).toMatch(/banned/i);
  });
});

describe('reports and add rate limiting', () => {
  it('accepts reports from members and rejects short reasons', () => {
    expect(
      roomReport().addReport({
        reporterId: 'u1',
        targetType: 'message',
        targetId: 'm1',
        reason: 'ok',
      }).ok,
    ).toBe(false);

    const report = roomReport().addReport({
      reporterId: 'u1',
      targetType: 'message',
      targetId: 'm1',
      reason: 'spam and insults',
    });
    expect(report.ok).toBe(true);
    if (report.ok) expect(report.value.reporterNickname).toBe('Aman');
  });

  it('rate limits queue adds', () => {
    const room = makeRoom({ maxSongsPerUser: 10 });
    for (let i = 0; i < QUEUE_ADD_RATE_LIMIT.maxAdds; i++) {
      const result = room.addSongToQueue({
        song: song(`s${i}`),
        source,
        addedBy: 'u1',
        addedByNickname: 'Aman',
        now: 1_000 + i,
      });
      expect(result.ok).toBe(true);
    }
    const blocked = room.addSongToQueue({
      song: song('over'),
      source,
      addedBy: 'u1',
      addedByNickname: 'Aman',
      now: 1_100,
    });
    expect(blocked.ok).toBe(false);
    if (!blocked.ok) expect(blocked.error).toMatch(/too fast/i);
  });
});

function roomReport() {
  return makeRoom();
}
