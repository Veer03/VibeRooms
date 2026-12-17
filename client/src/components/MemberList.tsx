import type { RoomMember, RoomRole } from '@viberooms/shared';

type Props = {
  members: RoomMember[];
  currentUserId?: string;
  viewerRole?: RoomRole;
  onKick?: (userId: string) => void;
  onBan?: (userId: string) => void;
  onSetRole?: (userId: string, role: 'mod' | 'member') => void;
  onTransferHost?: (userId: string) => void;
};

export default function MemberList({
  members,
  currentUserId,
  viewerRole,
  onKick,
  onBan,
  onSetRole,
  onTransferHost,
}: Props) {
  const viewerIsHost = viewerRole === 'host';
  const viewerIsMod = viewerIsHost || viewerRole === 'mod';

  return (
    <section className="rounded-xl border border-slate-800 bg-slate-900">
      <h2 className="border-b border-slate-800 px-4 py-3 text-sm font-semibold uppercase tracking-wider text-slate-400">
        Listeners ({members.length})
      </h2>
      <ul className="divide-y divide-slate-800/60">
        {members.map((member) => {
          const isSelf = member.userId === currentUserId;
          const isHost = member.role === 'host';
          const canKick =
            viewerIsMod && !isSelf && !isHost && (viewerIsHost || member.role === 'member');
          const canBan = viewerIsHost && !isSelf && !isHost;
          const canSetRole = viewerIsHost && !isSelf && !isHost;
          return (
            <li key={member.userId} className="flex flex-wrap items-center gap-x-2 gap-y-1 px-4 py-2 text-sm">
              <span className="min-w-0 flex-1 truncate">
                {member.nickname}
                {isSelf ? <span className="ml-1 text-xs text-slate-500">(you)</span> : null}
              </span>
              {member.role !== 'member' && (
                <span className="rounded bg-indigo-500/20 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-indigo-300">
                  {member.role}
                </span>
              )}
              {canSetRole && (
                <span className="flex flex-wrap gap-1">
                  <button
                    onClick={() => onSetRole?.(member.userId, member.role === 'mod' ? 'member' : 'mod')}
                    className="rounded border border-slate-700 px-1.5 py-0.5 text-[10px] text-indigo-300 hover:border-indigo-500"
                  >
                    {member.role === 'mod' ? 'Unmod' : 'Mod'}
                  </button>
                  <button
                    onClick={() => onTransferHost?.(member.userId)}
                    className="rounded border border-slate-700 px-1.5 py-0.5 text-[10px] text-amber-300 hover:border-amber-500"
                  >
                    Host
                  </button>
                </span>
              )}
              {(canKick || canBan) && (
                <span className="flex gap-1">
                  {canKick && (
                    <button
                      onClick={() => onKick?.(member.userId)}
                      className="rounded border border-slate-700 px-1.5 py-0.5 text-[10px] text-slate-300 hover:border-amber-500"
                    >
                      Kick
                    </button>
                  )}
                  {canBan && (
                    <button
                      onClick={() => onBan?.(member.userId)}
                      className="rounded border border-slate-700 px-1.5 py-0.5 text-[10px] text-rose-300 hover:border-rose-500"
                    >
                      Ban
                    </button>
                  )}
                </span>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
