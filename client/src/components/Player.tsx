import { useEffect, useRef, useState } from 'react';
import type { PlaybackState } from '@viberooms/shared';
import { loadYouTubeApi, type YouTubePlayer as YTPlayer } from '../lib/youtubeIframe';
import { DRIFT_CHECK_INTERVAL_MS, shouldResync, targetSeconds } from '../lib/sync';
import MusicVisualizer, { EqualizerBars, MusicBackdrop } from './MusicVisualizer';
import SegmentedControl from './ui/SegmentedControl';
import TactileButton from './ui/TactileButton';

export type PlayerProps = {
  playback: PlaybackState;
  clockOffsetMs: number;
  onBroken: (songId: string, code: number) => void;
  /** Called when a listener tries to pause locally while the room is playing. */
  onLocalControlBlocked?: () => void;
  /** View the player opens in (room kind decides music vs video). */
  initialMode?: 'music' | 'video';
  /** Called whenever the viewer enters or leaves Theater mode. */
  onTheaterChange?: (active: boolean) => void;
  /** Room playback controls, surfaced inside Theater so mods never have to leave it. */
  canControlPlayback?: boolean;
  skipState?: { votes: number; needed: number };
  onPause?: () => void;
  onResume?: () => void;
  onSkipVote?: () => void;
  onAddSong?: () => void;
};

type PlayerMode = 'music' | 'video' | 'theater';

const BROKEN_CODES = new Set([2, 5, 100, 101, 150, 153]);

const MODES: { id: PlayerMode; label: string }[] = [
  { id: 'music', label: 'Music' },
  { id: 'video', label: 'Video' },
  { id: 'theater', label: 'Theater' },
];

export default function Player({
  playback,
  clockOffsetMs,
  onBroken,
  onLocalControlBlocked,
  initialMode,
  onTheaterChange,
  canControlPlayback,
  skipState,
  onPause,
  onResume,
  onSkipVote,
  onAddSong,
}: PlayerProps) {
  const source = playback.source;
  if (!source) {
    return (
      <div className="flex h-full w-full items-center justify-center rounded-[1.1rem] border border-dashed border-line bg-surface-2 text-sm text-muted">
        Nothing is playing yet
      </div>
    );
  }

  if (source.source === 'youtube') {
    return (
      <YouTubePlayer
        playback={playback}
        clockOffsetMs={clockOffsetMs}
        onBroken={onBroken}
        onLocalControlBlocked={onLocalControlBlocked}
        initialMode={initialMode}
        onTheaterChange={onTheaterChange}
        canControlPlayback={canControlPlayback}
        skipState={skipState}
        onPause={onPause}
        onResume={onResume}
        onSkipVote={onSkipVote}
        onAddSong={onAddSong}
      />
    );
  }

  if (!source.streamUrl) {
    return (
      <div className="flex h-full w-full items-center justify-center rounded-[1.1rem] border border-dashed border-danger/40 bg-danger-soft px-4 text-center text-sm text-danger">
        This {source.source} track is missing its stream link. Skip it or add another pick.
      </div>
    );
  }

  return <AudioPlayer playback={playback} clockOffsetMs={clockOffsetMs} onBroken={onBroken} />;
}

function YouTubePlayer({
  playback,
  clockOffsetMs,
  onBroken,
  onLocalControlBlocked,
  initialMode = 'video',
  onTheaterChange,
  canControlPlayback = false,
  skipState,
  onPause,
  onResume,
  onSkipVote,
  onAddSong,
}: PlayerProps) {
  const mountRef = useRef<HTMLDivElement>(null);
  const playerRef = useRef<YTPlayer | null>(null);
  const playbackRef = useRef(playback);
  const offsetRef = useRef(clockOffsetMs);
  const onBrokenRef = useRef(onBroken);
  const onLocalControlBlockedRef = useRef(onLocalControlBlocked);
  const onTheaterChangeRef = useRef(onTheaterChange);
  const lastBlockedAtRef = useRef(0);
  const [blocked, setBlocked] = useState(false);
  const [ready, setReady] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [mode, setMode] = useState<PlayerMode>(() => (initialMode === 'music' ? 'music' : 'video'));
  const lastNonTheaterModeRef = useRef<Exclude<PlayerMode, 'theater'>>(
    initialMode === 'music' ? 'music' : 'video',
  );

  playbackRef.current = playback;
  offsetRef.current = clockOffsetMs;
  onBrokenRef.current = onBroken;
  onLocalControlBlockedRef.current = onLocalControlBlocked;
  onTheaterChangeRef.current = onTheaterChange;

  // Let the room know when this viewer is in Theater so it can pop up chat
  // messages above the playing stage.
  useEffect(() => {
    onTheaterChangeRef.current?.(mode === 'theater');
  }, [mode]);
  useEffect(() => () => onTheaterChangeRef.current?.(false), []);

  const videoId = playback.source?.sourceId ?? null;

  useEffect(() => {
    let cancelled = false;
    let interval: number | undefined;

    loadYouTubeApi()
      .then((YT) => {
        if (cancelled || !mountRef.current || !videoId) return;
        const player = new YT.Player(mountRef.current, {
          width: '100%',
          height: '100%',
          videoId,
          playerVars: {
            controls: 1,
            rel: 0,
            playsinline: 1,
            origin: window.location.origin,
          },
          events: {
            onReady: () => {
              setReady(true);
              const current = playbackRef.current;
              const start = targetSeconds(current, offsetRef.current);
              player.seekTo(start, true);
              if (current.status === 'playing') player.playVideo();
            },
            onStateChange: (event) => {
              if (event.data === YT.PlayerState.PLAYING) {
                setBlocked(false);
                return;
              }
              // Only hosts/mods control playback. If a listener uses YouTube's
              // native pause button while the room is playing, snap back and
              // explain why. (A server pause updates playbackRef first.)
              if (event.data === YT.PlayerState.PAUSED && playbackRef.current.status === 'playing') {
                const current = playbackRef.current;
                try {
                  player.seekTo(targetSeconds(current, offsetRef.current), true);
                  player.playVideo();
                } catch {
                  // Player may still be settling; the drift check will retry.
                }
                const now = Date.now();
                if (now - lastBlockedAtRef.current > 2_000) {
                  lastBlockedAtRef.current = now;
                  onLocalControlBlockedRef.current?.();
                }
              }
            },
            onAutoplayBlocked: () => setBlocked(true),
            onError: (event) => {
              const current = playbackRef.current;
              if (current.song && BROKEN_CODES.has(event.data)) {
                onBrokenRef.current(current.song.id, event.data);
              }
            },
          },
        });
        playerRef.current = player;

        interval = window.setInterval(() => {
          const current = playbackRef.current;
          if (current.status !== 'playing' || !current.source) return;
          if (player.getPlayerState() !== YT.PlayerState.PLAYING) return;
          const currentSeconds = player.getCurrentTime();
          if (shouldResync(currentSeconds, current, offsetRef.current)) {
            player.seekTo(targetSeconds(current, offsetRef.current), true);
          }
        }, DRIFT_CHECK_INTERVAL_MS);
      })
      .catch((e: unknown) => {
        setLoadError(e instanceof Error ? e.message : 'Could not load the YouTube player');
      });

    return () => {
      cancelled = true;
      if (interval) window.clearInterval(interval);
      playerRef.current?.destroy();
      playerRef.current = null;
      setReady(false);
    };
  }, [videoId]);

  useEffect(() => {
    const player = playerRef.current;
    if (!player || !ready) return;
    if (playback.status === 'paused') {
      player.pauseVideo();
    } else if (playback.status === 'playing') {
      if (shouldResync(player.getCurrentTime(), playback, clockOffsetMs)) {
        player.seekTo(targetSeconds(playback, clockOffsetMs), true);
      }
      player.playVideo();
    }
  }, [playback.status, playback.startedAtServerMs, clockOffsetMs, ready]);

  // Background tabs throttle timers; snap back in sync when the tab returns.
  useEffect(() => {
    if (!ready) return;
    function resync() {
      if (document.visibilityState !== 'visible') return;
      const player = playerRef.current;
      const current = playbackRef.current;
      if (!player || !current.source || current.status !== 'playing') return;
      try {
        player.seekTo(targetSeconds(current, offsetRef.current), true);
        player.playVideo();
      } catch {
        // Player may still be initialising; the interval will catch up.
      }
    }
    document.addEventListener('visibilitychange', resync);
    window.addEventListener('online', resync);
    return () => {
      document.removeEventListener('visibilitychange', resync);
      window.removeEventListener('online', resync);
    };
  }, [ready]);

  // Escape leaves theater mode.
  useEffect(() => {
    if (mode !== 'theater') return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') setMode(lastNonTheaterModeRef.current);
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mode]);

  function chooseMode(next: PlayerMode) {
    if (next !== 'theater') lastNonTheaterModeRef.current = next;
    setMode(next);
  }

  if (!videoId) return null;

  const isMusic = mode === 'music';
  const isTheater = mode === 'theater';
  const artworkUrl = playback.source?.thumbnailUrl;

  // One frame element, kept at the same React position and key in every mode.
  // The mounted YouTube iframe therefore survives Music <-> Video <-> Theater
  // instead of being torn down and left pointing at a detached DOM node.
  const frame = (
    <div
      key="video"
      className={
        isTheater
          ? 'aspect-video min-h-[210px] w-full max-w-[min(100%,calc((100dvh-8rem)*16/9))] overflow-hidden rounded-2xl border border-line-strong bg-black shadow-2xl'
          : isMusic
            ? 'relative h-full min-h-[210px] w-full shrink-0 overflow-hidden bg-black sm:min-w-[220px] sm:w-[48%] sm:max-w-[440px]'
            : 'relative h-full min-h-[210px] w-full overflow-hidden bg-black'
      }
    >
      <div ref={mountRef} className="h-full w-full" />
    </div>
  );

  return (
    <div
      data-theater={isTheater ? 'true' : undefined}
      className={
        isTheater
          ? 'fixed inset-0 z-[60] flex flex-col gap-3 overflow-y-auto bg-bg/97 p-4 text-ink backdrop-blur-sm sm:gap-4 sm:p-6'
          : 'flex h-full w-full flex-col gap-1.5'
      }
    >
      {isTheater && (
        <div key="theater-header" className="flex items-center justify-between gap-4">
          <div className="min-w-0">
            <p className="truncate font-display text-lg font-semibold sm:text-xl">
              {playback.song?.title}
            </p>
            <p className="truncate text-xs text-muted">{playback.song?.artist} · YouTube</p>
          </div>
          <TactileButton
            type="button"
            onClick={() => setMode(lastNonTheaterModeRef.current)}
            className="btn btn-secondary btn-sm shrink-0"
          >
            Exit theater
          </TactileButton>
        </div>
      )}

      <div
        key="stage"
        className={
          isTheater
            ? 'flex min-h-0 flex-1 items-center justify-center'
            : 'relative flex min-h-0 flex-1 overflow-hidden rounded-[1.1rem] bg-[#0c0e0b]'
        }
      >
        {isMusic && (
          <>
            <div className="absolute inset-0 z-0" aria-hidden="true">
              <MusicBackdrop />
            </div>
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 z-0 bg-[radial-gradient(80%_100%_at_10%_10%,var(--accent-soft),transparent_60%)]"
            />
            <div className="relative z-10 hidden min-w-0 flex-1 flex-col justify-between gap-2 p-4 sm:flex sm:p-5">
              <div className="min-w-0">
                <p className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-2.5 py-1 text-[0.6rem] font-bold uppercase tracking-[0.14em] text-[#f4f0e3]/80">
                  <EqualizerBars playing={playback.status === 'playing'} className="h-2.5 gap-0.5" />
                  YouTube · music mode
                </p>
                <p className="mt-3 line-clamp-2 font-display text-[clamp(1.25rem,2.4vw,1.9rem)] font-semibold leading-[1.08] tracking-tight text-[#f4f0e3]">
                  {playback.song?.title}
                </p>
                <p className="mt-1 truncate text-sm text-[#f4f0e3]/65">{playback.song?.artist}</p>
              </div>
              <div className="hidden min-w-0 items-end gap-3 lg:flex">
                <div className="vr-art h-16 w-16 shrink-0 overflow-hidden rounded-xl border border-white/10 bg-white/5 shadow-lg">
                  {artworkUrl ? (
                    <img src={artworkUrl} alt="" className="h-full w-full object-cover" referrerPolicy="no-referrer" />
                  ) : (
                    <span className="flex h-full w-full items-center justify-center text-2xl text-[#f4f0e3]/70">♪</span>
                  )}
                </div>
                <p className="pb-1 text-[0.68rem] leading-snug text-[#f4f0e3]/45">
                  The video stays here with its own controls — use the room controls to pause so
                  everyone stays together.
                </p>
              </div>
            </div>
          </>
        )}
        {frame}
      </div>

      {isTheater ? (
        <div key="theater-footer" className="flex flex-wrap items-center gap-2">
          {canControlPlayback && playback.status === 'playing' && onPause && (
            <TactileButton type="button" onClick={onPause} className="btn btn-primary btn-sm">
              Pause for everyone
            </TactileButton>
          )}
          {canControlPlayback && playback.status === 'paused' && onResume && (
            <TactileButton type="button" onClick={onResume} className="btn btn-primary btn-sm">
              Resume for everyone
            </TactileButton>
          )}
          {onSkipVote && skipState && (
            <TactileButton type="button" onClick={onSkipVote} className="btn btn-secondary btn-sm">
              Skip ({skipState.votes}/{skipState.needed})
            </TactileButton>
          )}
          {onAddSong && (
            <TactileButton type="button" onClick={onAddSong} className="btn btn-secondary btn-sm">
              Add to queue
            </TactileButton>
          )}
          {loadError && <p className="text-xs text-danger">{loadError}</p>}
          {blocked && (
            <TactileButton
              type="button"
              onClick={() => {
                playerRef.current?.playVideo();
                setBlocked(false);
              }}
              className="btn btn-primary btn-sm self-start"
            >
              Tap to play
            </TactileButton>
          )}
        </div>
      ) : (
        <div key="controls" className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className="text-[0.64rem] font-bold uppercase tracking-[0.14em] text-faint">View</span>
          <SegmentedControl<PlayerMode>
            ariaLabel="Player view"
            items={MODES}
            value={mode}
            onChange={chooseMode}
          />
          {loadError && <span className="text-xs text-danger">{loadError}</span>}
          {blocked && (
            <TactileButton
              type="button"
              onClick={() => {
                playerRef.current?.playVideo();
                setBlocked(false);
              }}
              className="btn btn-primary btn-xs ml-auto"
            >
              Tap to play
            </TactileButton>
          )}
        </div>
      )}
    </div>
  );
}

function AudioPlayer({ playback, clockOffsetMs, onBroken }: PlayerProps) {
  const audioRef = useRef<HTMLAudioElement>(null);
  const playbackRef = useRef(playback);
  const offsetRef = useRef(clockOffsetMs);
  const onBrokenRef = useRef(onBroken);
  const reportedRef = useRef<string | null>(null);
  const [blocked, setBlocked] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  playbackRef.current = playback;
  offsetRef.current = clockOffsetMs;
  onBrokenRef.current = onBroken;

  const streamUrl = playback.source?.streamUrl ?? null;
  const songId = playback.song?.id ?? null;

  async function play(audio: HTMLAudioElement) {
    try {
      await audio.play();
      setBlocked(false);
    } catch {
      setBlocked(true);
    }
  }

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio || !streamUrl) return;
    setLoadError(null);

    function seekToTarget() {
      const current = playbackRef.current;
      try {
        audio!.currentTime = targetSeconds(current, offsetRef.current);
      } catch {
        // Seeking before metadata is ready is ignored; loadedmetadata retries.
      }
      if (current.status === 'playing') void play(audio!);
    }

    if (audio.readyState >= 1) seekToTarget();
    else audio.addEventListener('loadedmetadata', seekToTarget, { once: true });

    const interval = window.setInterval(() => {
      const current = playbackRef.current;
      if (current.status !== 'playing') return;
      if (shouldResync(audio.currentTime, current, offsetRef.current)) {
        try {
          audio.currentTime = targetSeconds(current, offsetRef.current);
        } catch {
          // Ignore transient seek failures.
        }
      }
    }, DRIFT_CHECK_INTERVAL_MS);

    return () => {
      window.clearInterval(interval);
      audio.removeEventListener('loadedmetadata', seekToTarget);
    };
  }, [streamUrl]);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio || !streamUrl) return;
    if (playback.status === 'paused') {
      audio.pause();
    } else if (playback.status === 'playing') {
      if (shouldResync(audio.currentTime, playback, clockOffsetMs)) {
        try {
          audio.currentTime = targetSeconds(playback, clockOffsetMs);
        } catch {
          // Ignore transient seek failures.
        }
      }
      void play(audio);
    }
  }, [playback.status, playback.startedAtServerMs, clockOffsetMs, streamUrl]);

  // Background tabs can suspend audio timers; re-seek when the tab returns.
  useEffect(() => {
    function resync() {
      if (document.visibilityState !== 'visible') return;
      const audio = audioRef.current;
      const current = playbackRef.current;
      if (!audio || !current.source || current.status !== 'playing') return;
      try {
        audio.currentTime = targetSeconds(current, offsetRef.current);
        void play(audio);
      } catch {
        // Ignore transient seek failures.
      }
    }
    document.addEventListener('visibilitychange', resync);
    window.addEventListener('online', resync);
    return () => {
      document.removeEventListener('visibilitychange', resync);
      window.removeEventListener('online', resync);
    };
  }, []);

  function handleError() {
    if (!songId || reportedRef.current === songId) return;
    reportedRef.current = songId;
    setLoadError('This audio stream could not be loaded. Skipping…');
    onBrokenRef.current(songId, -1);
  }

  if (!playback.source) return null;

  return (
    <div className="relative h-full w-full">
      <MusicVisualizer
        title={playback.song?.title}
        artist={playback.song?.artist}
        artworkUrl={playback.source.thumbnailUrl}
        source={playback.source.source}
        playing={playback.status === 'playing'}
      />
      <audio ref={audioRef} src={streamUrl ?? undefined} preload="auto" onError={handleError} className="hidden" />
      {(loadError || blocked) && (
        <div className="absolute inset-x-3 bottom-3 z-20 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-surface/95 px-3 py-2 text-xs shadow-lg backdrop-blur">
          {loadError && <span className="text-danger">{loadError}</span>}
          {blocked && (
            <TactileButton
              type="button"
              onClick={() => {
                const audio = audioRef.current;
                if (audio) void play(audio);
              }}
              className="btn btn-primary btn-xs"
            >
              Tap to play audio
            </TactileButton>
          )}
        </div>
      )}
    </div>
  );
}
