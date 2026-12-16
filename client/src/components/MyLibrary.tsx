import { useState } from 'react';
import {
  clearHistory,
  removeFavorite,
  songQuery,
  useLibrary,
  type LibrarySong,
} from '../lib/library';

type Props = {
  onAdd: (query: string) => Promise<{ ok: boolean; error?: string }>;
  disabled?: boolean;
};

export default function MyLibrary({ onAdd, disabled }: Props) {
  const { favorites, history } = useLibrary();
  const [tab, setTab] = useState<'favorites' | 'recent'>('favorites');
  const [adding, setAdding] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (favorites.length === 0 && history.length === 0) return null;

  const entries: LibrarySong[] = tab === 'favorites' ? favorites : history;

  async function add(song: LibrarySong) {
    if (adding) return;
    setAdding(song.key);
    setError(null);
    const result = await onAdd(songQuery(song));
    setAdding(null);
    if (!result.ok) setError(result.error ?? 'Could not add that song');
  }

  return (
    <section className="rounded-xl border border-slate-800 bg-slate-900">
      <div className="flex items-center justify-between gap-2 border-b border-slate-800 px-4 py-3">
        <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-400">Your library</h2>
        <div className="flex gap-1 text-xs">
          <button
            onClick={() => setTab('favorites')}
            aria-pressed={tab === 'favorites'}
            className={`rounded-md px-2 py-1 ${
              tab === 'favorites' ? 'bg-slate-800 text-slate-100' : 'text-slate-500 hover:text-slate-300'
            }`}
          >
            Favorites ({favorites.length})
          </button>
          <button
            onClick={() => setTab('recent')}
            aria-pressed={tab === 'recent'}
            className={`rounded-md px-2 py-1 ${
              tab === 'recent' ? 'bg-slate-800 text-slate-100' : 'text-slate-500 hover:text-slate-300'
            }`}
          >
            Recent ({history.length})
          </button>
        </div>
      </div>

      {entries.length === 0 ? (
        <p className="px-4 py-4 text-sm text-slate-500">
          {tab === 'favorites'
            ? 'Star a song to keep it here.'
            : 'Songs played in rooms show up here.'}
        </p>
      ) : (
        <ul className="divide-y divide-slate-800/60">
          {entries.map((song) => (
            <li key={song.key} className="flex items-center gap-2 px-4 py-2.5">
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">{song.title}</p>
                <p className="truncate text-xs text-slate-500">{song.artist}</p>
              </div>
              <button
                onClick={() => void add(song)}
                disabled={disabled || adding !== null}
                aria-label={`Add ${song.title} to the queue`}
                className="rounded-lg border border-slate-700 px-2.5 py-1 text-xs hover:border-indigo-500 disabled:opacity-50"
              >
                {adding === song.key ? '…' : 'Add'}
              </button>
              {tab === 'favorites' && (
                <button
                  onClick={() => removeFavorite(song.key)}
                  aria-label={`Remove ${song.title} from favorites`}
                  className="rounded px-1 text-xs text-amber-400 hover:text-amber-300"
                >
                  ★
                </button>
              )}
            </li>
          ))}
        </ul>
      )}

      {tab === 'recent' && history.length > 0 && (
        <div className="border-t border-slate-800 px-4 py-2 text-right">
          <button onClick={clearHistory} className="text-xs text-slate-500 hover:text-rose-400">
            Clear history
          </button>
        </div>
      )}
      {error && <p className="px-4 pb-3 text-xs text-rose-400">{error}</p>}
    </section>
  );
}
