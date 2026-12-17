import { useEffect, useState } from 'react';
import type { MusicSourceId } from '@viberooms/shared';
import { apiGet } from '../lib/api';
import { sourceLabel } from '../lib/sources';

export type SearchResult = {
  source: MusicSourceId;
  id: string;
  url: string;
  title: string;
  artist: string;
  durationMs: number;
  thumbnailUrl: string | null;
};

type SearchResponse = {
  results: SearchResult[];
  source?: string;
  fallback?: boolean;
  quota?: { used: number; limit: number; day: string };
  providers?: Partial<Record<MusicSourceId, boolean>>;
};

type ProvidersResponse = {
  providers?: Partial<Record<MusicSourceId, boolean>>;
  quota?: { used: number; limit: number; day: string };
};

type Props = {
  onAdd: (link: string) => Promise<{ ok: boolean; error?: string }>;
  disabled?: boolean;
};

type SourceTab = 'all' | MusicSourceId;

const TABS: { id: SourceTab; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'youtube', label: 'YouTube' },
  { id: 'audius', label: 'Audius' },
  { id: 'jamendo', label: 'Jamendo' },
];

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
  const [tab, setTab] = useState<SourceTab>('all');
  const [providers, setProviders] = useState<Partial<Record<MusicSourceId, boolean>>>({
    youtube: true,
    audius: true,
    jamendo: false,
  });
  const [quota, setQuota] = useState<{ used: number; limit: number; day: string } | null>(null);
  const [fallbackNote, setFallbackNote] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    apiGet<ProvidersResponse>('/api/search/providers')
      .then((data) => {
        if (cancelled) return;
        if (data.providers) setProviders(data.providers);
        if (data.quota) setQuota(data.quota);
      })
      .catch(() => {
        // Older servers/harnesses may not expose /providers; keep sensible defaults.
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const visibleTabs = TABS.filter((entry) => {
    if (entry.id === 'all') return true;
    return providers[entry.id] !== false;
  });

  function chooseTab(next: SourceTab) {
    if (next === tab) return;
    setTab(next);
    setResults([]);
    setSearched(false);
    setError(null);
    setFallbackNote(null);
  }

  async function search(event: React.FormEvent) {
    event.preventDefault();
    const q = query.trim();
    if (!q || busy) return;
    setBusy(true);
    setError(null);
    setFallbackNote(null);
    try {
      const sourceParam = tab === 'all' ? '' : `&source=${encodeURIComponent(tab)}`;
      const data = await apiGet<SearchResponse>(
        `/api/search?q=${encodeURIComponent(q)}${sourceParam}`,
      );
      setResults(data.results);
      setSearched(true);
      if (data.quota) setQuota(data.quota);
      if (data.providers) setProviders(data.providers);
      if (data.fallback && data.source && data.source !== 'all') {
        setFallbackNote(`Showing ${sourceLabel(data.source)} results`);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Search failed');
      setResults([]);
      setSearched(false);
    } finally {
      setBusy(false);
    }
  }

  async function add(result: SearchResult) {
    if (adding) return;
    const key = `${result.source}:${result.id}`;
    setAdding(key);
    setError(null);
    const outcome = await onAdd(result.url);
    setAdding(null);
    if (outcome.ok) {
      setResults((prev) => prev.filter((r) => !(r.source === result.source && r.id === result.id)));
    } else {
      setError(outcome.error ?? 'Could not add that song');
    }
  }

  return (
    <section className="rounded-xl border border-slate-800 bg-slate-900 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label className="text-xs font-semibold uppercase tracking-wider text-slate-500">
          Search songs
        </label>
        {quota && (
          <span className="text-[11px] text-slate-500" title="YouTube Data API search budget resets daily">
            YouTube searches left today: {Math.max(0, quota.limit - quota.used)}/{quota.limit}
          </span>
        )}
      </div>

      <div className="mt-2 flex flex-wrap gap-1.5" role="group" aria-label="Search source">
        {visibleTabs.map((entry) => (
          <button
            key={entry.id}
            type="button"
            onClick={() => chooseTab(entry.id)}
            aria-pressed={tab === entry.id}
            disabled={disabled || busy}
            className={`rounded-lg border px-2.5 py-1 text-xs font-semibold transition disabled:opacity-50 ${
              tab === entry.id
                ? 'border-indigo-500 bg-indigo-500/20 text-indigo-200'
                : 'border-slate-700 text-slate-300 hover:border-slate-500'
            }`}
          >
            {entry.label}
          </button>
        ))}
      </div>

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
      {fallbackNote && results.length > 0 && (
        <p className="mt-2 text-xs text-slate-500">{fallbackNote}</p>
      )}
      {searched && results.length === 0 && !busy && !error && (
        <p className="mt-3 text-sm text-slate-500">No playable results. Try another search or a direct link.</p>
      )}

      {results.length > 0 && (
        <ul className="mt-3 divide-y divide-slate-800/60">
          {results.map((result) => {
            const key = `${result.source}:${result.id}`;
            return (
              <li key={key} className="flex items-center gap-3 py-2">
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
                    {result.artist} · {formatDuration(result.durationMs)} ·{' '}
                    {sourceLabel(result.source)}
                  </p>
                </div>
                <button
                  onClick={() => void add(result)}
                  disabled={disabled || adding !== null}
                  className="rounded-lg border border-slate-700 px-3 py-1.5 text-xs hover:border-indigo-500 disabled:opacity-50"
                >
                  {adding === key ? 'Adding…' : 'Add'}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
