import type { BannedUser } from '@viberooms/shared';

type Props = {
  bans: BannedUser[];
  onUnban: (userId: string) => void;
};

export default function BanList({ bans, onUnban }: Props) {
  return (
    <section className="rounded-xl border border-slate-800 bg-slate-900">
      <h2 className="border-b border-slate-800 px-4 py-3 text-sm font-semibold uppercase tracking-wider text-slate-400">
        Banned ({bans.length})
      </h2>
      {bans.length === 0 ? (
        <p className="px-4 py-4 text-sm text-slate-500">Nobody is banned.</p>
      ) : (
        <ul className="max-h-48 divide-y divide-slate-800/60 overflow-y-auto">
          {bans.map((ban) => (
            <li key={ban.userId} className="flex items-center gap-2 px-4 py-2 text-sm">
              <span className="min-w-0 flex-1 truncate text-slate-300">{ban.nickname}</span>
              <button
                onClick={() => onUnban(ban.userId)}
                className="rounded border border-slate-700 px-2 py-0.5 text-[11px] text-slate-300 hover:border-emerald-500"
              >
                Unban
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
