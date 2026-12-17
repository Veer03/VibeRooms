import { useState } from 'react';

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
    else setError(result.error ?? 'Could not add that song');
  }

  return (
    <form onSubmit={submit} className="rounded-xl border border-slate-800 bg-slate-900 p-4">
      <label className="text-xs font-semibold uppercase tracking-wider text-slate-500">
        Add a song by link
      </label>
      <div className="mt-2 flex gap-2">
        <input
          value={link}
          onChange={(e) => setLink(e.target.value)}
          disabled={disabled || busy}
          placeholder="https://youtu.be/…, audius.co/…, or jamendo.com/…"
          className="min-w-0 flex-1 rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm outline-none focus:border-indigo-500 disabled:opacity-50"
        />
        <button
          disabled={disabled || busy || !link.trim()}
          className="rounded-lg bg-indigo-500 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-400 disabled:opacity-50"
        >
          {busy ? 'Adding…' : 'Add'}
        </button>
      </div>
      {error && <p className="mt-2 text-xs text-rose-400">{error}</p>}
      <p className="mt-2 text-xs text-slate-500">
        Paste a public YouTube, Audius, or Jamendo link. YouTube is preferred; Audius and Jamendo
        are used as fallbacks.
      </p>
    </form>
  );
}
