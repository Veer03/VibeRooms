import type { CSSProperties } from 'react';
import type { MusicSourceId } from '@viberooms/shared';
import { audioSourceLabel } from '../lib/sources';
import { hueFor, initialsFor } from '../lib/visual';

type Props = {
  title?: string | null;
  artist?: string | null;
  artworkUrl?: string | null;
  source: MusicSourceId;
  playing: boolean;
};

const BAR_HEIGHTS = [0.5, 0.8, 0.35, 0.95, 0.6, 0.42, 0.85, 0.55, 0.72, 0.4, 0.9, 0.65];

/** A quiet film-grain layer used behind the shared listening stage. */
export function MusicBackdrop() {
  return (
    <div className="vr-grain pointer-events-none absolute inset-0" aria-hidden="true" />
  );
}

export function EqualizerBars({ playing, className = '' }: { playing: boolean; className?: string }) {
  return (
    <div className={`flex h-9 items-end gap-1 sm:gap-1.5 ${className}`} aria-hidden="true">
      {BAR_HEIGHTS.map((height, index) => (
        <span
          key={index}
          className="w-1.5 rounded-full bg-accent sm:w-2"
          style={
            {
              height: `${Math.round(height * 100)}%`,
              animation: `vr-eq ${0.8 + (index % 4) * 0.17}s ease-in-out ${(index % 6) * 0.12}s infinite`,
              animationPlayState: playing ? 'running' : 'paused',
              transform: playing ? undefined : 'scaleY(0.4)',
              transformOrigin: 'bottom',
              opacity: playing ? 1 : 0.5,
            } as CSSProperties
          }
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
  const hue = hueFor(`${artist ?? ''} ${title ?? ''}`);
  const artVars = {
    '--art-hue': hue,
    '--disc-label': `hsl(${hue} 58% 48%)`,
  } as CSSProperties;

  return (
    <div
      className="relative flex h-full w-full items-center justify-center overflow-hidden rounded-[1.1rem] p-4 sm:p-6"
      style={{
        background:
          'radial-gradient(90% 110% at 18% 10%, hsl(var(--art-hue, 24) 48% 30% / .85), transparent 62%), linear-gradient(140deg, #1a1d17, #0c0e0b 72%)',
      }}
    >
      <MusicBackdrop />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 opacity-70"
        style={{
          background:
            'radial-gradient(70% 90% at 88% 95%, var(--accent-soft), transparent 62%)',
        }}
      />

      <div className="relative z-10 flex w-full max-w-3xl flex-col items-center gap-4 text-center sm:flex-row sm:gap-7 sm:text-left">
        {/* Sleeve + spinning vinyl */}
        <div className="relative aspect-square w-[38%] max-w-[10rem] shrink-0 sm:w-[42%] sm:max-w-[13.5rem]" style={artVars}>
          <div
            aria-hidden="true"
            className="absolute right-0 top-1/2 aspect-square w-[82%] -translate-y-1/2 translate-x-[14%] rounded-full shadow-2xl"
            style={{
              backgroundImage:
                'conic-gradient(from 20deg, transparent 0deg 50deg, rgba(255,255,255,.12) 75deg, transparent 110deg), repeating-radial-gradient(circle, #141311 0 2px, #22201c 2px 4px)',
              animation: 'vr-spin 7s linear infinite',
              animationPlayState: playing ? 'running' : 'paused',
            }}
          >
            <span
              className="absolute inset-[30%] rounded-full"
              style={{ background: 'var(--disc-label)' }}
            />
            <span className="absolute inset-[46.5%] rounded-full bg-[#141311]" />
          </div>
          <div className="relative z-10 h-full w-full overflow-hidden rounded-2xl border border-white/10 shadow-2xl">
            {artworkUrl ? (
              <img src={artworkUrl} alt="" className="h-full w-full object-cover" referrerPolicy="no-referrer" />
            ) : (
              <div
                className="flex h-full w-full flex-col justify-between p-3 text-left text-[#f7f1e3]"
                style={{
                  background:
                    'linear-gradient(145deg, hsl(var(--art-hue) 44% 30%), hsl(calc(var(--art-hue) + 40) 40% 14%))',
                }}
              >
                <span className="text-[0.58rem] font-bold uppercase tracking-[0.16em] opacity-80">
                  VibeRooms
                </span>
                <span className="font-display text-4xl font-semibold leading-none opacity-90">
                  {initialsFor(title || artist || 'V', 1)}
                </span>
              </div>
            )}
          </div>
        </div>

        <div className="min-w-0 flex-1">
          <p className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-2.5 py-1 text-[0.62rem] font-bold uppercase tracking-[0.14em] text-[#f4f0e3]/80 backdrop-blur">
            <span
              className="h-1.5 w-1.5 rounded-full"
              style={{ background: playing ? 'var(--live)' : '#f4f0e3', opacity: playing ? 1 : 0.5 }}
              aria-hidden="true"
            />
            {playing ? 'Playing' : 'Paused'}
          </p>
          <p className="mt-2.5 line-clamp-2 font-display text-[clamp(1.3rem,2.6vw,2rem)] font-semibold leading-[1.08] tracking-tight text-[#f4f0e3]">
            {title || 'Untitled'}
          </p>
          <p className="mt-1.5 truncate text-sm text-[#f4f0e3]/65">
            {artist || 'Unknown artist'} · {audioSourceLabel(source)}
          </p>
          <div className="mt-4 flex justify-center sm:justify-start">
            <EqualizerBars playing={playing} />
          </div>
        </div>
      </div>
    </div>
  );
}
