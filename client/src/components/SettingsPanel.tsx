import type { RoomSettings } from '@viberooms/shared';

type Props = {
  settings: RoomSettings;
  onUpdate: (patch: Partial<RoomSettings>) => void;
};

export default function SettingsPanel({ settings, onUpdate }: Props) {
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
    </section>
  );
}
