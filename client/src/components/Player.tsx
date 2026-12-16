import { useEffect, useRef, useState } from 'react';
import type { PlaybackState } from '@viberooms/shared';
import { loadYouTubeApi, type YouTubePlayer } from '../lib/youtubeIframe';
import { shouldResync, targetSeconds } from '../lib/sync';

type Props = {
  playback: PlaybackState;
  clockOffsetMs: number;
  onBroken: (songId: string, code: number) => void;
};

const BROKEN_CODES = new Set([2, 5, 100, 101, 150, 153]);

export default function Player({ playback, clockOffsetMs, onBroken }: Props) {
  const mountRef = useRef<HTMLDivElement>(null);
  const playerRef = useRef<YouTubePlayer | null>(null);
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
  }, [videoId, playback.startedAtServerMs]);

  useEffect(() => {
    const player = playerRef.current;
    if (!player || !ready) return;
    if (playback.status === 'paused') player.pauseVideo();
    else if (playback.status === 'playing') player.playVideo();
  }, [playback.status, ready]);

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

  if (!videoId) {
    return (
      <div className="flex aspect-video w-full max-w-[480px] items-center justify-center rounded-lg border border-dashed border-slate-700 bg-slate-950 text-sm text-slate-500">
        No song playing yet
      </div>
    );
  }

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
