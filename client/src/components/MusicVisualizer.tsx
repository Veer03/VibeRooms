import type { MusicSourceId } from '@viberooms/shared';
import { audioSourceLabel } from '../lib/sources';

type Props = {
  title?: string | null;
  artist?: string | null;
  artworkUrl?: string | null;
  source: MusicSourceId;
  playing: boolean;
};

const BAR_HEIGHTS = [0.5, 0.8, 0.35, 0.95, 0.6, 0.42, 0.85, 0.55, 0.72, 0.4, 0.9, 0.65];

/** Animated aurora background used by audio stages and the YouTube music view. */
export function MusicBackdrop() {
  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
      <div className="vr-aurora absolute -left-1/4 -top-1/3 h-[70%] w-[60%] rounded-full bg-fuchsia-600/30 blur-3xl" />
      <div className="vr-aurora-2 absolute -right-1/4 top-0 h-[80%] w-[65%] rounded-full bg-indigo-500/30 blur-3xl" />
      <div
        className="vr-aurora absolute -bottom-1/2 left-1/4 h-[80%] w-[55%] rounded-full bg-cyan-500/20 blur-3xl"
        style={{ animationDelay: '-6s' }}
      />
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_50%_40%,transparent_0%,rgba(2,6,23,0.55)_75%)]" />
    </div>
  );
}

export function EqualizerBars({ playing, className = '' }: { playing: boolean; className?: string }) {
  return (
    <div className={`flex h-10 items-end gap-1 sm:gap-1.5 ${className}`} aria-hidden="true">
      {BAR_HEIGHTS.map((height, index) => (
        <span
          key={index}
          className="vr-eq-bar w-1.5 rounded-full bg-gradient-to-t from-indigo-500 via-fuchsia-400 to-cyan-300 sm:w-2"
          style={{
            height: `${Math.round(height * 100)}%`,
            animationDelay: `${(index % 6) * 0.12}s`,
            animationDuration: `${0.8 + (index % 4) * 0.17}s`,
            animationPlayState: playing ? 'running' : 'paused',
            opacity: playing ? 1 : 0.45,
          }}
        />
      ))}
    </div>
  );
}

export default function MusicVisualizer({
  title,
  artist,
  artworkUrl,
  source,
  playing,
}: Props) {
  return (
    <div className="relative flex aspect-video w-full items-center justify-center overflow-hidden rounded-xl border border-slate-800 bg-slate-950 p-5 sm:p-7">
      <MusicBackdrop />
      <div className="relative z-10 flex w-full max-w-2xl flex-col items-center gap-4 text-center sm:gap-5">
        <div className="vr-art relative h-24 w-24 shrink-0 overflow-hidden rounded-2xl border border-white/10 bg-gradient-to-br from-indigo-500/40 via-fuchsia-500/30 to-cyan-400/30 shadow-2xl sm:h-32 sm:w-32">
          {artworkUrl ? (
            <img src={artworkUrl} alt="" className="h-full w-full object-cover" />
          ) : (
            <span className="flex h-full w-full items-center justify-center text-4xl text-indigo-200">
              ♪
            </span>
          )}
        </div>
        <div className="min-w-0 max-w-full">
          <p className="truncate text-lg font-bold sm:text-2xl">{title || 'Untitled'}</p>
          <p className="mt-1 truncate text-sm text-slate-400">
            {artist || 'Unknown artist'} · {audioSourceLabel(source)}
          </p>
        </div>
        <EqualizerBars playing={playing} />
      </div>
    </div>
  );
}
