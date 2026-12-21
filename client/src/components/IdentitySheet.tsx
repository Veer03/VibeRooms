import { useEffect, useState } from 'react';
import { avatarColor, initialsFor } from '../lib/visual';
import { useTheme, type Theme } from '../lib/theme';
import Dialog from './ui/Dialog';
import Icon from './ui/Icon';
import TactileButton from './ui/TactileButton';

type Props = {
  open: boolean;
  onClose: () => void;
  nickname: string;
  onSave: (nickname: string) => void;
};

const THEME_OPTIONS: { id: Theme; label: string; hint: string; swatch: string }[] = [
  {
    id: 'light',
    label: 'Cream paper',
    hint: 'Sunlit day',
    swatch: 'linear-gradient(135deg, #f4eddf 0%, #ffb083 58%, #1f6b63 100%)',
  },
  {
    id: 'dark',
    label: 'After hours',
    hint: 'Teal-lit night',
    swatch: 'linear-gradient(135deg, #0e1918 0%, #6bd4c4 55%, #ff8a5c 100%)',
  },
];

/** Lobby identity popup: change the name rooms see, preview the avatar, pick the lights. */
export default function IdentitySheet({ open, onClose, nickname, onSave }: Props) {
  const { theme, setTheme } = useTheme();
  const [draft, setDraft] = useState(nickname);
  const trimmed = draft.trim();
  const avatar = avatarColor(trimmed || 'Guest');
  const hue = avatar.background.match(/hsl\((\d+)/)?.[1] ?? '24';

  useEffect(() => {
    if (open) setDraft(nickname);
  }, [open, nickname]);

  function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!trimmed) return;
    onSave(trimmed.slice(0, 40));
    onClose();
  }

  function pickTheme(next: Theme, event: React.MouseEvent<HTMLButtonElement>) {
    if (next === theme) return;
    const rect = event.currentTarget.getBoundingClientRect();
    setTheme(next, {
      origin: { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 },
    });
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Your corner"
      subtitle="Your name and lights, saved on this device."
    >
      <form onSubmit={submit} className="space-y-5">
        <div className="identity-preview">
          <span
            className="grid h-16 w-16 shrink-0 place-items-center rounded-full font-display text-2xl font-semibold shadow-inner transition-colors duration-300"
            style={{ background: avatar.background, color: avatar.color }}
            aria-hidden="true"
          >
            {initialsFor(trimmed || 'Guest')}
          </span>
          <div className="min-w-0 flex-1">
            <label htmlFor="identity-nickname" className="vr-label">
              Your nickname
            </label>
            <input
              id="identity-nickname"
              name="nickname"
              type="text"
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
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
            Your chat colour
          </span>
          <span className="inline-flex items-center gap-1.5">
            <Icon name="check" size={13} /> Saved on this device
          </span>
        </div>

        <fieldset>
          <legend className="vr-label">Lights</legend>
          <div className="mt-1.5 grid gap-2 sm:grid-cols-2">
            {THEME_OPTIONS.map((option) => {
              const active = theme === option.id;
              return (
                <button
                  key={option.id}
                  type="button"
                  aria-pressed={active}
                  onClick={(event) => pickTheme(option.id, event)}
                  className={`flex items-center gap-3 rounded-2xl border p-3 text-left transition-colors ${
                    active
                      ? 'border-teal bg-teal-soft/70 shadow-[0_8px_20px_-14px_var(--teal)]'
                      : 'border-line bg-bg/50 hover:border-line-strong'
                  }`}
                >
                  <span
                    className="h-9 w-9 shrink-0 rounded-full border border-line shadow-inner"
                    style={{ background: option.swatch }}
                    aria-hidden="true"
                  />
                  <span className="min-w-0">
                    <span className="block text-sm font-semibold text-ink">{option.label}</span>
                    <span className="block text-xs text-muted">{option.hint}</span>
                  </span>
                  {active && (
                    <Icon name="check" size={16} className="ml-auto shrink-0 text-teal" />
                  )}
                </button>
              );
            })}
          </div>
        </fieldset>

        <div className="flex flex-col gap-2 sm:flex-row sm:justify-end">
          <TactileButton type="button" onClick={onClose} className="btn btn-ghost">
            Cancel
          </TactileButton>
          <TactileButton type="submit" disabled={!trimmed} className="btn btn-primary">
            Save changes
            <Icon name="check" size={16} />
          </TactileButton>
        </div>
      </form>
    </Dialog>
  );
}
