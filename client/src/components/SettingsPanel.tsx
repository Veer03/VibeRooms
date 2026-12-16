import type { RoomSettings } from '@viberooms/shared';

type Props = {
  settings: RoomSettings;
  onUpdate: (patch: Partial<RoomSettings>) => void;
};

export default function SettingsPanel({ settings, onUpdate }: Props) {
  return (
    <section className="rounded-xl border border-slate-800 bg-slate-900 p-4">
      <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-400">Room settings</h2>
      <div className="mt-3 space-y-3 text-sm">
        <label className="flex items-center justify-between gap-3">
          <span className="text-slate-300">Who can add songs</span>
          <select
            value={settings.whoCanAdd}
            onChange={(e) => onUpdate({ whoCanAdd: e.target.value as RoomSettings['whoCanAdd'] })}
            className="rounded-lg border border-slate-700 bg-slate-950 px-2 py-1.5 text-sm outline-none focus:border-indigo-500"
          >
            <option value="everyone">Everyone</option>
            <option value="members">Members</option>
            <option value="host">Host only</option>
          </select>
        </label>

        <label className="flex items-center justify-between gap-3">
          <span className="text-slate-300">Songs per person</span>
          <input
            type="number"
            min={1}
            max={10}
            value={settings.maxSongsPerUser}
            onChange={(e) => onUpdate({ maxSongsPerUser: Number(e.target.value) })}
            className="w-20 rounded-lg border border-slate-700 bg-slate-950 px-2 py-1.5 text-sm outline-none focus:border-indigo-500"
          />
        </label>

        <label className="flex items-center justify-between gap-3">
          <span className="text-slate-300">Skip threshold</span>
          <span className="flex items-center gap-2">
            <input
              type="range"
              min={30}
              max={90}
              step={10}
              value={Math.round(settings.skipThreshold * 100)}
              onChange={(e) => onUpdate({ skipThreshold: Number(e.target.value) / 100 })}
              className="w-28 accent-indigo-500"
            />
            <span className="w-10 text-right text-xs text-slate-400">
              {Math.round(settings.skipThreshold * 100)}%
            </span>
          </span>
        </label>

        <label className="flex items-center justify-between gap-3">
          <span className="text-slate-300">Slow mode (seconds)</span>
          <input
            type="number"
            min={0}
            max={120}
            value={settings.slowModeSeconds}
            onChange={(e) => onUpdate({ slowModeSeconds: Number(e.target.value) })}
            className="w-20 rounded-lg border border-slate-700 bg-slate-950 px-2 py-1.5 text-sm outline-none focus:border-indigo-500"
          />
        </label>

        <label className="flex items-center gap-2">
          <input
            type="checkbox"
            checked={settings.matureFilter}
            onChange={(e) => onUpdate({ matureFilter: e.target.checked })}
            className="h-4 w-4 accent-indigo-500"
          />
          <span className="text-slate-300">Mature filter</span>
        </label>
      </div>
    </section>
  );
}
