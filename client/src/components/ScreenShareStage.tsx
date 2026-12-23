import MediaVideo from './MediaVideo';

type Props = {
  presenterName: string;
  stream: MediaStream | null;
  isLocal: boolean;
  hasAudio: boolean;
};

/** The shared screen takes over the Stage while the room's player keeps running underneath. */
export default function ScreenShareStage({ presenterName, stream, isLocal, hasAudio }: Props) {
  return (
    <div
      className="screen-share-stage"
      role="region"
      aria-label={`${presenterName} is sharing their screen`}
    >
      {stream ? (
        <MediaVideo stream={stream} className="screen-share-stage__video" />
      ) : (
        <div className="screen-share-stage__waiting">
          <span className="eq h-4 text-accent" aria-hidden="true">
            <span />
            <span />
            <span />
            <span />
          </span>
          Connecting screen share…
        </div>
      )}
      <span className="screen-share-stage__badge">
        <span className="live-dot !h-1.5 !w-1.5" aria-hidden="true" />
        {isLocal ? 'You are sharing' : `${presenterName} is sharing`}
        {hasAudio ? ' · with audio' : ''}
      </span>
    </div>
  );
}
