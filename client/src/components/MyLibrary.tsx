import { useState } from 'react';
import {
  clearHistory,
  removeFavorite,
  songQuery,
  useLibrary,
  type LibrarySong,
} from '../lib/library';
import Icon from './ui/Icon';
import SegmentedControl, { type SegmentItem } from './ui/SegmentedControl';
import TactileButton from './ui/TactileButton';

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
  const libraryTabs: SegmentItem<'favorites' | 'recent'>[] = [
    { id: 'favorites', label: `Favorites (${favorites.length})` },
    { id: 'recent', label: `Recent (${history.length})` },
  ];

  async function add(song: LibrarySong) {
    if (adding) return;
    setAdding(song.key);
    setError(null);
    const result = await onAdd(songQuery(song));
    setAdding(null);
    if (!result.ok) setError(result.error ?? 'Could not add that song');
  }

  return (
    <section className="overflow-hidden rounded-2xl border border-line bg-bg/50">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-3">
        <h2 className="vr-panel-title inline-flex items-center gap-1.5">
          <Icon name="star" size={13} className="text-[var(--favorite)]" />
          Your library
        </h2>
        <SegmentedControl<'favorites' | 'recent'>
          ariaLabel="Library view"
          items={libraryTabs}
          value={tab}
          onChange={setTab}
        />
      </div>

      {entries.length === 0 ? (
        <p className="px-4 py-5 text-sm text-muted">
          {tab === 'favorites'
            ? 'Star a song to keep it here.'
            : 'Songs played in rooms show up here.'}
        </p>
      ) : (
        <ul className="max-h-[42vh] divide-y divide-line/60 overflow-y-auto">
          {entries.map((song) => (
            <li key={song.key} className="flex items-center gap-2 px-4 py-2.5">
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium text-ink">{song.title}</p>
                <p className="truncate text-[0.72rem] text-faint">{song.artist}</p>
              </div>
              <TactileButton
                type="button"
                onClick={() => void add(song)}
                disabled={disabled || adding !== null}
                pulse={error ? 'error' : null}
                aria-label={`Add ${song.title} to the queue`}
                className="btn btn-secondary btn-xs shrink-0"
              >
                {adding === song.key ? '…' : 'Add'}
              </TactileButton>
              {tab === 'favorites' && (
                <TactileButton
                  type="button"
                  onClick={() => removeFavorite(song.key)}
                  aria-label={`Remove ${song.title} from favorites`}
                  className="grid h-7 w-7 shrink-0 place-items-center rounded-md text-[var(--favorite)] transition-colors hover:bg-surface-2"
                >
                  <Icon name="star" size={14} filled />
                </TactileButton>
              )}
            </li>
          ))}
        </ul>
      )}

      {tab === 'recent' && history.length > 0 && (
        <div className="border-t border-line px-4 py-2 text-right">
          <TactileButton
            type="button"
            onClick={clearHistory}
            className="text-xs text-faint transition-colors hover:text-danger"
          >
            Clear history
          </TactileButton>
        </div>
      )}
      {error && <p className="px-4 pb-3 text-xs text-danger">{error}</p>}
    </section>
  );
}
