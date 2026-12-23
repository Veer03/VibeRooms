import type { MediaPermissions } from '@viberooms/shared';
import type { LocalMediaFlags, MediaKind } from '../lib/useRoomMedia';
import Icon from './ui/Icon';
import TactileButton from './ui/TactileButton';

type Props = {
  local: LocalMediaFlags;
  permissions: MediaPermissions;
  busy: MediaKind | null;
  audioBlocked: boolean;
  isPrivate: boolean;
  isHost: boolean;
  anyVoiceActive: boolean;
  onToggleVoice: () => void;
  onToggleCamera: () => void;
  onToggleScreen: () => void;
  onResumeAudio: () => void;
  onMuteAll: () => void;
  /** "inline" drops the labels and card chrome so it can sit in the stage header. */
  variant?: 'bar' | 'inline';
};

export default function MediaBar({
  local,
  permissions,
  busy,
  audioBlocked,
  isPrivate,
  isHost,
  anyVoiceActive,
  onToggleVoice,
  onToggleCamera,
  onToggleScreen,
  onResumeAudio,
  onMuteAll,
  variant = 'bar',
}: Props) {
  const inline = variant === 'inline';
  const voiceTitle = local.voice
    ? 'Turn your microphone off'
    : permissions.voice
      ? 'Turn your microphone on'
      : isHost
        ? 'Voice is off — enable it in Host tools'
        : 'Voice is off in this room';
  const cameraTitle = local.camera
    ? 'Turn your camera off'
    : permissions.camera
      ? 'Turn your camera on'
      : isHost
        ? 'Cameras are off — enable them in Host tools'
        : 'Cameras are off in this room';
  const screenTitle = local.screen
    ? 'Stop sharing your screen'
    : permissions.screen
      ? 'Share your screen'
      : isHost
        ? 'Screen share is off — enable it in Host tools'
        : 'Screen share is off in this room';

  return (
    <div
      className={inline ? 'media-inline' : 'media-bar card-soft'}
      role="group"
      aria-label="Voice and media controls"
    >
      <div className="media-bar__buttons">
        <TactileButton
          type="button"
          onClick={onToggleVoice}
          aria-pressed={local.voice}
          aria-label={voiceTitle}
          title={voiceTitle}
          disabled={busy !== null || (!permissions.voice && !local.voice)}
          className={`media-toggle ${inline ? 'media-toggle--compact' : ''} ${
            local.voice ? 'is-on' : ''
          }`}
        >
          <Icon name={local.voice ? 'mic' : 'micOff'} size={16} />
          <span className="media-toggle__label">
            {busy === 'voice' ? 'Starting…' : local.voice ? 'Mic on' : 'Mic'}
          </span>
        </TactileButton>

        {isPrivate && (
          <>
            <TactileButton
              type="button"
              onClick={onToggleCamera}
              aria-pressed={local.camera}
              aria-label={cameraTitle}
              title={cameraTitle}
              disabled={busy !== null || (!permissions.camera && !local.camera)}
              className={`media-toggle ${inline ? 'media-toggle--compact' : ''} ${
                local.camera ? 'is-on' : ''
              }`}
            >
              <Icon name={local.camera ? 'camera' : 'cameraOff'} size={16} />
              <span className="media-toggle__label">
                {busy === 'camera' ? 'Starting…' : local.camera ? 'Camera on' : 'Camera'}
              </span>
            </TactileButton>

            <TactileButton
              type="button"
              onClick={onToggleScreen}
              aria-pressed={local.screen}
              aria-label={screenTitle}
              title={screenTitle}
              disabled={busy !== null || (!permissions.screen && !local.screen)}
              className={`media-toggle media-toggle--accent ${
                inline ? 'media-toggle--compact' : ''
              } ${local.screen ? 'is-on' : ''}`}
            >
              <Icon name={local.screen ? 'screen' : 'screenOff'} size={16} />
              <span className="media-toggle__label">
                {busy === 'screen' ? 'Starting…' : local.screen ? 'Sharing' : 'Share screen'}
              </span>
            </TactileButton>
          </>
        )}
      </div>

      <div className="media-bar__meta">
        {audioBlocked && (
          <button
            type="button"
            onClick={onResumeAudio}
            className="media-bar__alert"
            aria-label="Enable room audio"
          >
            <Icon name="volumeX" size={14} />
            <span>Tap to hear audio</span>
          </button>
        )}

        {!inline && !audioBlocked && !permissions.voice && !local.voice && (
          <span className="media-bar__hint">
            <Icon name="lock" size={12} />
            <span>{isHost ? 'Voice is off — enable in Host tools' : 'Voice is off'}</span>
          </span>
        )}

        {isHost && anyVoiceActive && (
          <TactileButton
            type="button"
            onClick={onMuteAll}
            title="Stop every active microphone without changing who can speak"
            className="btn btn-ghost btn-xs media-bar__mute"
          >
            <Icon name="micOff" size={13} />
            Mute all
          </TactileButton>
        )}
      </div>
    </div>
  );
}
