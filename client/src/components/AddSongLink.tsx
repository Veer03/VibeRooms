import { useState } from 'react';
import Icon from './ui/Icon';
import TactileButton from './ui/TactileButton';

type Props = {
  onAdd: (link: string) => Promise<{ ok: boolean; error?: string }>;
  disabled?: boolean;
};

export default function AddSongLink({ onAdd, disabled }: Props) {
  const [link, setLink] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    const value = link.trim();
    if (!value || busy) return;
    setBusy(true);
    setError(null);
    const result = await onAdd(value);
    setBusy(false);
    if (result.ok) setLink('');
    else setError(result.error ?? 'Could not add that link');
  }

  return (
    <form onSubmit={submit} className="rounded-2xl border border-line bg-bg/50 p-4">
      <label htmlFor="add-song-link" className="vr-panel-title">
        Paste a link
      </label>
      <div className="mt-2.5 flex gap-2">
        <div className="relative min-w-0 flex-1">
          <Icon
            name="link"
            size={15}
            className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-faint"
          />
          <input
            id="add-song-link"
            value={link}
            onChange={(e) => setLink(e.target.value)}
            disabled={disabled || busy}
            placeholder="https://youtu.be/…, audius.co/…, or jamendo.com/…"
            className="input py-2 pl-9 text-sm"
          />
        </div>
        <TactileButton
          type="submit"
          disabled={disabled || busy || !link.trim()}
          pulse={error ? 'error' : null}
          className="btn btn-primary btn-sm shrink-0 !px-4"
        >
          {busy ? 'Adding…' : 'Add'}
        </TactileButton>
      </div>
      {error && <p className="mt-2 text-xs text-danger">{error}</p>}
      <p className="mt-2.5 text-xs leading-relaxed text-faint">
        Paste a public YouTube, Audius, or Jamendo link. Songs and videos both work — YouTube is
        preferred; Audius and Jamendo are music fallbacks.
      </p>
    </form>
  );
}
