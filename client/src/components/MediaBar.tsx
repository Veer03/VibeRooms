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
  const showVoice = permissions.voice || local.voice;
  const showCamera = isPrivate && (permissions.camera || local.camera);
  const showScreen = isPrivate && (permissions.screen || local.screen);
  const showMuteAll = isHost && anyVoiceActive;
  const showButtons = showVoice || showCamera || showScreen;
  // Idle controls that cannot do anything are hidden rather than disabled, so a
  // quiet public room does not show a dead mic button. The tap-to-hear prompt,
  // active host mute-all, and toggles that actually work still render.
  if (!showButtons && !audioBlocked && !showMuteAll) return null;

  const voiceTitle = local.voice ? 'Turn your microphone off' : 'Turn your microphone on';
  const cameraTitle = local.camera ? 'Turn your camera off' : 'Turn your camera on';
  const screenTitle = local.screen ? 'Stop sharing your screen' : 'Share your screen';

  return (
    <div
      className={inline ? 'media-inline' : 'media-bar card-soft'}
      role="group"
      aria-label="Voice and media controls"
    >
      <div className="media-bar__buttons">
        {showVoice && (
          <TactileButton
            type="button"
            onClick={onToggleVoice}
            aria-pressed={local.voice}
            aria-label={voiceTitle}
            title={voiceTitle}
            disabled={busy !== null}
            className={`media-toggle ${inline ? 'media-toggle--compact' : ''} ${
              local.voice ? 'is-on' : ''
            }`}
          >
            <Icon name={local.voice ? 'mic' : 'micOff'} size={16} />
            <span className="media-toggle__label">
              {busy === 'voice' ? 'Starting…' : local.voice ? 'Mic on' : 'Mic'}
            </span>
          </TactileButton>
        )}

        {showCamera && (
          <TactileButton
            type="button"
            onClick={onToggleCamera}
            aria-pressed={local.camera}
            aria-label={cameraTitle}
            title={cameraTitle}
            disabled={busy !== null}
            className={`media-toggle ${inline ? 'media-toggle--compact' : ''} ${
              local.camera ? 'is-on' : ''
            }`}
          >
            <Icon name={local.camera ? 'camera' : 'cameraOff'} size={16} />
            <span className="media-toggle__label">
              {busy === 'camera' ? 'Starting…' : local.camera ? 'Camera on' : 'Camera'}
            </span>
          </TactileButton>
        )}

        {showScreen && (
          <TactileButton
            type="button"
            onClick={onToggleScreen}
            aria-pressed={local.screen}
            aria-label={screenTitle}
            title={screenTitle}
            disabled={busy !== null}
            className={`media-toggle media-toggle--accent ${
              inline ? 'media-toggle--compact' : ''
            } ${local.screen ? 'is-on' : ''}`}
          >
            <Icon name={local.screen ? 'screen' : 'screenOff'} size={16} />
            <span className="media-toggle__label">
              {busy === 'screen' ? 'Starting…' : local.screen ? 'Sharing' : 'Share screen'}
            </span>
          </TactileButton>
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

        {!inline && !audioBlocked && !permissions.voice && !local.voice && showButtons && (
          <span className="media-bar__hint">
            <Icon name="lock" size={12} />
            <span>{isHost ? 'Voice is off — enable in Host tools' : 'Voice is off'}</span>
          </span>
        )}

        {showMuteAll && (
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
