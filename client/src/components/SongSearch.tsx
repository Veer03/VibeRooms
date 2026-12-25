import { useEffect, useState } from 'react';
import type { MusicSourceId } from '@viberooms/shared';
import { apiGet } from '../lib/api';
import { sourceLabel } from '../lib/sources';
import Icon from './ui/Icon';
import SegmentedControl, { type SegmentItem } from './ui/SegmentedControl';
import TactileButton from './ui/TactileButton';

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

type SourceTab = 'all' | MusicSourceId;

type Props = {
  onAdd: (link: string) => Promise<{ ok: boolean; error?: string }>;
  disabled?: boolean;
  /** Source tab selected when the panel opens (watch rooms start on YouTube). */
  defaultSource?: SourceTab;
  placeholder?: string;
  heading?: string;
};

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

export default function SongSearch({
  onAdd,
  disabled,
  defaultSource = 'all',
  placeholder = 'Songs, videos, artists…',
  heading = 'Search songs',
}: Props) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<SearchResult[]>([]);
  const [busy, setBusy] = useState(false);
  const [adding, setAdding] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [searched, setSearched] = useState(false);
  const [tab, setTab] = useState<SourceTab>(defaultSource);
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

  const sourceItems: SegmentItem<SourceTab>[] = visibleTabs.map((entry) => ({
    id: entry.id,
    label: entry.label,
  }));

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

  // Daily search quota only matters once it gets low; a healthy budget is noise.
  const quotaLabel =
    quota && quota.limit - quota.used <= 10
      ? `YouTube searches left today: ${Math.max(0, quota.limit - quota.used)}/${quota.limit}`
      : null;

  return (
    <section className="rounded-2xl border border-line bg-bg/50 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="vr-panel-title">{heading}</span>
        {quotaLabel && (
          <span
            className="rounded-full bg-surface-2 px-2.5 py-1 font-mono text-[0.64rem] text-faint"
            title="YouTube Data API search budget resets daily"
          >
            {quotaLabel}
          </span>
        )}
      </div>

      <SegmentedControl<SourceTab>
        ariaLabel="Search source"
        className="vr-seg--wrap mt-3"
        items={sourceItems}
        value={tab}
        onChange={chooseTab}
        disabled={Boolean(disabled || busy)}
      />

      <form onSubmit={search} className="mt-3 flex gap-2">
        <div className="relative min-w-0 flex-1">
          <Icon
            name="search"
            size={15}
            className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-faint"
          />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            disabled={disabled || busy}
            placeholder={placeholder}
            className="input py-2 pl-9 text-sm"
          />
        </div>
        <TactileButton
          type="submit"
          disabled={disabled || busy || !query.trim()}
          pulse={error ? 'error' : null}
          className="btn btn-primary btn-sm shrink-0 !px-4"
        >
          {busy ? 'Searching…' : 'Search'}
        </TactileButton>
      </form>

      {error && <p className="mt-2.5 text-xs text-danger">{error}</p>}
      {fallbackNote && results.length > 0 && (
        <p className="mt-2.5 text-xs text-faint">{fallbackNote}</p>
      )}
      {searched && results.length === 0 && !busy && !error && (
        <p className="mt-3 rounded-xl bg-surface-2/60 px-3 py-3 text-sm text-muted">
          No playable results. Try another search or a direct link.
        </p>
      )}

      {results.length > 0 && (
        <ul className="mt-3 max-h-[46vh] divide-y divide-line/60 overflow-y-auto pr-0.5">
          {results.map((result) => {
            const key = `${result.source}:${result.id}`;
            return (
              <li key={key} className="flex items-center gap-3 py-2">
                {result.thumbnailUrl ? (
                  <img
                    src={result.thumbnailUrl}
                    alt=""
                    loading="lazy"
                    referrerPolicy="no-referrer"
                    className="h-10 w-16 shrink-0 rounded-lg object-cover"
                  />
                ) : (
                  <span className="grid h-10 w-16 shrink-0 place-items-center rounded-lg bg-surface-2 text-faint">
                    <Icon name="music" size={16} />
                  </span>
                )}
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-ink">{result.title}</p>
                  <p className="truncate text-[0.72rem] text-faint">
                    {result.artist} · {formatDuration(result.durationMs)} · {sourceLabel(result.source)}
                  </p>
                </div>
                <TactileButton
                  type="button"
                  onClick={() => void add(result)}
                  disabled={disabled || adding !== null}
                  className="btn btn-secondary btn-xs shrink-0"
                >
                  {adding === key ? 'Adding…' : 'Add'}
                </TactileButton>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
