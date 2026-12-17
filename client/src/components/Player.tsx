import { useEffect, useRef, useState } from 'react';
import type { PlaybackState } from '@viberooms/shared';
import { loadYouTubeApi, type YouTubePlayer as YTPlayer } from '../lib/youtubeIframe';
import { DRIFT_CHECK_INTERVAL_MS, shouldResync, targetSeconds } from '../lib/sync';
import MusicVisualizer, { EqualizerBars, MusicBackdrop } from './MusicVisualizer';

export type PlayerProps = {
  playback: PlaybackState;
  clockOffsetMs: number;
  onBroken: (songId: string, code: number) => void;
  /** Called when a listener tries to pause locally while the room is playing. */
  onLocalControlBlocked?: () => void;
};

type PlayerMode = 'music' | 'video' | 'theater';

const BROKEN_CODES = new Set([2, 5, 100, 101, 150, 153]);

const MODES: { id: PlayerMode; label: string }[] = [
  { id: 'music', label: 'Music' },
  { id: 'video', label: 'Video' },
  { id: 'theater', label: 'Theater' },
];

export default function Player({ playback, clockOffsetMs, onBroken, onLocalControlBlocked }: PlayerProps) {
  const source = playback.source;
  if (!source) {
    return (
      <div className="flex aspect-video w-full items-center justify-center rounded-xl border border-dashed border-slate-700 bg-slate-950 text-sm text-slate-500">
        No song playing yet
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
      />
    );
  }

  if (!source.streamUrl) {
    return (
      <div className="flex aspect-video w-full items-center justify-center rounded-xl border border-dashed border-rose-900 bg-slate-950 px-4 text-center text-sm text-rose-300">
        This {source.source} track is missing its stream link. Skip it or add another song.
      </div>
    );
  }

  return <AudioPlayer playback={playback} clockOffsetMs={clockOffsetMs} onBroken={onBroken} />;
}

function YouTubePlayer({ playback, clockOffsetMs, onBroken, onLocalControlBlocked }: PlayerProps) {
  const mountRef = useRef<HTMLDivElement>(null);
  const playerRef = useRef<YTPlayer | null>(null);
  const playbackRef = useRef(playback);
  const offsetRef = useRef(clockOffsetMs);
  const onBrokenRef = useRef(onBroken);
  const onLocalControlBlockedRef = useRef(onLocalControlBlocked);
  const lastBlockedAtRef = useRef(0);
  const [blocked, setBlocked] = useState(false);
  const [ready, setReady] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [mode, setMode] = useState<PlayerMode>('music');
  const lastNonTheaterModeRef = useRef<Exclude<PlayerMode, 'theater'>>('music');

  playbackRef.current = playback;
  offsetRef.current = clockOffsetMs;
  onBrokenRef.current = onBroken;
  onLocalControlBlockedRef.current = onLocalControlBlocked;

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

  return (
    <div
      className={
        isTheater
          ? 'fixed inset-0 z-50 flex flex-col gap-3 overflow-y-auto bg-slate-950/98 p-4 text-slate-100 backdrop-blur-sm sm:gap-4 sm:p-6'
          : 'space-y-2'
      }
    >
      <div className={isTheater ? 'flex items-center justify-between gap-4' : 'hidden'}>
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold sm:text-base">{playback.song?.title}</p>
          <p className="truncate text-xs text-slate-400">
            {playback.song?.artist} · YouTube
          </p>
        </div>
        <button
          onClick={() => setMode(lastNonTheaterModeRef.current)}
          className="shrink-0 rounded-lg border border-slate-600 bg-slate-900 px-3 py-1.5 text-xs font-semibold text-slate-100 hover:border-indigo-400 hover:bg-slate-800"
        >
          Exit theater
        </button>
      </div>

      <div
        className={
          isTheater
            ? 'flex min-h-0 flex-1 items-center justify-center'
            : isMusic
              ? 'relative flex w-full flex-col items-center gap-5 overflow-hidden rounded-2xl border border-slate-800 bg-slate-950 p-4 sm:flex-row sm:gap-6 sm:p-6'
              : 'space-y-2'
        }
      >
        <div className={isMusic ? 'absolute inset-0 z-0' : 'hidden'} aria-hidden="true">
          <MusicBackdrop />
        </div>

        <div
          className={
            isMusic
              ? 'relative z-10 flex min-w-0 flex-1 flex-col items-center gap-3 text-center sm:items-start sm:text-left'
              : 'hidden'
          }
        >
          <div className="vr-art relative h-20 w-20 shrink-0 overflow-hidden rounded-2xl border border-white/10 bg-gradient-to-br from-indigo-500/40 via-fuchsia-500/30 to-cyan-400/30 shadow-xl sm:h-24 sm:w-24">
            {artworkUrl ? (
              <img src={artworkUrl} alt="" className="h-full w-full object-cover" />
            ) : (
              <span className="flex h-full w-full items-center justify-center text-3xl text-indigo-200">
                ♪
              </span>
            )}
          </div>
          <div className="min-w-0 max-w-full">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-indigo-300">
              YouTube · music mode
            </p>
            <p className="mt-1 truncate text-xl font-bold sm:text-2xl">{playback.song?.title}</p>
            <p className="truncate text-sm text-slate-400">{playback.song?.artist}</p>
          </div>
          <EqualizerBars playing={playback.status === 'playing'} />
        </div>

        {/* The iframe lives in a single stable wrapper so switching views never hides or remounts it. */}
        <div
          className={
            isTheater
              ? 'aspect-video w-full max-w-[min(100%,calc((100dvh-8rem)*16/9))] overflow-hidden rounded-2xl border border-slate-700 bg-black shadow-2xl'
              : isMusic
                ? 'relative z-10 aspect-video min-h-[210px] w-full max-w-[400px] shrink-0 overflow-hidden rounded-xl border border-slate-700 bg-black shadow-2xl'
                : 'aspect-video min-h-[210px] w-full overflow-hidden rounded-xl border border-slate-800 bg-black'
          }
        >
          <div ref={mountRef} className="h-full w-full" />
        </div>
      </div>

      <div className={isTheater ? 'hidden' : 'flex flex-wrap items-center gap-2'}>
        <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
          View
        </span>
        {MODES.map((entry) => (
          <button
            key={entry.id}
            onClick={() => chooseMode(entry.id)}
            aria-pressed={mode === entry.id}
            className={`rounded-lg border px-3 py-1 text-xs font-semibold transition ${
              mode === entry.id
                ? 'border-indigo-500 bg-indigo-500/20 text-indigo-200'
                : 'border-slate-700 text-slate-300 hover:border-slate-500'
            }`}
          >
            {entry.label}
          </button>
        ))}
      </div>

      {loadError && <p className="text-xs text-rose-400">{loadError}</p>}
      {blocked && (
        <button
          onClick={() => {
            playerRef.current?.playVideo();
            setBlocked(false);
          }}
          className="rounded-lg bg-indigo-500 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-400"
        >
          Tap to play
        </button>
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
    <div className="space-y-2">
      <MusicVisualizer
        title={playback.song?.title}
        artist={playback.song?.artist}
        artworkUrl={playback.source.thumbnailUrl}
        source={playback.source.source}
        playing={playback.status === 'playing'}
      />
      <audio ref={audioRef} src={streamUrl ?? undefined} preload="auto" onError={handleError} className="hidden" />
      {loadError && <p className="text-xs text-rose-400">{loadError}</p>}
      {blocked && (
        <button
          onClick={() => {
            const audio = audioRef.current;
            if (audio) void play(audio);
          }}
          className="rounded-lg bg-indigo-500 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-400"
        >
          Tap to play audio
        </button>
      )}
    </div>
  );
}
