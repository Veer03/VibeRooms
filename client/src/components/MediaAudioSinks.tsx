import type { RoomMember } from '@viberooms/shared';
import type { LocalMediaFlags } from '../lib/useRoomMedia';
import MediaAudioSink from './MediaAudioSink';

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
  registerMedia: (id: string, element: HTMLMediaElement | null) => void;
};

/** One hidden audio sink per remote voice stream and per remote screen share with audio. */
export default function MediaAudioSinks({
  members,
  currentUserId,
  activeFlags,
  streams,
  registerMedia,
}: Props) {
  return (
    <>
      {members.map((member) => {
        if (member.userId === currentUserId) return null;
        const flags = activeFlags[member.userId];
        const media = streams[member.userId];
        if (!flags || !media) return null;
        return (
          <span key={member.userId}>
            {flags.voice && media.voice && (
              <MediaAudioSink
                id={`voice:${member.userId}`}
                stream={media.voice}
                registerMedia={registerMedia}
              />
            )}
            {flags.screen && media.screen && (
              <MediaAudioSink
                id={`screen:${member.userId}`}
                stream={media.screen}
                registerMedia={registerMedia}
              />
            )}
          </span>
        );
      })}
    </>
  );
}
