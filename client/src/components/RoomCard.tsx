import { useState, type CSSProperties } from 'react';
import type { PublicRoom } from '@viberooms/shared';
import { roomKindMeta } from '../lib/roomKind';
import { hueFor, initialsFor } from '../lib/visual';
import EqBars from './ui/EqBars';
import Icon from './ui/Icon';

type Props = {
  room: PublicRoom;
  onOpen: (room: PublicRoom) => void;
};

/**
 * A room shown as either a record sleeve (listening rooms: artwork on the
 * sleeve, a spinning vinyl disc) or a living-room screen (watch / both rooms:
 * a 16:9 TV frame with the current video on it). The kind badge makes the
 * room's purpose readable at a glance.
 */
export default function RoomCard({ room, onOpen }: Props) {
  const [imageFailed, setImageFailed] = useState(false);
  const kind = roomKindMeta(room.kind);
  const isScreen = kind.playerMode === 'video';
  const live = room.listenerCount > 0;
  const now = room.nowPlaying ?? null;
  const thumb = now?.thumbnailUrl && !imageFailed ? now.thumbnailUrl : null;
  const hue = hueFor(room.genre || room.name);
  const artVars = {
    '--art-hue': hue,
    '--disc-label': `hsl(${hue} 58% 48%)`,
  } as CSSProperties;

  const overlays = (
    <>
      {live && (
        <span className="absolute left-2 top-2 z-10 inline-flex items-center gap-1.5 rounded-full bg-[#121410]/80 px-2 py-1 text-[0.62rem] font-bold uppercase tracking-[0.1em] text-[#f4f0e3] backdrop-blur-sm">
          <EqBars playing className="h-2.5 text-[#63d488]" />
          Live
        </span>
      )}
      {now && (
        <span className="absolute bottom-2 right-2 z-10 inline-flex items-center gap-1 rounded-full bg-[#121410]/75 px-2 py-0.5 text-[0.62rem] font-semibold text-[#f4f0e3] backdrop-blur-sm">
          <Icon name={now.source === 'youtube' ? 'video' : 'music'} size={11} />
          {now.source === 'youtube' ? 'Video' : 'Music'}
        </span>
      )}
    </>
  );

  return (
    <button
      type="button"
      onClick={() => onOpen(room)}
      className="sleeve-card group"
      data-live={live}
      data-kind={room.kind}
      aria-label={`Join ${room.name}`}
      title={`${kind.badge} · up to ${room.maxMembers} people`}
    >
      {isScreen ? (
        <div className="room-art room-art--screen" style={artVars}>
          <div className="room-art__screen">
            {thumb ? (
              <img
                src={thumb}
                alt=""
                loading="lazy"
                referrerPolicy="no-referrer"
                onError={() => setImageFailed(true)}
              />
            ) : (
              <div className="room-art__fallback" aria-hidden="true">
                <span className="text-[0.65rem] font-bold uppercase tracking-[0.16em] opacity-80">
                  {room.genre || 'Open format'}
                </span>
                <span className="room-art__play">
                  <Icon name="play" size={15} className="translate-x-[1px]" />
                </span>
                <span className="text-[0.65rem] font-semibold uppercase tracking-[0.14em] opacity-75">
                  {initialsFor(room.name, 2)} · Watch together
                </span>
              </div>
            )}
            {overlays}
          </div>
        </div>
      ) : (
        <div className="room-art" style={artVars}>
          <div className="room-art__disc-wrap" aria-hidden="true">
            <div className="room-art__disc" />
          </div>
          <div className="room-art__sleeve">
            {thumb ? (
              <img
                src={thumb}
                alt=""
                loading="lazy"
                referrerPolicy="no-referrer"
                onError={() => setImageFailed(true)}
              />
            ) : (
              <div className="room-art__fallback" aria-hidden="true">
                <span className="text-[0.65rem] font-bold uppercase tracking-[0.16em] opacity-80">
                  {room.genre || 'Open format'}
                </span>
                <span className="relative z-10 font-display text-5xl font-semibold leading-none opacity-90">
                  {initialsFor(room.name, 1)}
                </span>
              </div>
            )}
            {overlays}
          </div>
        </div>
      )}

      <div className="min-w-0 flex-1 px-1">
        <div className="flex items-start justify-between gap-2">
          <p className="truncate font-display text-[1.13rem] font-semibold leading-snug tracking-tight">
            {room.name}
          </p>
          <span className="mt-0.5 shrink-0 text-faint transition-transform duration-200 group-hover:translate-x-0.5">
            <Icon name="arrowRight" size={15} />
          </span>
        </div>
        <p className="mt-0.5 truncate text-[0.78rem] text-muted">
          {[room.genre, room.language].filter(Boolean).join(' · ') || 'Open format'}
        </p>

        <p className="mt-2.5 flex items-center gap-1.5 truncate text-[0.8rem] text-muted">
          {now ? (
            <>
              <Icon
                name={now.source === 'youtube' ? 'video' : 'music'}
                size={13}
                className="shrink-0 text-accent"
              />
              <span className="truncate">
                <span className="font-medium text-ink">{now.title}</span>
                <span className="text-faint"> — {now.artist}</span>
              </span>
            </>
          ) : (
            <>
              <Icon name="clock" size={13} className="shrink-0 text-faint" />
              <span className="text-faint">Waiting for the first pick</span>
            </>
          )}
        </p>

        <div className="mt-3 flex items-center justify-between gap-2">
          <span className={`badge ${live ? 'badge-live' : 'badge-neutral'}`}>
            {live ? <span className="live-dot !h-1.5 !w-1.5" aria-hidden="true" /> : null}
            {room.listenerCount} here
          </span>
          <span className="inline-flex min-w-0 items-center gap-1 text-[0.68rem] font-semibold text-muted">
            <Icon name={kind.icon} size={12} className="shrink-0 text-accent" />
            <span className="truncate">{kind.badge}</span>
          </span>
        </div>
      </div>
    </button>
  );
}
