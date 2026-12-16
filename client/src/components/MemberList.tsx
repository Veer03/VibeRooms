import type { RoomMember } from '@viberooms/shared';

export default function MemberList({ members }: { members: RoomMember[] }) {
  return (
    <section className="rounded-xl border border-slate-800 bg-slate-900">
      <h2 className="border-b border-slate-800 px-4 py-3 text-sm font-semibold uppercase tracking-wider text-slate-400">
        Listeners ({members.length})
      </h2>
      <ul className="divide-y divide-slate-800/60">
        {members.map((member) => (
          <li key={member.userId} className="flex items-center justify-between px-4 py-2 text-sm">
            <span className="truncate">{member.nickname}</span>
            {member.role !== 'member' && (
              <span className="rounded bg-indigo-500/20 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-indigo-300">
                {member.role}
              </span>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
