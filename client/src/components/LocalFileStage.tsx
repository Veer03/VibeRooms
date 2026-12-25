import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  LocalFileControl,
  LocalFileQuality,
  LocalFileState,
  RoomMember,
} from '@viberooms/shared';
import Icon from './ui/Icon';

type ControlEnvelope = { seq: number; control: LocalFileControl } | null;

type Props = {
  file: LocalFileState;
  clockOffsetMs: number;
  currentUserId: string;
  members: RoomMember[];
  /** Object URL of the picked file. Only set for the person sharing it. */
  sourceUrl: string | null;
  /** Live WebRTC stream received from the owner. Null for the owner. */
  remoteStream: MediaStream | null;
  /** False when this viewer is past the host + 5 P2P cap. */
  viewerAllowed: boolean;
  canControl: boolean;
  isHost: boolean;
  /** Forwarded play/pause/seek request from another host/mod. */
  control: ControlEnvelope;
  quality: LocalFileQuality;
  onQualityChange: (quality: LocalFileQuality) => void;
  /** Owner publishes the captured stream (or null on cleanup). */
  onPublishStream: (stream: MediaStream | null) => void;
  /** Owner reports real playback position/status. */
  onSync: (positionMs: number, status: 'playing' | 'paused') => void;
  /** Host/mod asks the owner's player to do something. */
  onControlRequest: (control: LocalFileControl) => void;
  onPassHost: (userId: string) => void;
};

const QUALITIES: { id: LocalFileQuality; label: string; hint: string }[] = [
  { id: 'auto', label: 'Auto', hint: 'Best quality each viewer can handle (up to 1080p)' },
  { id: '1080p', label: '1080p', hint: 'Cap the stream at 1080p' },
  { id: '720p', label: '720p', hint: 'Lighter upload — good for slower connections' },
  { id: '480p', label: '480p', hint: 'Lowest bandwidth option' },
];

function formatClock(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) return '0:00';
  const total = Math.floor(ms / 1000);
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = total % 60;
  if (hours > 0) {
    return `${hours}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
  }
  return `${minutes}:${String(seconds).padStart(2, '0')}`;
}

function estimatedPositionMs(file: LocalFileState, clockOffsetMs: number, now: number): number {
  const elapsed =
    file.status === 'playing' ? Math.max(0, now + clockOffsetMs - file.updatedAt) : 0;
  const raw = file.positionMs + elapsed;
  return file.durationMs > 0 ? Math.min(file.durationMs, raw) : raw;
}

function captureStreamFromVideo(video: HTMLVideoElement): MediaStream | null {
  const candidate = video as HTMLVideoElement & {
    captureStream?: () => MediaStream;
    mozCaptureStream?: () => MediaStream;
  };
  try {
    if (typeof candidate.captureStream === 'function') return candidate.captureStream();
    if (typeof candidate.mozCaptureStream === 'function') return candidate.mozCaptureStream();
  } catch {
    return null;
  }
  return null;
}

/**
 * Stage takeover for P2P local video. The owner plays their own file at full
 * quality and streams it through WebRTC; guests watch the live stream. No
 * bytes are uploaded or stored on the server.
 */
export default function LocalFileStage({
  file,
  clockOffsetMs,
  currentUserId,
  members,
  sourceUrl,
  remoteStream,
  viewerAllowed,
  canControl,
  isHost,
  control,
  quality,
  onQualityChange,
  onPublishStream,
  onSync,
  onControlRequest,
  onPassHost,
}: Props) {
  const isOwner = file.ownerId === currentUserId && Boolean(sourceUrl);
  const videoRef = useRef<HTMLVideoElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const publishedRef = useRef(false);
  const lastPublishRef = useRef(0);
  const [playing, setPlaying] = useState(isOwner);
  const [blocked, setBlocked] = useState(false);
  const [publishError, setPublishError] = useState(false);
  const [scrubMs, setScrubMs] = useState<number | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [passOpen, setPassOpen] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);

  const onSyncRef = useRef(onSync);
  const onPublishStreamRef = useRef(onPublishStream);
  onSyncRef.current = onSync;
  onPublishStreamRef.current = onPublishStream;

  const streamReady = isOwner || Boolean(remoteStream && remoteStream.getVideoTracks().length > 0);

  const emitSync = useCallback((positionMs: number, status: 'playing' | 'paused') => {
    const stamp = Date.now();
    // Explicit events should land, but ignore accidental duplicate bursts.
    if (status === 'playing' && stamp - lastPublishRef.current < 150) return;
    lastPublishRef.current = stamp;
    onSyncRef.current(Math.max(0, positionMs), status);
  }, []);

  // Owner: stop capture and tell the mesh when the stage unmounts or the file changes.
  useEffect(() => {
    publishedRef.current = false;
    setPublishError(false);
    return () => {
      publishedRef.current = false;
      onPublishStreamRef.current(null);
    };
  }, [sourceUrl]);

  // Guest: bind the WebRTC stream to the video element and handle autoplay blocking.
  useEffect(() => {
    if (isOwner) return;
    const video = videoRef.current;
    if (!video) return;
    setBlocked(false);
    setPlaying(false);
    video.srcObject = remoteStream;
    if (remoteStream) {
      const attempt = video.play();
      if (attempt && typeof attempt.catch === 'function') {
        attempt.catch(() => {
          setBlocked(true);
          setPlaying(false);
        });
      }
    }
    return () => {
      if (video.srcObject === remoteStream) video.srcObject = null;
    };
  }, [isOwner, remoteStream]);

  // Slow UI clock while something is playing; no timers when paused/stopped.
  useEffect(() => {
    if (!isOwner && !playing) return;
    const timer = window.setInterval(() => setNow(Date.now()), 500);
    return () => window.clearInterval(timer);
  }, [isOwner, playing]);

  // Owner: report position every few seconds while playing so late joiners
  // and guests' progress bars stay close to the real local player.
  useEffect(() => {
    if (!isOwner || !playing) return;
    const timer = window.setInterval(() => {
      const video = videoRef.current;
      if (!video || video.paused) return;
      onSyncRef.current(Math.max(0, video.currentTime * 1000), 'playing');
    }, 2_500);
    return () => window.clearInterval(timer);
  }, [isOwner, playing]);

  // Owner: apply a forwarded play/pause/seek from another host or mod.
  useEffect(() => {
    if (!isOwner || !control) return;
    const video = videoRef.current;
    if (!video) return;
    const action = control.control;
    if (action.type === 'play') {
      const attempt = video.play();
      if (attempt && typeof attempt.catch === 'function') {
        attempt.catch(() => {
          setBlocked(true);
          setPlaying(false);
        });
      }
    } else if (action.type === 'pause') {
      video.pause();
    } else if (action.type === 'seek') {
      const max = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : Infinity;
      try {
        video.currentTime = Math.min(max, Math.max(0, action.positionMs / 1000));
      } catch {
        // Seeking can fail before metadata is loaded.
      }
    } else if (action.type === 'stop') {
      video.pause();
    }
  }, [isOwner, control]);

  useEffect(() => {
    function onFullscreenChange() {
      setFullscreen(document.fullscreenElement === wrapRef.current);
    }
    document.addEventListener('fullscreenchange', onFullscreenChange);
    return () => document.removeEventListener('fullscreenchange', onFullscreenChange);
  }, []);

  const durationMs = useMemo(() => {
    if (file.durationMs > 0) return file.durationMs;
    const video = videoRef.current;
    if (video && Number.isFinite(video.duration) && video.duration > 0) {
      return video.duration * 1000;
    }
    return 0;
  }, [file.durationMs, now, isOwner, streamReady]);

  const localVideoPositionMs =
    isOwner && videoRef.current && Number.isFinite(videoRef.current.currentTime)
      ? videoRef.current.currentTime * 1000
      : 0;
  const positionMs = Math.min(
    durationMs > 0 ? durationMs : Infinity,
    scrubMs ?? (isOwner ? localVideoPositionMs : estimatedPositionMs(file, clockOffsetMs, now)),
  );
  const isPlaying = isOwner ? playing : file.status === 'playing';
  const eligibleViewers = useMemo(() => {
    const others = members.filter((member) => member.userId !== file.ownerId);
    return others.slice(0, file.maxViewers);
  }, [members, file.ownerId, file.maxViewers]);
  const passTargets = members.filter(
    (member) => member.userId !== currentUserId && member.userId !== file.ownerId,
  );

  function startPlayback() {
    setBlocked(false);
    const video = videoRef.current;
    if (!video) return;
    if (isOwner) {
      const attempt = video.play();
      if (attempt && typeof attempt.catch === 'function') {
        attempt.catch(() => {
          setBlocked(true);
          setPlaying(false);
        });
      }
    } else if (remoteStream) {
      video.srcObject = remoteStream;
      const attempt = video.play();
      if (attempt && typeof attempt.catch === 'function') {
        attempt.catch(() => {
          setBlocked(true);
          setPlaying(false);
        });
      }
    }
  }

  function handleOwnerPlaying() {
    if (!isOwner) return;
    setBlocked(false);
    const video = videoRef.current;
    if (video && !publishedRef.current) {
      const stream = captureStreamFromVideo(video);
      if (stream) {
        publishedRef.current = true;
        onPublishStreamRef.current(stream);
      } else {
        setPublishError(true);
      }
    }
  }

  function handlePlay() {
    setPlaying(true);
    setBlocked(false);
    if (isOwner) emitSync((videoRef.current?.currentTime ?? 0) * 1000, 'playing');
  }

  function handlePause() {
    setPlaying(false);
    if (isOwner) emitSync((videoRef.current?.currentTime ?? 0) * 1000, 'paused');
  }

  function handleSeeked() {
    if (!isOwner) return;
    const video = videoRef.current;
    if (!video) return;
    emitSync(video.currentTime * 1000, video.paused ? 'paused' : 'playing');
  }

  function togglePlayback() {
    const video = videoRef.current;
    if (!video) return;
    if (isOwner) {
      if (video.paused) startPlayback();
      else video.pause();
      return;
    }
    if (!canControl) return;
    onControlRequest({ type: isPlaying ? 'pause' : 'play' });
  }

  function commitScrub(rawMs: number) {
    const max = durationMs > 0 ? durationMs : rawMs;
    const next = Math.min(max, Math.max(0, rawMs));
    setScrubMs(null);
    if (isOwner) {
      const video = videoRef.current;
      if (!video) return;
      try {
        video.currentTime = next / 1000;
      } catch {
        // Ignore seeks before metadata is ready; the next sync corrects it.
      }
      return;
    }
    if (canControl) onControlRequest({ type: 'seek', positionMs: next });
  }

  function toggleFullscreen() {
    const element = wrapRef.current;
    if (!element) return;
    if (document.fullscreenElement) {
      void document.exitFullscreen?.();
    } else {
      void element.requestFullscreen?.().catch(() => {});
    }
  }

  const showVideo = viewerAllowed && (isOwner ? Boolean(sourceUrl) : streamReady);

  return (
    <div
      ref={wrapRef}
      className="local-file-stage"
      role="region"
      aria-label={`Local video: ${file.title}`}
      data-fullscreen={fullscreen ? 'true' : undefined}
    >
      <video
        ref={videoRef}
        className="local-file-stage__video"
        playsInline
        preload="auto"
        src={isOwner ? sourceUrl ?? undefined : undefined}
        autoPlay={isOwner}
        onCanPlay={(event) => {
          if (!isOwner) return;
          const video = event.currentTarget;
          if (video.paused && !blocked) {
            const attempt = video.play();
            if (attempt && typeof attempt.catch === 'function') {
              attempt.catch(() => {
                setBlocked(true);
                setPlaying(false);
              });
            }
          }
        }}
        onPlaying={() => {
          setPlaying(true);
          setBlocked(false);
          handleOwnerPlaying();
        }}
        onPlay={handlePlay}
        onPause={handlePause}
        onSeeked={handleSeeked}
      />

      {!showVideo && !publishError && (
        <div className="local-file-stage__waiting">
          {!viewerAllowed ? (
            <>
              <Icon name="users" size={18} />
              <span>
                P2P stream full ({file.maxViewers}/{file.maxViewers} viewers). You can still chat
                and follow along from the room.
              </span>
            </>
          ) : (
            <>
              <span className="eq h-4 text-accent" aria-hidden="true">
                <span />
                <span />
                <span />
                <span />
              </span>
              <span>Connecting to {file.ownerNickname}’s stream…</span>
            </>
          )}
        </div>
      )}

      {publishError && isOwner && (
        <div className="local-file-stage__waiting" role="alert">
          <Icon name="video" size={18} />
          <span>
            This browser can’t capture the video for streaming. You can still watch locally — ask
            guests to use desktop Chrome, Edge, or Firefox (and try this browser there too).
          </span>
        </div>
      )}

      {blocked && showVideo && (
        <button type="button" className="local-file-stage__gate" onClick={startPlayback}>
          <span className="local-file-stage__gate-icon">
            <Icon name="play" size={22} />
          </span>
          <span>
            <strong>Tap to play</strong>
            <small>Your browser blocked autoplay for this stream.</small>
          </span>
        </button>
      )}

      <div className="local-file-stage__top">
        <span className="local-file-stage__badge">
          <span className="live-dot !h-1.5 !w-1.5" aria-hidden="true" />
          {isOwner ? 'Streaming from your device' : `Streaming from ${file.ownerNickname}`}
          <span className="local-file-stage__badge-dim">· P2P</span>
        </span>
        <div className="local-file-stage__top-actions">
          {isOwner && (
            <label className="local-file-stage__quality" title="Stream quality for viewers">
              <span>Quality</span>
              <select
                aria-label="Stream quality"
                value={quality}
                onChange={(event) => onQualityChange(event.target.value as LocalFileQuality)}
              >
                {QUALITIES.map((option) => (
                  <option key={option.id} value={option.id} title={option.hint}>
                    {option.label}
                  </option>
                ))}
              </select>
            </label>
          )}
          {isHost && passTargets.length > 0 && (
            <div className="local-file-stage__pass">
              <button
                type="button"
                className="local-file-stage__chip"
                aria-haspopup="menu"
                aria-expanded={passOpen}
                onClick={() => setPassOpen((open) => !open)}
              >
                <Icon name="users" size={12} />
                Pass host
              </button>
              {passOpen && (
                <div role="menu" aria-label="Pass host to" className="local-file-stage__menu">
                  <p>
                    {isOwner
                      ? 'Pass host to someone else. You stay a mod and keep streaming this file.'
                      : 'Pass host to someone else. You stay a mod.'}
                  </p>
                  {passTargets.map((member) => (
                    <button
                      key={member.userId}
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setPassOpen(false);
                        onPassHost(member.userId);
                      }}
                    >
                      {member.nickname}
                      <span>{member.role === 'mod' ? 'mod' : 'member'}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      <div className="local-file-stage__bar">
        <button
          type="button"
          className="local-file-stage__play"
          onClick={togglePlayback}
          disabled={(isOwner && blocked) || (!isOwner && !canControl)}
          aria-label={isPlaying ? 'Pause local video' : 'Play local video'}
          title={
            !isOwner && !canControl
              ? 'Only hosts and mods can control local playback'
              : isPlaying
                ? 'Pause'
                : 'Play'
          }
        >
          <Icon name={isPlaying ? 'pause' : 'play'} size={18} />
        </button>
        <span className="local-file-stage__time">{formatClock(positionMs)}</span>
        <input
          type="range"
          className="local-file-stage__seek"
          aria-label="Seek local video"
          min={0}
          max={Math.max(1, durationMs)}
          step={1}
          value={Math.min(Math.max(1, durationMs), Math.round(positionMs))}
          disabled={!canControl || !streamReady}
          style={{
            ['--seek-progress' as string]: `${
              durationMs > 0 ? Math.min(100, Math.max(0, (positionMs / durationMs) * 100)) : 0
            }%`,
          }}
          onChange={(event) => setScrubMs(Number(event.currentTarget.value))}
          onPointerUp={(event) => commitScrub(Number(event.currentTarget.value))}
          onTouchEnd={(event) => commitScrub(Number(event.currentTarget.value))}
          onKeyUp={(event) => commitScrub(Number(event.currentTarget.value))}
          onPointerCancel={() => setScrubMs(null)}
          onBlur={() => setScrubMs(null)}
        />
        <span className="local-file-stage__time">{formatClock(durationMs)}</span>
        <span
          className="local-file-stage__viewers"
          title={`P2P local video works for ${file.maxViewers} remote viewers`}
        >
          <Icon name="users" size={12} />
          {Math.min(eligibleViewers.length, file.maxViewers)}/{file.maxViewers}
        </span>
        <button
          type="button"
          className="local-file-stage__icon-btn"
          onClick={toggleFullscreen}
          aria-label={fullscreen ? 'Exit fullscreen' : 'Fullscreen'}
          title={fullscreen ? 'Exit fullscreen' : 'Fullscreen'}
        >
          <Icon name="theater" size={16} />
        </button>
        {canControl && (
          <button
            type="button"
            className="local-file-stage__stop"
            onClick={() => onControlRequest({ type: 'stop' })}
            title="Stop for everyone and return to the normal stage"
          >
            Stop
          </button>
        )}
      </div>
    </div>
  );
}
