import { useEffect, useState } from 'react';
import type { PublicRoom } from '@viberooms/shared';
import { roomKindMeta } from '../../lib/roomKind';
import { roomTagLabels } from '../../lib/roomTags';
import { hueFor, initialsFor } from '../../lib/visual';
import EqBars from '../ui/EqBars';
import Icon from '../ui/Icon';

type Props = {
  room: PublicRoom | null;
  otherRooms: PublicRoom[];
  loading: boolean;
  unavailable?: boolean;
  onOpen: (room: PublicRoom) => void;
};

const PREVIEW_FEATURES = [
  { icon: 'disc' as const, label: 'Now playing' },
  { icon: 'music' as const, label: 'Queue' },
  { icon: 'send' as const, label: 'Chat' },
];

export default function HeroRoomPreview({
  room,
  otherRooms,
  loading,
  unavailable = false,
  onOpen,
}: Props) {
  const [imageFailed, setImageFailed] = useState(false);

  useEffect(() => {
    setImageFailed(false);
  }, [room?.id, room?.nowPlaying?.thumbnailUrl]);

  if (!room) {
    return (
      <div
        className="vr-hero-preview relative overflow-hidden rounded-[1.75rem] border border-dashed border-line-strong/70 bg-surface/85 p-4 shadow-[var(--shadow)] backdrop-blur-xl sm:p-5"
        aria-busy={loading}
      >
        <div className="flex items-center justify-between gap-3">
          <span className="chip">
            <Icon name="sparkles" size={12} className="text-accent" />
            Room preview
          </span>
          <span className="inline-flex items-center gap-1.5 text-[0.7rem] text-faint">
            {loading && <span className="live-dot !h-1.5 !w-1.5" aria-hidden="true" />}
            {loading
              ? 'Checking live rooms…'
              : unavailable
                ? 'Lobby is taking a breather'
                : 'Nothing live yet'}
          </span>
        </div>

        <div className="mt-5 flex items-center gap-4">
          <div
            aria-hidden="true"
            className="relative grid h-24 w-24 shrink-0 place-items-center overflow-hidden rounded-2xl border border-dashed border-line-strong bg-[radial-gradient(circle_at_30%_25%,var(--accent-soft),transparent_58%),linear-gradient(145deg,var(--surface-2),var(--bg))] text-accent sm:h-28 sm:w-28"
          >
            <Icon name="disc" size={34} />
            <span className="absolute bottom-2 right-2 grid h-8 w-8 place-items-center rounded-full bg-[var(--btn-bg)] text-[var(--btn-ink)] opacity-80 shadow-lg">
              <Icon name="play" size={14} className="translate-x-[1px]" />
            </span>
          </div>
          <div className="min-w-0">
            <p className="font-display text-[1.3rem] font-semibold leading-tight tracking-tight">
              Your room could be here.
            </p>
            <p className="mt-1.5 text-[0.8rem] leading-relaxed text-muted">
              {unavailable
                ? 'We couldn’t reach the lobby just now. You can still open a room, or try the lobby in a moment.'
                : 'Open a room, drop a link, and it shows up in the lobby for anyone to wander into.'}
            </p>
          </div>
        </div>

        <div className="mt-5 grid grid-cols-3 gap-1.5">
          {PREVIEW_FEATURES.map((feature) => (
            <span
              key={feature.label}
              className="flex items-center justify-center gap-1.5 rounded-xl border border-line/80 bg-bg/50 px-2 py-2 text-[0.68rem] font-semibold text-muted"
            >
              <Icon name={feature.icon} size={13} className="shrink-0 text-accent" />
              {feature.label}
            </span>
          ))}
        </div>

        <p className="mt-4 border-t border-line/70 pt-3 text-[0.7rem] leading-relaxed text-faint">
          This is a preview. Real rooms appear here as soon as someone opens one.
        </p>
      </div>
    );
  }

  const kind = roomKindMeta(room.kind);
  const live = room.listenerCount > 0;
  const now = room.nowPlaying ?? null;
  const thumb = now?.thumbnailUrl && !imageFailed ? now.thumbnailUrl : null;
  const hue = hueFor(room.genre || room.name);
  const tags = roomTagLabels(room).slice(0, 3);

  return (
    <div className="vr-hero-preview relative overflow-hidden rounded-[1.75rem] border border-line bg-surface/90 p-4 shadow-[var(--shadow)] backdrop-blur-xl sm:p-5">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-28 bg-[radial-gradient(70%_100%_at_25%_0%,var(--accent-soft),transparent_72%)]"
      />

      <div className="relative flex items-center justify-between gap-3">
        <span className="inline-flex items-center gap-1.5 rounded-full border border-line bg-bg/70 px-2.5 py-1 text-[0.68rem] font-semibold text-muted">
          <Icon name={kind.icon} size={12} className="text-accent" />
          {kind.badge}
        </span>
        <span className={`badge ${live ? 'badge-live' : 'badge-neutral'}`}>
          {live && <span className="live-dot !h-1.5 !w-1.5" aria-hidden="true" />}
          {room.listenerCount} here
        </span>
      </div>

      <button
        type="button"
        onClick={() => onOpen(room)}
        aria-label={`Open live room ${room.name}`}
        className="group relative mt-4 flex w-full items-center gap-4 text-left"
      >
        <span
          className="relative grid h-24 w-24 shrink-0 place-items-center overflow-hidden rounded-2xl border border-line-strong/70 text-white shadow-lg sm:h-28 sm:w-28"
          style={{
            background: `radial-gradient(circle at 30% 25%, hsl(${hue} 62% 58%), hsl(${hue} 48% 30%) 62%, #121410)`,
          }}
        >
          {thumb ? (
            <img
              src={thumb}
              alt=""
              loading="lazy"
              referrerPolicy="no-referrer"
              className="absolute inset-0 h-full w-full object-cover"
              onError={() => setImageFailed(true)}
            />
          ) : (
            <>
              <span
                aria-hidden="true"
                className="absolute inset-0 bg-[radial-gradient(circle_at_30%_20%,rgba(255,255,255,0.28),transparent_55%)]"
              />
              <span className="relative font-display text-3xl font-semibold tracking-tight">
                {initialsFor(room.name, 2)}
              </span>
            </>
          )}
          <span className="absolute bottom-2 right-2 grid h-8 w-8 place-items-center rounded-full bg-[var(--btn-bg)] text-[var(--btn-ink)] shadow-lg transition-transform duration-200 group-hover:scale-105">
            <Icon name="play" size={14} className="translate-x-[1px]" />
          </span>
        </span>

        <span className="min-w-0 flex-1">
          <span className="flex items-start justify-between gap-2">
            <span className="truncate font-display text-[1.3rem] font-semibold leading-tight tracking-tight">
              {room.name}
            </span>
            <span className="mt-1 shrink-0 text-faint transition-transform duration-200 group-hover:translate-x-0.5">
              <Icon name="arrowRight" size={16} />
            </span>
          </span>
          <span className="mt-1 block truncate text-[0.76rem] text-muted">
            {tags.join(' · ') || kind.badge}
          </span>
          <span className="mt-3 flex items-center gap-2 rounded-xl border border-line bg-bg/60 px-3 py-2 text-[0.76rem] text-muted">
            {now ? (
              <>
                <EqBars playing className="shrink-0 text-live" />
                <span className="min-w-0 truncate">
                  <span className="font-semibold text-ink">{now.title}</span>
                  <span className="text-faint"> — {now.artist}</span>
                </span>
              </>
            ) : (
              <>
                <Icon name="clock" size={13} className="shrink-0 text-faint" />
                <span className="truncate">Waiting for the first pick</span>
              </>
            )}
          </span>
        </span>
      </button>

      <div className="relative mt-4 grid grid-cols-3 gap-1.5">
        {PREVIEW_FEATURES.map((feature) => (
          <span
            key={feature.label}
            className="flex items-center justify-center gap-1.5 rounded-xl border border-line/80 bg-bg/50 px-2 py-2 text-[0.68rem] font-semibold text-muted"
          >
            <Icon name={feature.icon} size={13} className="shrink-0 text-accent" />
            {feature.label}
          </span>
        ))}
      </div>

      {otherRooms.length > 0 && (
        <div className="relative mt-4 border-t border-line/70 pt-3">
          <p className="text-[0.64rem] font-semibold uppercase tracking-[0.14em] text-faint">
            Also live
          </p>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {otherRooms.slice(0, 3).map((other) => (
              <button
                key={other.id}
                type="button"
                onClick={() => onOpen(other)}
                aria-label={`Open ${other.name}`}
                className="inline-flex max-w-full items-center gap-1.5 rounded-full border border-line bg-bg/60 px-2.5 py-1 text-[0.72rem] font-medium text-muted transition-colors hover:border-line-strong hover:text-ink"
              >
                <span
                  className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                    other.listenerCount > 0 ? 'bg-live' : 'bg-line-strong'
                  }`}
                  aria-hidden="true"
                />
                <span className="max-w-[8.5rem] truncate">{other.name}</span>
                <span className="text-faint">{other.listenerCount}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      <p className="relative mt-3 text-[0.68rem] text-faint">
        Pulled live from the lobby · updated every 15 seconds
      </p>
    </div>
  );
}
