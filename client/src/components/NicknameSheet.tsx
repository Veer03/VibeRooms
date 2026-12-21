import { useEffect, useState } from 'react';
import { avatarColor, initialsFor } from '../lib/visual';
import Dialog from './ui/Dialog';
import Icon from './ui/Icon';
import TactileButton from './ui/TactileButton';

type Props = {
  open: boolean;
  onClose: () => void;
  initialNickname: string;
  onEnter: (nickname: string) => void;
};

/** The single entry step: pick the name your room shows, then step inside. */
export default function NicknameSheet({ open, onClose, initialNickname, onEnter }: Props) {
  const [nickname, setNickname] = useState(initialNickname);
  const trimmed = nickname.trim();
  const avatar = avatarColor(trimmed || 'Guest');
  const hue = avatar.background.match(/hsl\((\d+)/)?.[1] ?? '24';

  useEffect(() => {
    if (open) setNickname(initialNickname);
  }, [open, initialNickname]);

  function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!trimmed) return;
    onEnter(trimmed.slice(0, 40));
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Pick a name, step inside."
      subtitle="No account, no email. Just a nickname so the room knows who's talking."
    >
      <form onSubmit={submit} className="space-y-5">
        <div className="flex items-center gap-4 rounded-2xl border border-line bg-bg/60 p-4">
          <span
            className="grid h-14 w-14 shrink-0 place-items-center rounded-full font-display text-xl font-semibold shadow-inner transition-colors duration-300"
            style={{ background: avatar.background, color: avatar.color }}
            aria-hidden="true"
          >
            {initialsFor(trimmed || 'Guest')}
          </span>
          <div className="min-w-0 flex-1">
            <label htmlFor="entry-nickname" className="vr-label">
              Your nickname
            </label>
            <input
              id="entry-nickname"
              name="nickname"
              type="text"
              value={nickname}
              onChange={(event) => setNickname(event.target.value)}
              maxLength={40}
              autoComplete="nickname"
              autoFocus
              placeholder="e.g. Aman, Bela, nightowl…"
              className="input"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs text-faint">
          <span className="chip" style={{ borderColor: `hsl(${hue} 55% 48% / .5)` }}>
            <span
              className="h-2 w-2 rounded-full"
              style={{ background: `hsl(${hue} 55% 52%)` }}
              aria-hidden="true"
            />
            Your colour in chat
          </span>
          <span className="inline-flex items-center gap-1.5">
            <Icon name="users" size={14} /> Guest mode — your favourites stay on this device
          </span>
        </div>

        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <TactileButton type="button" onClick={onClose} className="btn btn-ghost">
            Not yet
          </TactileButton>
          <TactileButton type="submit" disabled={!trimmed} className="btn btn-primary">
            Step inside
            <Icon name="arrowRight" size={16} />
          </TactileButton>
        </div>
      </form>
    </Dialog>
  );
}
