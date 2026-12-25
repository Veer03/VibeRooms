import type { BannedUser } from '@viberooms/shared';
import TactileButton from './ui/TactileButton';

type Props = {
  bans: BannedUser[];
  onUnban: (userId: string) => void;
};

export default function BanList({ bans, onUnban }: Props) {
  if (bans.length === 0) {
    return (
      <section className="flex flex-wrap items-center gap-x-2 gap-y-0.5 rounded-2xl border border-line bg-bg/50 px-4 py-3">
        <h2 className="vr-panel-title">Banned (0)</h2>
        <span className="text-sm text-muted">· Nobody is banned.</span>
      </section>
    );
  }

  return (
    <section className="overflow-hidden rounded-2xl border border-line bg-bg/50">
      <h2 className="vr-panel-title border-b border-line px-4 py-3">Banned ({bans.length})</h2>
      <ul className="max-h-48 divide-y divide-line/60 overflow-y-auto">
        {bans.map((ban) => (
          <li key={ban.userId} className="flex items-center gap-2 px-4 py-2.5 text-sm">
            <span className="min-w-0 flex-1 truncate text-ink">{ban.nickname}</span>
            <TactileButton type="button" onClick={() => onUnban(ban.userId)} className="btn btn-secondary btn-xs shrink-0">
              Unban
            </TactileButton>
          </li>
        ))}
      </ul>
    </section>
  );
}
