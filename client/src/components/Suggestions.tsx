import { useEffect, useState } from 'react';
import { apiGet } from '../lib/api';

type Suggestion = {
  artist: string;
  title: string;
  genre: string;
  language: string;
  query: string;
  score: number;
};

type Props = {
  roomId: string;
  /** Changes when the active song/queue changes, so suggestions stay fresh. */
  activeKey: string;
  /** Artists from the guest's local favorites/history, used as a taste signal. */
  artists?: string[];
  onAdd: (query: string) => Promise<{ ok: boolean; error?: string }>;
  disabled?: boolean;
};

export default function Suggestions({ roomId, activeKey, artists, onAdd, disabled }: Props) {
  const [items, setItems] = useState<Suggestion[]>([]);
  const [adding, setAdding] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const artistKey = (artists ?? []).join(',');

  useEffect(() => {
    let cancelled = false;
    const params = new URLSearchParams();
    if (artistKey) params.set('artists', artistKey);
    const suffix = params.toString() ? `?${params.toString()}` : '';
    apiGet<{ suggestions: Suggestion[] }>(`/api/rooms/${roomId}/suggestions${suffix}`)
      .then((data) => {
        if (!cancelled) setItems(data.suggestions);
      })
      .catch(() => {
        if (!cancelled) setItems([]);
      });
    return () => {
      cancelled = true;
    };
  }, [roomId, activeKey, artistKey]);

  async function add(item: Suggestion) {
    if (adding) return;
    setAdding(item.query);
    setError(null);
    const result = await onAdd(item.query);
    setAdding(null);
    if (result.ok) setItems((prev) => prev.filter((s) => s.query !== item.query));
    else setError(result.error ?? 'Could not add that song');
  }

  if (items.length === 0) return null;

  return (
    <section className="rounded-xl border border-slate-800 bg-slate-900 p-4">
      <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
        Suggested for this room
      </h2>
      <ul className="mt-2 grid gap-2 sm:grid-cols-2">
        {items.map((item) => (
          <li
            key={item.query}
            className="flex items-center gap-2 rounded-lg border border-slate-800 bg-slate-950/60 px-3 py-2"
          >
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium">{item.title}</p>
              <p className="truncate text-xs text-slate-500">
                {item.artist} · {item.genre}
              </p>
            </div>
            <button
              onClick={() => void add(item)}
              disabled={disabled || adding !== null}
              className="rounded-lg border border-slate-700 px-2.5 py-1 text-xs hover:border-indigo-500 disabled:opacity-50"
            >
              {adding === item.query ? '…' : 'Add'}
            </button>
          </li>
        ))}
      </ul>
      {error && <p className="mt-2 text-xs text-rose-400">{error}</p>}
    </section>
  );
}
