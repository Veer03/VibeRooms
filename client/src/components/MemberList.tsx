import type { RoomMember } from '@viberooms/shared';

type Props = {
  members: RoomMember[];
  currentUserId?: string;
  isHost?: boolean;
  onKick?: (userId: string) => void;
  onBan?: (userId: string) => void;
};

export default function MemberList({ members, currentUserId, isHost, onKick, onBan }: Props) {
  return (
    <section className="rounded-xl border border-slate-800 bg-slate-900">
      <h2 className="border-b border-slate-800 px-4 py-3 text-sm font-semibold uppercase tracking-wider text-slate-400">
        Listeners ({members.length})
      </h2>
      <ul className="divide-y divide-slate-800/60">
        {members.map((member) => {
          const canModerate = isHost && member.userId !== currentUserId && member.role !== 'host';
          return (
            <li key={member.userId} className="flex items-center gap-2 px-4 py-2 text-sm">
              <span className="min-w-0 flex-1 truncate">{member.nickname}</span>
              {member.role !== 'member' && (
                <span className="rounded bg-indigo-500/20 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-indigo-300">
                  {member.role}
                </span>
              )}
              {canModerate && (
                <span className="flex gap-1">
                  <button
                    onClick={() => onKick?.(member.userId)}
                    className="rounded border border-slate-700 px-1.5 py-0.5 text-[10px] text-slate-300 hover:border-amber-500"
                  >
                    Kick
                  </button>
                  <button
                    onClick={() => onBan?.(member.userId)}
                    className="rounded border border-slate-700 px-1.5 py-0.5 text-[10px] text-rose-300 hover:border-rose-500"
                  >
                    Ban
                  </button>
                </span>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
