import { describe, expect, it } from 'vitest';
import type { Playable, Song } from '@viberooms/shared';
import { isFinished, positionMsAt, targetSecondsAt } from './PlaybackClock.js';
import { QueueEngine } from './QueueEngine.js';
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

function roomWithSong(durationMs = 180_000) {
  const room = new RoomEngine({
    id: 'room-1',
    name: 'Room',
    slug: 'room',
    genre: null,
    language: null,
    isPublic: true,
    maxMembers: 10,
    createdAt: 0,
    hostId: null,
  });
  room.join({ userId: 'u1', nickname: 'Aman', now: 0 });
  return { room, source: { ...source, durationMs } };
}

describe('PlaybackClock', () => {
  const playing = {
    status: 'playing' as const,
    song,
    source,
    startedAtServerMs: 1_000,
    pausedPositionMs: null,
  };

  it('computes song position and target seconds', () => {
    expect(positionMsAt(playing, 1_500)).toBe(500);
    expect(positionMsAt(playing, 500)).toBe(0);
    expect(targetSecondsAt(playing, 4_000)).toBe(3);
  });

  it('uses the paused position while paused', () => {
    const paused = { ...playing, status: 'paused' as const, pausedPositionMs: 12_000 };
    expect(positionMsAt(paused, 99_000)).toBe(12_000);
  });

  it('finishes after duration plus gap', () => {
    const short = { ...playing, source: { ...source, durationMs: 10_000 } };
    expect(isFinished(short, 1_000 + 10_000)).toBe(false);
    expect(isFinished(short, 1_000 + 10_000 + 1_500)).toBe(true);
  });

  it('never finishes idle or paused playback', () => {
    expect(isFinished({ ...playing, status: 'idle', startedAtServerMs: null }, 999_999)).toBe(false);
    expect(isFinished({ ...playing, status: 'paused', pausedPositionMs: 0 }, 999_999)).toBe(false);
  });
});

describe('QueueEngine', () => {
  it('adds, removes, and returns items in FIFO order', () => {
    const queue = new QueueEngine();
    const first = queue.add({ roomId: 'r', song, source, addedBy: 'u', addedByNickname: 'A', createdAt: 1 });
    const second = queue.add({ roomId: 'r', song, source, addedBy: 'u', addedByNickname: 'A', createdAt: 2 });
    expect(queue.list().map((i) => i.id)).toEqual([first.id, second.id]);
    expect(queue.remove(first.id)).toBe(true);
    expect(queue.next()?.id).toBe(second.id);
    expect(queue.next()).toBeNull();
  });
});

describe('RoomEngine playback', () => {
  it('starts playing the first added song automatically', () => {
    const { room } = roomWithSong(60_000);
    const added = room.addSongToQueue({
      song,
      source,
      addedBy: 'u1',
      addedByNickname: 'Aman',
      now: 1_000,
    });
    expect(added.ok).toBe(true);
    const playback = room.getPlayback();
    expect(playback.status).toBe('playing');
    expect(playback.song?.id).toBe(song.id);
    expect(playback.startedAtServerMs).toBe(1_000);
    expect(room.getQueue()).toHaveLength(0);
  });

  it('queues the second song until the first finishes', () => {
    const { room } = roomWithSong(10_000);
    room.addSongToQueue({ song, source: { ...source, durationMs: 10_000 }, addedBy: 'u1', addedByNickname: 'A', now: 0 });
    room.addSongToQueue({ song, source, addedBy: 'u1', addedByNickname: 'A', now: 1 });
    expect(room.getQueue()).toHaveLength(1);
    expect(room.tick(5_000)).toBe(false);
    expect(room.tick(11_500)).toBe(true);
    expect(room.getQueue()).toHaveLength(0);
    expect(room.getPlayback().startedAtServerMs).toBe(11_500);
  });

  it('skips broken current songs and goes idle when the queue empties', () => {
    const { room } = roomWithSong();
    room.addSongToQueue({ song, source, addedBy: 'u1', addedByNickname: 'A', now: 0 });
    expect(room.reportBroken('other-song', 100)).toBe(false);
    expect(room.reportBroken(song.id, 100)).toBe(true);
    expect(room.getPlayback().status).toBe('idle');
  });

  it('rejects blocked or non-embeddable songs', () => {
    const { room } = roomWithSong();
    expect(
      room.addSongToQueue({
        song: { ...song, blocked: true },
        source,
        addedBy: 'u1',
        addedByNickname: 'A',
      }).ok,
    ).toBe(false);
    expect(
      room.addSongToQueue({
        song,
        source: { ...source, embeddable: false },
        addedBy: 'u1',
        addedByNickname: 'A',
      }).ok,
    ).toBe(false);
  });

  it('rejects queueing by people who are not in the room', () => {
    const { room } = roomWithSong();
    const result = room.addSongToQueue({ song, source, addedBy: 'nobody', addedByNickname: 'X' });
    expect(result.ok).toBe(false);
  });
});
