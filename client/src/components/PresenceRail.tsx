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
};

/**
 * Camera feeds stay small presence bubbles docked to the Stage; voice-only
 * members appear as compact mic avatars. Never a grid.
 */
export default function PresenceRail({ members, currentUserId, activeFlags, streams }: Props) {
  const active = members.filter((member) => {
    const flags = activeFlags[member.userId];
    return Boolean(flags?.camera || flags?.voice);
  });

  if (active.length === 0) return null;

  return (
    <div className="presence-rail" aria-label="People on camera and mic">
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
              className="presence-bubble"
              title={`${name} is on camera${flags.voice ? ' and mic' : ''}`}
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
            className="presence-chip"
            title={`${name} is on mic`}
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
            <span className="sr-only">{name} is on mic</span>
          </div>
        );
      })}
    </div>
  );
}
