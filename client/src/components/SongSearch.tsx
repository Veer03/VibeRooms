import { useState } from 'react';
import { apiGet } from '../lib/api';

export type SearchResult = {
  source: 'youtube' | 'audius';
  id: string;
  url: string;
  title: string;
  artist: string;
  durationMs: number;
  thumbnailUrl: string | null;
};

type Props = {
  onAdd: (link: string) => Promise<{ ok: boolean; error?: string }>;
  disabled?: boolean;
};

function formatDuration(ms: number): string {
  const total = Math.round(ms / 1000);
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}

export default function SongSearch({ onAdd, disabled }: Props) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<SearchResult[]>([]);
  const [busy, setBusy] = useState(false);
  const [adding, setAdding] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [searched, setSearched] = useState(false);

  async function search(event: React.FormEvent) {
    event.preventDefault();
    const q = query.trim();
    if (!q || busy) return;
    setBusy(true);
    setError(null);
    try {
      const data = await apiGet<{ results: SearchResult[] }>(
        `/api/search?q=${encodeURIComponent(q)}`,
      );
      setResults(data.results);
      setSearched(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Search failed');
    } finally {
      setBusy(false);
    }
  }

  async function add(result: SearchResult) {
    if (adding) return;
    setAdding(result.id);
    setError(null);
    const outcome = await onAdd(result.url);
    setAdding(null);
    if (outcome.ok) {
      setResults((prev) => prev.filter((r) => r.id !== result.id));
    } else {
      setError(outcome.error ?? 'Could not add that song');
    }
  }

  return (
    <section className="rounded-xl border border-slate-800 bg-slate-900 p-4">
      <label className="text-xs font-semibold uppercase tracking-wider text-slate-500">
        Search songs
      </label>
      <form onSubmit={search} className="mt-2 flex gap-2">
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          disabled={disabled || busy}
          placeholder="Punjabi, Arijit Singh, lo-fi…"
          className="min-w-0 flex-1 rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm outline-none focus:border-indigo-500 disabled:opacity-50"
        />
        <button
          disabled={disabled || busy || !query.trim()}
          className="rounded-lg bg-indigo-500 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-400 disabled:opacity-50"
        >
          {busy ? 'Searching…' : 'Search'}
        </button>
      </form>

      {error && <p className="mt-2 text-xs text-rose-400">{error}</p>}
      {searched && results.length === 0 && !busy && !error && (
        <p className="mt-3 text-sm text-slate-500">No playable results. Try another search or a direct link.</p>
      )}

      {results.length > 0 && (
        <ul className="mt-3 divide-y divide-slate-800/60">
          {results.map((result) => (
            <li key={result.id} className="flex items-center gap-3 py-2">
              {result.thumbnailUrl && (
                <img
                  src={result.thumbnailUrl}
                  alt=""
                  loading="lazy"
                  className="h-10 w-16 rounded object-cover"
                />
              )}
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">{result.title}</p>
                <p className="truncate text-xs text-slate-500">
                  {result.artist} · {formatDuration(result.durationMs)}
                  {result.source === 'audius' ? ' · Audius' : ''}
                </p>
              </div>
              <button
                onClick={() => void add(result)}
                disabled={disabled || adding !== null}
                className="rounded-lg border border-slate-700 px-3 py-1.5 text-xs hover:border-indigo-500 disabled:opacity-50"
              >
                {adding === result.id ? 'Adding…' : 'Add'}
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
