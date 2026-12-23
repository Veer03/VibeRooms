import type { RoomSettings } from '@viberooms/shared';
import Icon from './ui/Icon';
import TactileButton from './ui/TactileButton';

type Props = {
  settings: RoomSettings;
  onUpdate: (patch: Partial<RoomSettings>) => void;
  /** Cameras and screen share only work in private rooms. */
  isPrivate: boolean;
  onMuteAll?: () => void;
  hasActiveVoice?: boolean;
};

export default function SettingsPanel({
  settings,
  onUpdate,
  isPrivate,
  onMuteAll,
  hasActiveVoice = false,
}: Props) {
  return (
    <section className="rounded-2xl border border-line bg-bg/50 p-4">
      <h2 className="vr-panel-title">Room settings</h2>
      <div className="mt-3.5 space-y-3 text-sm">
        <label className="flex items-center justify-between gap-3">
          <span className="text-ink">Who can add songs</span>
          <select
            value={settings.whoCanAdd}
            onChange={(e) => onUpdate({ whoCanAdd: e.target.value as RoomSettings['whoCanAdd'] })}
            className="input w-auto py-1.5 text-sm"
          >
            <option value="everyone">Everyone</option>
            <option value="members">Members</option>
            <option value="host">Host only</option>
          </select>
        </label>

        <label className="flex items-center justify-between gap-3">
          <span className="text-ink">Songs per person</span>
          <input
            type="number"
            min={1}
            max={10}
            value={settings.maxSongsPerUser}
            onChange={(e) => onUpdate({ maxSongsPerUser: Number(e.target.value) })}
            className="input w-20 py-1.5 text-sm"
          />
        </label>

        <label className="flex items-center justify-between gap-3">
          <span className="text-ink">Skip threshold</span>
          <span className="flex items-center gap-2">
            <input
              type="range"
              min={30}
              max={90}
              step={10}
              value={Math.round(settings.skipThreshold * 100)}
              onChange={(e) => onUpdate({ skipThreshold: Number(e.target.value) / 100 })}
              className="w-28 accent-[var(--accent)]"
            />
            <span className="w-10 text-right font-mono text-xs text-muted">
              {Math.round(settings.skipThreshold * 100)}%
            </span>
          </span>
        </label>

        <label className="flex items-center justify-between gap-3">
          <span className="text-ink">Slow mode (seconds)</span>
          <input
            type="number"
            min={0}
            max={120}
            value={settings.slowModeSeconds}
            onChange={(e) => onUpdate({ slowModeSeconds: Number(e.target.value) })}
            className="input w-20 py-1.5 text-sm"
          />
        </label>

        <label className="flex items-center gap-2.5 rounded-xl border border-line bg-surface px-3 py-2.5">
          <input
            type="checkbox"
            checked={settings.matureFilter}
            onChange={(e) => onUpdate({ matureFilter: e.target.checked })}
            className="h-4 w-4 accent-[var(--accent)]"
          />
          <span className="text-ink">Mature filter</span>
          <span className="ml-auto text-[0.7rem] text-faint">blocks explicit results</span>
        </label>
      </div>

      <div className="mt-4 border-t border-line pt-4">
        <div className="flex items-center gap-2">
          <span className="grid h-7 w-7 place-items-center rounded-lg bg-accent-soft text-accent">
            <Icon name="mic" size={15} />
          </span>
          <div>
            <h3 className="text-sm font-semibold text-ink">Voice &amp; media</h3>
            <p className="text-[0.7rem] leading-snug text-faint">
              {isPrivate
                ? 'Voice works here when you allow it. Cameras and screen share stay inside this private room.'
                : 'Voice works here when you allow it. Cameras and screen share are only available in private rooms.'}
            </p>
          </div>
        </div>

        <div className="mt-3 space-y-3 text-sm">
          <label className="flex items-center justify-between gap-3">
            <span className="text-ink">Voice chat</span>
            <select
              value={settings.voiceAccess}
              onChange={(e) =>
                onUpdate({ voiceAccess: e.target.value as RoomSettings['voiceAccess'] })
              }
              className="input w-auto py-1.5 text-sm"
            >
              <option value="off">Off</option>
              <option value="host">Host only</option>
              <option value="everyone">Everyone</option>
            </select>
          </label>

          {isPrivate ? (
            <>
              <label className="flex items-center justify-between gap-3">
                <span className="text-ink">Cameras</span>
                <select
                  value={settings.cameraAccess}
                  onChange={(e) =>
                    onUpdate({ cameraAccess: e.target.value as RoomSettings['cameraAccess'] })
                  }
                  className="input w-auto py-1.5 text-sm"
                >
                  <option value="off">Off</option>
                  <option value="everyone">Everyone</option>
                </select>
              </label>

              <label className="flex items-center justify-between gap-3">
                <span className="text-ink">Screen share</span>
                <select
                  value={settings.screenShareAccess}
                  onChange={(e) =>
                    onUpdate({
                      screenShareAccess: e.target.value as RoomSettings['screenShareAccess'],
                    })
                  }
                  className="input w-auto py-1.5 text-sm"
                >
                  <option value="off">Off</option>
                  <option value="host">Host only</option>
                  <option value="everyone">Everyone</option>
                </select>
              </label>
            </>
          ) : (
            <p className="flex items-start gap-2 rounded-xl border border-line bg-surface px-3 py-2.5 text-xs leading-relaxed text-muted">
              <Icon name="lock" size={14} className="mt-0.5 shrink-0 text-faint" />
              <span>
                Cameras and screen share are locked off in public rooms. Open a private room to
                use them.
              </span>
            </p>
          )}

          {onMuteAll && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-surface px-3 py-2.5">
              <span className="min-w-0 flex-1">
                <span className="block text-ink">Mute everyone</span>
                <span className="block text-[0.7rem] leading-snug text-faint">
                  Stops active mics without changing who can speak.
                </span>
              </span>
              <TactileButton
                type="button"
                onClick={onMuteAll}
                disabled={!hasActiveVoice}
                className="btn btn-secondary btn-xs"
              >
                <Icon name="micOff" size={13} />
                Mute all mics
              </TactileButton>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
