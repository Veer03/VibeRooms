import type { RoomMember } from '@viberooms/shared';
import type { LocalMediaFlags } from '../lib/useRoomMedia';
import { avatarColor, initialsFor } from '../lib/visual';
import MediaVideo from './MediaVideo';
import Icon from './ui/Icon';

type MediaStreams = {
  voice: MediaStream | null;
  camera: MediaStream | null;
  screen: MediaStream | null;
};

type Props = {
  members: RoomMember[];
  currentUserId: string;
  activeFlags: Record<string, LocalMediaFlags>;
  streams: Record<string, MediaStreams>;
  /** Collapses the dock to a slim "show" bar without removing it. */
  hidden?: boolean;
  onToggleHidden?: () => void;
  /** "rail" docks in the desktop side panel; "strip" scrolls inside the mobile panel card. */
  variant?: 'rail' | 'strip';
};

/**
 * Camera feeds and voice avatars live in a dock beside the room panels, never
 * over the Stage, so the player keeps its full size and stays unobstructed.
 * Camera tiles stay small presence bubbles, not a call grid.
 */
export default function PresenceRail({
  members,
  currentUserId,
  activeFlags,
  streams,
  hidden = false,
  onToggleHidden,
  variant = 'rail',
}: Props) {
  const active = members.filter((member) => {
    const flags = activeFlags[member.userId];
    return Boolean(flags?.camera || flags?.voice);
  });

  if (active.length === 0) return null;

  const cameraCount = active.filter((member) => activeFlags[member.userId]?.camera).length;
  const summary =
    cameraCount > 0
      ? `${cameraCount} on camera${active.length > cameraCount ? ` · ${active.length - cameraCount} on mic` : ''}`
      : `${active.length} on mic`;
  const variantClass = variant === 'strip' ? 'presence-dock--strip' : '';

  if (hidden) {
    return (
      <div className={`presence-dock presence-dock--hidden ${variantClass}`}>
        <button
          type="button"
          onClick={onToggleHidden}
          aria-label="Show cameras and mics"
          aria-expanded={false}
          className="presence-dock__show"
        >
          <Icon name="camera" size={13} />
          <span className="presence-dock__show-label">Cameras &amp; mics hidden</span>
          <span className="presence-dock__show-count">({active.length})</span>
          <span className="presence-dock__show-action">Show</span>
        </button>
      </div>
    );
  }

  return (
    <div
      className={`presence-dock ${variantClass}`}
      role="region"
      aria-label="People on camera and mic"
    >
      <div className="presence-dock__head">
        <span className="presence-dock__title">
          <Icon name="camera" size={13} />
          {summary}
        </span>
        {onToggleHidden && (
          <button
            type="button"
            onClick={onToggleHidden}
            aria-label="Hide cameras and mics"
            aria-expanded={true}
            className="presence-dock__hide"
          >
            Hide
          </button>
        )}
      </div>
      <div className={`presence-rail ${variant === 'strip' ? 'presence-rail--strip' : ''}`}>
        {active.map((member) => {
          const flags = activeFlags[member.userId];
          if (!flags) return null;
          const isSelf = member.userId === currentUserId;
          const name = isSelf ? 'You' : member.nickname;
          const avatar = avatarColor(member.nickname);

          if (flags.camera) {
            const stream = streams[member.userId]?.camera ?? null;
            return (
              <div
                key={member.userId}
                data-presence-id={member.userId}
                className="presence-bubble"
                title={
                  isSelf
                    ? `You are on camera${flags.voice ? ' and mic' : ''}`
                    : `${name} is on camera${flags.voice ? ' and mic' : ''}`
                }
              >
                {stream ? (
                  <MediaVideo
                    stream={stream}
                    mirror={isSelf}
                    className="presence-bubble__video"
                  />
                ) : (
                  <span
                    className="presence-bubble__fallback"
                    style={{ background: avatar.background, color: avatar.color }}
                    aria-hidden="true"
                  >
                    {initialsFor(member.nickname)}
                  </span>
                )}
                <span className="presence-bubble__name">{name}</span>
                {flags.voice && (
                  <span className="presence-bubble__mic" aria-hidden="true">
                    <Icon name="mic" size={10} />
                  </span>
                )}
              </div>
            );
          }

          return (
            <div
              key={member.userId}
              data-presence-id={member.userId}
              className="presence-chip"
              title={isSelf ? 'You are on mic' : `${name} is on mic`}
            >
              <span
                className="presence-chip__avatar"
                style={{ background: avatar.background, color: avatar.color }}
                aria-hidden="true"
              >
                {initialsFor(member.nickname)}
              </span>
              <span className="presence-chip__mic" aria-hidden="true">
                <Icon name="mic" size={10} />
              </span>
              <span className="sr-only">{isSelf ? 'You are on mic' : `${name} is on mic`}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
