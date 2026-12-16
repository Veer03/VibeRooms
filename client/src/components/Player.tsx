import { useEffect, useRef, useState } from 'react';
import type { PlaybackState } from '@viberooms/shared';
import { loadYouTubeApi, type YouTubePlayer as YTPlayer } from '../lib/youtubeIframe';
import { shouldResync, targetSeconds } from '../lib/sync';

type Props = {
  playback: PlaybackState;
  clockOffsetMs: number;
  onBroken: (songId: string, code: number) => void;
};

const BROKEN_CODES = new Set([2, 5, 100, 101, 150, 153]);

export default function Player({ playback, clockOffsetMs, onBroken }: Props) {
  const source = playback.source;
  if (!source) {
    return (
      <div className="flex aspect-video w-full max-w-[480px] items-center justify-center rounded-lg border border-dashed border-slate-700 bg-slate-950 text-sm text-slate-500">
        No song playing yet
      </div>
    );
  }

  if (source.source === 'youtube') {
    return (
      <YouTubePlayer playback={playback} clockOffsetMs={clockOffsetMs} onBroken={onBroken} />
    );
  }

  if (!source.streamUrl) {
    return (
      <div className="flex aspect-video w-full max-w-[480px] items-center justify-center rounded-lg border border-dashed border-rose-900 bg-slate-950 px-4 text-center text-sm text-rose-300">
        This {source.source} track is missing its stream link. Skip it or add another song.
      </div>
    );
  }

  return <AudioPlayer playback={playback} clockOffsetMs={clockOffsetMs} onBroken={onBroken} />;
}

function YouTubePlayer({ playback, clockOffsetMs, onBroken }: Props) {
  const mountRef = useRef<HTMLDivElement>(null);
  const playerRef = useRef<YTPlayer | null>(null);
  const playbackRef = useRef(playback);
  const offsetRef = useRef(clockOffsetMs);
  const onBrokenRef = useRef(onBroken);
  const [blocked, setBlocked] = useState(false);
  const [ready, setReady] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  playbackRef.current = playback;
  offsetRef.current = clockOffsetMs;
  onBrokenRef.current = onBroken;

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
              if (event.data === YT.PlayerState.PLAYING) setBlocked(false);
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
        }, 5_000);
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

  if (!videoId) return null;

  return (
    <div className="space-y-2">
      <div className="aspect-video w-full max-w-[480px] overflow-hidden rounded-lg border border-slate-800 bg-black">
        <div ref={mountRef} className="h-full w-full" />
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

function AudioPlayer({ playback, clockOffsetMs, onBroken }: Props) {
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
    }, 5_000);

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

  return (
    <div className="space-y-2">
      <div className="flex aspect-video w-full max-w-[480px] flex-col items-center justify-center gap-2 rounded-lg border border-slate-800 bg-gradient-to-br from-slate-900 via-indigo-950 to-slate-900 px-6 text-center">
        <span className="text-4xl text-indigo-300" aria-hidden="true">
          ♪
        </span>
        <p className="max-w-full truncate text-base font-semibold">{playback.song?.title}</p>
        <p className="max-w-full truncate text-xs text-slate-400">
          {playback.song?.artist} · Audius audio
        </p>
      </div>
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
