import { describe, expect, it } from 'vitest';
import type { Playable, Song } from '@viberooms/shared';
import { RoomEngine } from './RoomEngine.js';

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

function makeRoom(settings?: ConstructorParameters<typeof RoomEngine>[0]['settings']) {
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
  room.join({ userId: 'u2', nickname: 'Sam', now: 2 });
  return room;
}

function queueSecond(room: RoomEngine, id = 'song-2') {
  const added = room.addSongToQueue({
    song: { ...song, id },
    source,
    addedBy: 'u1',
    addedByNickname: 'Aman',
    now: 10,
  });
  if (!added.ok) throw new Error(added.error);
  return added.value;
}

describe('queue voting', () => {
  it('counts one vote per person and replaces on re-vote', () => {
    const room = makeRoom();
    room.addSongToQueue({ song, source, addedBy: 'u1', addedByNickname: 'Aman', now: 1 });
    const item = queueSecond(room);

    expect(room.vote({ queueItemId: item.id, userId: 'u2', value: 1 }).ok).toBe(true);
    expect(room.getQueue()[0]?.score).toBe(1);

    room.vote({ queueItemId: item.id, userId: 'u1', value: 1 });
    expect(room.getQueue()[0]?.score).toBe(2);

    // Same vote again toggles it off.
    room.vote({ queueItemId: item.id, userId: 'u2', value: 1 });
    expect(room.getQueue()[0]?.score).toBe(1);

    // Switching from up to down changes the score by two.
    room.vote({ queueItemId: item.id, userId: 'u2', value: 1 });
    room.vote({ queueItemId: item.id, userId: 'u2', value: -1 });
    expect(room.getQueue()[0]?.score).toBe(0);
  });

  it('plays the highest-voted song next', () => {
    const room = makeRoom();
    room.addSongToQueue({ song, source, addedBy: 'u1', addedByNickname: 'Aman', now: 1 });
    const first = queueSecond(room, 'song-2');
    const second = queueSecond(room, 'song-3');
    room.vote({ queueItemId: second.id, userId: 'u2', value: 1 });

    expect(room.skipCurrent(10)).toBe(true);
    expect(room.getPlayback().song?.id).toBe('song-3');
    expect(room.getQueue().map((i) => i.id)).toEqual([first.id]);
  });

  it('rejects votes from people not in the room', () => {
    const room = makeRoom();
    room.addSongToQueue({ song, source, addedBy: 'u1', addedByNickname: 'Aman', now: 1 });
    const item = queueSecond(room);
    expect(room.vote({ queueItemId: item.id, userId: 'stranger', value: 1 }).ok).toBe(false);
  });
});

describe('queue limits and removal', () => {
  it('caps songs per person', () => {
    const room = makeRoom({ maxSongsPerUser: 1 });
    room.addSongToQueue({ song, source, addedBy: 'u1', addedByNickname: 'Aman', now: 1 });
    queueSecond(room);
    const extra = room.addSongToQueue({
      song: { ...song, id: 'song-3' },
      source,
      addedBy: 'u1',
      addedByNickname: 'Aman',
    });
    expect(extra.ok).toBe(false);
    if (!extra.ok) expect(extra.error).toMatch(/only have/i);
  });

  it('lets the adder remove their own song but not someone else’s', () => {
    const room = makeRoom();
    room.addSongToQueue({ song, source, addedBy: 'u1', addedByNickname: 'Aman', now: 1 });
    const item = queueSecond(room);

    expect(room.removeFromQueue(item.id, 'u2').ok).toBe(false);
    expect(room.removeFromQueue(item.id, 'u1').ok).toBe(true);
    expect(room.getQueue()).toHaveLength(0);
  });

  it('lets a host remove anyone’s song', () => {
    const room = makeRoom();
    room.addSongToQueue({ song, source, addedBy: 'u1', addedByNickname: 'Aman', now: 1 });
    const item = queueSecond(room);
    expect(room.removeFromQueue(item.id, 'host').ok).toBe(true);
  });
});

describe('skip votes, pause, and resume', () => {
  it('skips only after more than half the room agrees', () => {
    const room = makeRoom();
    room.addSongToQueue({ song, source, addedBy: 'u1', addedByNickname: 'Aman', now: 0 });
    queueSecond(room);

    // 3 listeners → 2 votes needed.
    const a = room.castSkipVote('u1', 5);
    expect(a).toMatchObject({ ok: true, value: { votes: 1, needed: 2 } });
    expect(room.getPlayback().song?.id).toBe('song-1');

    const b = room.castSkipVote('u2', 6);
    expect(b).toMatchObject({ ok: true, value: { votes: 2, needed: 2 } });
    expect(room.getPlayback().song?.id).toBe('song-2');
    expect(room.skipState().votes).toBe(0);
  });

  it('drops skip votes from members who leave or are removed', () => {
    const room = makeRoom();
    room.addSongToQueue({ song, source, addedBy: 'u1', addedByNickname: 'Aman', now: 0 });
    queueSecond(room);

    expect(room.castSkipVote('u1', 5)).toMatchObject({ ok: true, value: { votes: 1, needed: 2 } });
    room.leave('u1', 6);
    expect(room.skipState()).toEqual({ votes: 0, needed: 2 });

    expect(room.castSkipVote('u2', 7)).toMatchObject({ ok: true, value: { votes: 1, needed: 2 } });
    expect(room.getPlayback().song?.id).toBe('song-1');
    expect(room.kickMember('u2', 'host', 8).ok).toBe(true);
    expect(room.skipState()).toEqual({ votes: 0, needed: 1 });
  });

  it('only lets the host pause and resume', () => {
    const room = makeRoom();
    room.addSongToQueue({ song, source, addedBy: 'u1', addedByNickname: 'Aman', now: 1_000 });

    expect(room.pause('u1', 2_000).ok).toBe(false);
    expect(room.pause('host', 2_000).ok).toBe(true);
    expect(room.getPlayback()).toMatchObject({ status: 'paused', pausedPositionMs: 1_000 });

    expect(room.resume('u1', 5_000).ok).toBe(false);
    expect(room.resume('host', 5_000).ok).toBe(true);
    const playback = room.getPlayback();
    expect(playback.status).toBe('playing');
    expect(playback.pausedPositionMs).toBeNull();
    expect(playback.startedAtServerMs).toBe(4_000);
  });
});
