import { useState, type CSSProperties } from 'react';
import type { PublicRoom } from '@viberooms/shared';
import { hueFor, initialsFor } from '../lib/visual';
import EqBars from './ui/EqBars';
import Icon from './ui/Icon';

type Props = {
  room: PublicRoom;
  onOpen: (room: PublicRoom) => void;
};

/**
 * A room shown as a record sleeve: the current video/song artwork on the sleeve,
 * a vinyl disc peeking out (spinning while the room is live), and a genre-tinted
 * fallback sleeve when nothing is playing yet.
 */
export default function RoomCard({ room, onOpen }: Props) {
  const [imageFailed, setImageFailed] = useState(false);
  const live = room.listenerCount > 0;
  const now = room.nowPlaying ?? null;
  const thumb = now?.thumbnailUrl && !imageFailed ? now.thumbnailUrl : null;
  const hue = hueFor(room.genre || room.name);
  const artVars = {
    '--art-hue': hue,
    '--disc-label': `hsl(${hue} 58% 48%)`,
  } as CSSProperties;

  return (
    <button
      type="button"
      onClick={() => onOpen(room)}
      className="sleeve-card group"
      data-live={live}
      aria-label={`Join ${room.name}`}
    >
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
        </div>
      </div>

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
              <Icon name="music" size={13} className="text-accent" />
              <span className="truncate">
                <span className="font-medium text-ink">{now.title}</span>
                <span className="text-faint"> — {now.artist}</span>
              </span>
            </>
          ) : (
            <>
              <Icon name="clock" size={13} className="text-faint" />
              <span className="text-faint">Waiting for the first song</span>
            </>
          )}
        </p>

        <div className="mt-3 flex items-center justify-between gap-2">
          <span className={`badge ${live ? 'badge-live' : 'badge-neutral'}`}>
            {live ? (
              <span className="live-dot !h-1.5 !w-1.5" aria-hidden="true" />
            ) : null}
            {room.listenerCount} {room.listenerCount === 1 ? 'listener' : 'listeners'}
          </span>
          <span className="text-[0.72rem] text-faint">
            max {room.maxMembers}
          </span>
        </div>
      </div>
    </button>
  );
}
