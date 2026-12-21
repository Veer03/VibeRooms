import type { RoomMember, RoomRole } from '@viberooms/shared';
import { avatarColor, initialsFor } from '../lib/visual';
import TactileButton from './ui/TactileButton';

type Props = {
  members: RoomMember[];
  currentUserId?: string;
  viewerRole?: RoomRole;
  onKick?: (userId: string) => void;
  onBan?: (userId: string) => void;
  onSetRole?: (userId: string, role: 'mod' | 'member') => void;
  onTransferHost?: (userId: string) => void;
};

const ACTION =
  'rounded-full border border-line bg-bg/60 px-2 py-0.5 text-[0.65rem] font-semibold leading-tight text-muted transition-colors hover:border-line-strong hover:text-ink disabled:opacity-40';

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
    <section className="flex min-h-0 flex-1 flex-col">
      <h2 className="vr-panel-title border-b border-line px-3.5 py-2.5">Here ({members.length})</h2>
      <ul className="min-h-0 flex-1 divide-y divide-line/60 overflow-y-auto">
        {members.map((member) => {
          const isSelf = member.userId === currentUserId;
          const isHost = member.role === 'host';
          const canKick =
            viewerIsMod && !isSelf && !isHost && (viewerIsHost || member.role === 'member');
          const canBan = viewerIsHost && !isSelf && !isHost;
          const canSetRole = viewerIsHost && !isSelf && !isHost;
          const avatar = avatarColor(member.nickname);
          return (
            <li key={member.userId} className="flex flex-wrap items-center gap-x-2 gap-y-1.5 px-3.5 py-2.5 text-sm">
              <span
                className="grid h-7 w-7 shrink-0 place-items-center rounded-full text-[0.62rem] font-bold"
                style={{ background: avatar.background, color: avatar.color }}
                aria-hidden="true"
              >
                {initialsFor(member.nickname)}
              </span>
              <span className="min-w-0 flex-1 truncate font-medium text-ink">
                {member.nickname}
                {isSelf ? <span className="ml-1 text-xs font-normal text-faint">(you)</span> : null}
              </span>
              {member.role !== 'member' && (
                <span
                  className={`badge ${
                    member.role === 'host' ? 'badge-accent' : 'badge-neutral'
                  } !text-[0.62rem] uppercase`}
                >
                  {member.role}
                </span>
              )}
              {canSetRole && (
                <span className="flex flex-wrap gap-1">
                  <TactileButton
                    type="button"
                    onClick={() => onSetRole?.(member.userId, member.role === 'mod' ? 'member' : 'mod')}
                    className={ACTION}
                  >
                    {member.role === 'mod' ? 'Unmod' : 'Mod'}
                  </TactileButton>
                  <TactileButton
                    type="button"
                    onClick={() => onTransferHost?.(member.userId)}
                    className={`${ACTION} hover:border-accent hover:text-accent`}
                  >
                    Host
                  </TactileButton>
                </span>
              )}
              {(canKick || canBan) && (
                <span className="flex flex-wrap gap-1">
                  {canKick && (
                    <TactileButton
                      type="button"
                      onClick={() => onKick?.(member.userId)}
                      className={`${ACTION} hover:border-[var(--warn)] hover:text-[var(--warn)]`}
                    >
                      Kick
                    </TactileButton>
                  )}
                  {canBan && (
                    <TactileButton
                      type="button"
                      onClick={() => onBan?.(member.userId)}
                      className={`${ACTION} hover:border-danger hover:text-danger`}
                    >
                      Ban
                    </TactileButton>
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
