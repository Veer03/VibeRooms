import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { MediaPermissions, MediaState, RoomMember } from '@viberooms/shared';
import type { VibeSocket } from './socket';
import { useRoomMedia } from './useRoomMedia';

class FakeTrack {
  kind: 'audio' | 'video';
  stopped = false;
  private listeners = new Map<string, Set<() => void>>();

  constructor(kind: 'audio' | 'video') {
    this.kind = kind;
  }

  addEventListener(type: string, listener: () => void) {
    const set = this.listeners.get(type) ?? new Set();
    set.add(listener);
    this.listeners.set(type, set);
  }

  stop() {
    this.stopped = true;
  }
}

class FakeStream {
  tracks: FakeTrack[];

  constructor(tracks: FakeTrack[]) {
    this.tracks = tracks;
  }

  getTracks() {
    return this.tracks;
  }

  getAudioTracks() {
    return this.tracks.filter((track) => track.kind === 'audio');
  }

  getVideoTracks() {
    return this.tracks.filter((track) => track.kind === 'video');
  }

  addTrack(track: FakeTrack) {
    this.tracks.push(track);
  }
}

type Emitted = { event: string; payload: unknown };

function makeSocket(rejectMedia?: string) {
  const handlers = new Map<string, Set<(...args: unknown[]) => void>>();
  const emitted: Emitted[] = [];
  const socket = {
    on: vi.fn((event: string, handler: (...args: unknown[]) => void) => {
      const set = handlers.get(event) ?? new Set();
      set.add(handler);
      handlers.set(event, set);
    }),
    off: vi.fn((event: string, handler: (...args: unknown[]) => void) => {
      handlers.get(event)?.delete(handler);
    }),
    emit: vi.fn((event: string, payload: unknown, ack?: (result: { ok: boolean; error?: string }) => void) => {
      emitted.push({ event, payload });
      if (event === 'media:state' && ack) {
        ack(rejectMedia ? { ok: false, error: rejectMedia } : { ok: true });
      }
    }),
  };
  return { socket: socket as unknown as VibeSocket, emitted };
}

const members: RoomMember[] = [
  {
    userId: 'me',
    nickname: 'Me',
    role: 'host',
    joinedAt: 0,
  },
];

function trackOf(stream: MediaStream | null | undefined) {
  return stream?.getAudioTracks()[0] as unknown as FakeTrack | undefined;
}

function makeProps(overrides: {
  socket: VibeSocket;
  permissions?: MediaPermissions;
  mediaStates?: MediaState[];
  notify?: (kind: 'error' | 'info' | 'chat', text: string) => void;
}) {
  return {
    socket: overrides.socket,
    roomId: 'room-1',
    guestId: 'me',
    joined: true,
    connected: true,
    members,
    mediaStates: overrides.mediaStates ?? [],
    permissions: overrides.permissions ?? { voice: true, camera: false, screen: false },
    notify: overrides.notify ?? vi.fn(),
  };
}

const voiceTrack = () => new FakeTrack('audio');
let getUserMedia: ReturnType<typeof vi.fn>;

beforeEach(() => {
  vi.stubGlobal('MediaStream', FakeStream);
  getUserMedia = vi.fn(async () => new FakeStream([voiceTrack()]));
  Object.defineProperty(navigator, 'mediaDevices', {
    configurable: true,
    value: {
      getUserMedia,
      getDisplayMedia: vi.fn(async () => new FakeStream([new FakeTrack('video')])),
    },
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('useRoomMedia', () => {
  it('acquires a mic, publishes the flag, and stops tracks when permission is revoked', async () => {
    const { socket, emitted } = makeSocket();
    const { result, rerender } = renderHook((props) => useRoomMedia(props), {
      initialProps: makeProps({ socket }),
    });

    await act(async () => {
      await result.current.toggleVoice();
    });

    expect(getUserMedia).toHaveBeenCalledTimes(1);
    expect(result.current.local.voice).toBe(true);
    const stream = result.current.localStreams.me?.voice;
    expect(stream).toBeTruthy();
    const mediaState = emitted.find((entry) => entry.event === 'media:state');
    expect(mediaState?.payload).toMatchObject({ roomId: 'room-1', voice: true });

    rerender(
      makeProps({
        socket,
        permissions: { voice: false, camera: false, screen: false },
      }),
    );

    expect(result.current.local.voice).toBe(false);
    expect(trackOf(stream)?.stopped).toBe(true);
  });

  it('stops a track and notifies when the server rejects the media state', async () => {
    const notify = vi.fn();
    const { socket } = makeSocket('Voice is off in this room.');
    const { result } = renderHook((props) => useRoomMedia(props), {
      initialProps: makeProps({ socket, notify }),
    });

    await act(async () => {
      await result.current.toggleVoice();
    });

    expect(result.current.local.voice).toBe(false);
    expect(result.current.localStreams.me?.voice ?? null).toBeNull();
    expect(notify).toHaveBeenCalledWith('error', 'Voice is off in this room.');
  });

  it('drops local media when the host clears its server-confirmed flag', async () => {
    const { socket } = makeSocket();
    const { result, rerender } = renderHook((props) => useRoomMedia(props), {
      initialProps: makeProps({ socket }),
    });

    await act(async () => {
      await result.current.toggleVoice();
    });
    const stream = result.current.localStreams.me?.voice;

    rerender(
      makeProps({
        socket,
        mediaStates: [{ userId: 'me', voice: true, camera: false, screen: false, updatedAt: 1 }],
      }),
    );
    rerender(
      makeProps({
        socket,
        mediaStates: [{ userId: 'me', voice: false, camera: false, screen: false, updatedAt: 2 }],
      }),
    );

    expect(result.current.local.voice).toBe(false);
    expect(trackOf(stream)?.stopped).toBe(true);
  });

  it('refuses media the viewer is not permitted to use', async () => {
    const notify = vi.fn();
    const { socket, emitted } = makeSocket();
    const { result } = renderHook((props) => useRoomMedia(props), {
      initialProps: makeProps({ socket, notify }),
    });

    await act(async () => {
      await result.current.toggleCamera();
    });

    expect(getUserMedia).not.toHaveBeenCalled();
    expect(emitted.some((entry) => entry.event === 'media:state')).toBe(false);
    expect(notify).toHaveBeenCalledWith(
      'error',
      'You do not have permission to use camera here.',
    );
  });

  it('stops local tracks and closes peer connections on unmount', async () => {
    const { socket } = makeSocket();
    const { result, unmount } = renderHook((props) => useRoomMedia(props), {
      initialProps: makeProps({ socket }),
    });

    await act(async () => {
      await result.current.toggleVoice();
    });
    const stream = result.current.localStreams.me?.voice;
    expect(trackOf(stream)?.stopped).toBe(false);

    unmount();

    expect(trackOf(stream)?.stopped).toBe(true);
  });

  it('clears the audio alert on the next user gesture once playback is allowed', async () => {
    const { socket } = makeSocket();
    const { result } = renderHook((props) => useRoomMedia(props), {
      initialProps: makeProps({ socket }),
    });
    const play = vi
      .fn<() => Promise<void>>()
      .mockRejectedValueOnce(new Error('NotAllowedError'))
      .mockResolvedValue(undefined);
    const element = {
      muted: false,
      paused: true,
      srcObject: {},
      play,
    } as unknown as HTMLMediaElement;

    await act(async () => {
      result.current.registerMedia('voice:peer', element);
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(play).toHaveBeenCalledTimes(1);
    expect(result.current.audioBlocked).toBe(true);

    await act(async () => {
      window.dispatchEvent(new Event('pointerdown'));
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(play).toHaveBeenCalledTimes(2);
    expect(result.current.audioBlocked).toBe(false);
  });

  it('publishes a captured local-file stream, then stops it when the file ends', () => {
    const { socket, emitted } = makeSocket();
    const { result } = renderHook((props) => useRoomMedia(props), {
      initialProps: makeProps({
        socket,
        permissions: { voice: true, camera: false, screen: false, file: true },
      }),
    });
    const fileStream = new FakeStream([new FakeTrack('video'), new FakeTrack('audio')]);

    let ok = false;
    act(() => {
      ok = result.current.publishFileStream(fileStream as unknown as MediaStream);
    });

    expect(ok).toBe(true);
    expect(result.current.local.file).toBe(true);
    expect(result.current.localStreams.me?.file).toBe(fileStream);
    const published = emitted.filter((entry) => entry.event === 'media:state').at(-1);
    expect(published?.payload).toMatchObject({ roomId: 'room-1', file: true });

    act(() => {
      result.current.stopFileStream();
    });

    expect(result.current.local.file).toBe(false);
    expect(result.current.localStreams.me?.file ?? null).toBeNull();
    expect(fileStream.tracks.every((track) => track.stopped)).toBe(true);
    const stopped = emitted.filter((entry) => entry.event === 'media:state').at(-1);
    expect(stopped?.payload).toMatchObject({ roomId: 'room-1', file: false });
  });

  it('refuses to publish a local-file stream without host/mod permission', () => {
    const { socket, emitted } = makeSocket();
    const { result } = renderHook((props) => useRoomMedia(props), {
      initialProps: makeProps({ socket }),
    });
    const fileStream = new FakeStream([new FakeTrack('video')]);

    let ok = true;
    act(() => {
      ok = result.current.publishFileStream(fileStream as unknown as MediaStream);
    });

    expect(ok).toBe(false);
    expect(fileStream.tracks[0].stopped).toBe(true);
    expect(result.current.local.file).toBe(false);
    expect(emitted.some((entry) => entry.event === 'media:state')).toBe(false);
  });

  it('ignores silent or empty audio sinks when checking autoplay', async () => {
    const { socket } = makeSocket();
    const { result } = renderHook((props) => useRoomMedia(props), {
      initialProps: makeProps({ socket }),
    });
    const play = vi.fn<() => Promise<void>>().mockRejectedValue(new Error('NotAllowedError'));

    await act(async () => {
      result.current.registerMedia(
        'muted',
        { muted: true, paused: true, srcObject: {}, play } as unknown as HTMLMediaElement,
      );
      result.current.registerMedia(
        'empty',
        { muted: false, paused: true, srcObject: null, play } as unknown as HTMLMediaElement,
      );
      await Promise.resolve();
    });

    expect(play).not.toHaveBeenCalled();
    expect(result.current.audioBlocked).toBe(false);
  });
});
