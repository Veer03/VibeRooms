import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import type { LocalFileState, RoomMember } from '@viberooms/shared';
import LocalFileStage from './LocalFileStage';

const file: LocalFileState = {
  ownerId: 'host',
  ownerNickname: 'Host',
  title: 'Movie.mp4',
  durationMs: 600_000,
  status: 'playing',
  positionMs: 42_000,
  updatedAt: 1_000,
  maxViewers: 5,
};

const members: RoomMember[] = [
  { userId: 'host', nickname: 'Host', role: 'host', joinedAt: 0 },
  { userId: 'v1', nickname: 'Sam', role: 'member', joinedAt: 1 },
  { userId: 'v2', nickname: 'Aman', role: 'mod', joinedAt: 2 },
];

function props(overrides: Partial<Parameters<typeof LocalFileStage>[0]> = {}) {
  const value: Parameters<typeof LocalFileStage>[0] = {
    file,
    clockOffsetMs: 0,
    currentUserId: 'host',
    members,
    sourceUrl: 'blob:movie',
    remoteStream: null,
    viewerAllowed: true,
    canControl: true,
    isHost: true,
    control: null,
    quality: 'auto',
    onQualityChange: vi.fn(),
    onPublishStream: vi.fn(),
    onSync: vi.fn(),
    onControlRequest: vi.fn(),
    onPassHost: vi.fn(),
    ...overrides,
  };
  return value;
}

beforeEach(() => {
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);
  vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('LocalFileStage', () => {
  it('shows the owner their local file, quality picker, and Pass host menu', () => {
    const onPassHost = vi.fn();
    const onQualityChange = vi.fn();
    const onControlRequest = vi.fn();
    render(
      <LocalFileStage
        {...props({ onPassHost, onQualityChange, onControlRequest })}
      />,
    );

    const region = screen.getByRole('region', { name: 'Local video: Movie.mp4' });
    const video = region.querySelector('video') as HTMLVideoElement;
    expect(video.getAttribute('src')).toBe('blob:movie');
    expect(screen.getByText(/Streaming from your device/)).toBeTruthy();

    fireEvent.change(screen.getByLabelText('Stream quality'), { target: { value: '720p' } });
    expect(onQualityChange).toHaveBeenCalledWith('720p');

    fireEvent.click(screen.getByRole('button', { name: /Pass host/i }));
    expect(screen.getByRole('menu', { name: 'Pass host to' })).toBeTruthy();
    fireEvent.click(screen.getByRole('menuitem', { name: /Aman/ }));
    expect(onPassHost).toHaveBeenCalledWith('v2');

    fireEvent.click(screen.getByRole('button', { name: 'Stop' }));
    expect(onControlRequest).toHaveBeenCalledWith({ type: 'stop' });
  });

  it('shows guests the connection state and hides host-only controls', () => {
    render(
      <LocalFileStage
        {...props({
          currentUserId: 'v1',
          sourceUrl: null,
          canControl: false,
          isHost: false,
        })}
      />,
    );

    expect(screen.getByText(/Connecting to Host’s stream/)).toBeTruthy();
    expect(screen.queryByLabelText('Stream quality')).toBeNull();
    expect(screen.queryByRole('button', { name: /Pass host/i })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Stop' })).toBeNull();
    expect((screen.getByLabelText('Seek local video') as HTMLInputElement).disabled).toBe(true);
  });

  it('tells viewers past the P2P cap that the stream is full', () => {
    render(
      <LocalFileStage
        {...props({
          currentUserId: 'v9',
          sourceUrl: null,
          viewerAllowed: false,
          canControl: false,
          isHost: false,
        })}
      />,
    );

    expect(screen.getByText(/P2P stream full \(5\/5 viewers\)/)).toBeTruthy();
  });

  it('lets a mod control a live stream and forwards play/pause/seek', () => {
    const onControlRequest = vi.fn();
    const stream = {
      getVideoTracks: () => [{ id: 'file-video' }],
      getAudioTracks: () => [],
    } as unknown as MediaStream;
    render(
      <LocalFileStage
        {...props({
          currentUserId: 'v2',
          sourceUrl: null,
          remoteStream: stream,
          canControl: true,
          isHost: false,
          onControlRequest,
        })}
      />,
    );

    expect(screen.queryByText(/Connecting to Host’s stream/)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Pause local video' }));
    expect(onControlRequest).toHaveBeenCalledWith({ type: 'pause' });

    const seek = screen.getByLabelText('Seek local video') as HTMLInputElement;
    expect(seek.disabled).toBe(false);
    fireEvent.change(seek, { target: { value: '120000' } });
    fireEvent.pointerUp(seek);
    expect(onControlRequest).toHaveBeenCalledWith({ type: 'seek', positionMs: 120_000 });
  });
});
