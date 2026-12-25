import { describe, expect, it } from 'vitest';
import type { Playable, Song } from '@viberooms/shared';
import { LOCAL_FILE_MAX_VIEWERS, RoomEngine } from './RoomEngine.js';

const song: Song = {
  id: 'song-1',
  artist: 'Artist',
  title: 'Song',
  mbid: null,
  language: null,
  genres: [],
  blocked: false,
};

const source: Playable = {
  source: 'youtube',
  sourceId: 'dQw4w9WgXcQ',
  durationMs: 180_000,
  embeddable: true,
};

function makeRoom(extraMembers = 0, isPublic = true) {
  const room = new RoomEngine({
    id: 'room-1',
    name: 'Room',
    slug: 'room',
    genre: null,
    language: null,
    isPublic,
    maxMembers: 20,
    createdAt: 0,
    hostId: 'host',
  });
  room.join({ userId: 'host', nickname: 'Host', now: 0 });
  room.join({ userId: 'u1', nickname: 'Aman', now: 1 });
  room.join({ userId: 'u2', nickname: 'Sam', now: 2 });
  for (let index = 0; index < extraMembers; index += 1) {
    room.join({ userId: `extra-${index}`, nickname: `Extra ${index}`, now: 3 + index });
  }
  return room;
}

function start(room: RoomEngine, userId = 'host', now = 5_000) {
  const result = room.startLocalFile(
    userId,
    { title: '  My   Movie.mp4 ', durationMs: 600_000 },
    now,
  );
  if (!result.ok) throw new Error(result.error);
  return result.value;
}

describe('P2P local video state', () => {
  it('lets only hosts and mods start in any room and pauses queue playback', () => {
    const room = makeRoom(0, true);
    room.addSongToQueue({ song, source, addedBy: 'u1', addedByNickname: 'Aman', now: 1_000 });
    expect(room.getPlayback().status).toBe('playing');

    expect(
      room.startLocalFile('u2', { title: 'Movie.mp4', durationMs: 1_000 }, 2_000).ok,
    ).toBe(false);
    expect(room.getPlayback().status).toBe('playing');
    expect(room.getLocalFile()).toBeNull();

    const started = start(room, 'host', 2_000);
    expect(started).toMatchObject({
      ownerId: 'host',
      ownerNickname: 'Host',
      title: 'My Movie.mp4',
      durationMs: 600_000,
      status: 'playing',
      positionMs: 0,
      maxViewers: LOCAL_FILE_MAX_VIEWERS,
    });
    expect(room.getPlayback()).toMatchObject({ status: 'paused', pausedPositionMs: 1_000 });
    expect(room.getMediaStates().find((state) => state.userId === 'host')?.file).toBe(true);

    // The queue cannot be resumed underneath the file stage.
    expect(room.resume('host', 3_000).ok).toBe(false);
    expect(room.castSkipVote('u1', 3_000).ok).toBe(false);
  });

  it('rejects a second local file and rooms larger than host + 5 viewers', () => {
    const room = makeRoom(0, true);
    start(room);
    expect(
      room.startLocalFile('u1', { title: 'Other.mp4', durationMs: 1_000 }, 6_000).ok,
    ).toBe(false);

    const crowded = makeRoom(LOCAL_FILE_MAX_VIEWERS - 1, true);
    const tooMany = crowded.startLocalFile(
      'host',
      { title: 'Too crowded.mp4', durationMs: 1_000 },
      5_000,
    );
    expect(tooMany.ok).toBe(false);
    if (!tooMany.ok) expect(tooMany.error).toMatch(/limited to 6 people/i);
  });

  it('lets the owner sync and clamps position to the duration', () => {
    const room = makeRoom();
    start(room);
    expect(room.syncLocalFile('u1', { positionMs: 1_000, status: 'playing' }, 6_000).ok).toBe(false);

    expect(room.syncLocalFile('host', { positionMs: 999_999, status: 'playing' }, 6_000)).toMatchObject({
      ok: true,
      value: { positionMs: 600_000, status: 'playing', updatedAt: 6_000 },
    });
    expect(room.syncLocalFile('host', { positionMs: 120_000, status: 'paused' }, 7_000)).toMatchObject({
      ok: true,
      value: { positionMs: 120_000, status: 'paused', updatedAt: 7_000 },
    });
  });

  it('lets mods control playback and stop, but not regular members', () => {
    const room = makeRoom();
    start(room);
    room.setMemberRole('u1', 'host', 'mod');

    expect(room.controlLocalFile('u2', { type: 'pause' }).ok).toBe(false);
    expect(room.controlLocalFile('u1', { type: 'pause' }, 6_000)).toMatchObject({
      ok: true,
      value: { file: { status: 'paused', updatedAt: 6_000 } },
    });
    expect(room.controlLocalFile('u1', { type: 'seek', positionMs: 42_000 }, 6_500)).toMatchObject({
      ok: true,
      value: { file: { positionMs: 42_000 } },
    });
    expect(room.controlLocalFile('u1', { type: 'play' }, 7_000)).toMatchObject({
      ok: true,
      value: { file: { status: 'playing' } },
    });
    expect(room.controlLocalFile('u1', { type: 'stop' }, 8_000)).toMatchObject({
      ok: true,
      value: { file: null },
    });
    expect(room.getLocalFile()).toBeNull();
    expect(room.getMediaStates()).toEqual([]);
  });

  it('stops streaming when the owner leaves, is demoted, or is removed', () => {
    const room = makeRoom();
    start(room);
    expect(room.transferHost('u1', 'host').ok).toBe(true);
    expect(room.getLocalFile()).not.toBeNull();
    // Passing host keeps the original owner streaming as a mod; demoting them ends it.
    expect(room.setMemberRole('host', 'u1', 'member').ok).toBe(true);
    expect(room.getLocalFile()).toBeNull();
    expect(room.getMediaStates()).toEqual([]);

    const leaving = makeRoom();
    start(leaving);
    leaving.leave('host', 9_000);
    expect(leaving.getLocalFile()).toBeNull();
    expect(leaving.getMediaStates()).toEqual([]);

    const kicked = makeRoom();
    expect(kicked.setMemberRole('u1', 'host', 'mod').ok).toBe(true);
    start(kicked, 'u1', 5_000);
    expect(kicked.kickMember('u1', 'host', 9_000).ok).toBe(true);
    expect(kicked.getLocalFile()).toBeNull();
  });

  it('keeps streaming when the host passes the host role', () => {
    const room = makeRoom();
    start(room);
    expect(room.transferHost('u1', 'host').ok).toBe(true);
    expect(room.getLocalFile()).toMatchObject({ ownerId: 'host', status: 'playing' });
    expect(room.isMod('host')).toBe(true);
    expect(room.controlLocalFile('u1', { type: 'pause' }, 6_000).ok).toBe(true);
    expect(room.controlLocalFile('host', { type: 'play' }, 6_500).ok).toBe(true);
  });

  it('includes local file state in snapshots for late joiners but never in saved snapshots', () => {
    const room = makeRoom();
    start(room);
    expect(room.snapshot(6_000).localFile).toMatchObject({ ownerId: 'host', title: 'My Movie.mp4' });
    expect(JSON.stringify(room.toSnapshot(6_000))).not.toContain('My Movie.mp4');
  });
});
