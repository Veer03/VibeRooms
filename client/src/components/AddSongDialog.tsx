import { useEffect, useState } from 'react';
import Dialog from './ui/Dialog';
import Icon from './ui/Icon';
import SongSearch from './SongSearch';
import AddSongLink from './AddSongLink';
import Suggestions from './Suggestions';
import MyLibrary from './MyLibrary';
import { useLibrary } from '../lib/library';

type TabId = 'search' | 'link' | 'suggested' | 'library';

const TABS: { id: TabId; label: string }[] = [
  { id: 'search', label: 'Search' },
  { id: 'link', label: 'Paste link' },
  { id: 'suggested', label: 'Suggested' },
  { id: 'library', label: 'Your library' },
];

type Props = {
  open: boolean;
  onClose: () => void;
  roomId: string;
  activeKey: string;
  artists: string[];
  onAddLink: (link: string) => Promise<{ ok: boolean; error?: string }>;
  onAddQuery: (query: string) => Promise<{ ok: boolean; error?: string }>;
  disabled?: boolean;
};

export default function AddSongDialog({
  open,
  onClose,
  roomId,
  activeKey,
  artists,
  onAddLink,
  onAddQuery,
  disabled,
}: Props) {
  const [tab, setTab] = useState<TabId>('search');
  const library = useLibrary();
  const libraryEmpty = library.favorites.length === 0 && library.history.length === 0;

  useEffect(() => {
    if (open) setTab('search');
  }, [open]);

  async function addLink(link: string) {
    const outcome = await onAddLink(link);
    if (outcome.ok) onClose();
    return outcome;
  }

  async function addQuery(query: string) {
    const outcome = await onAddQuery(query);
    if (outcome.ok) onClose();
    return outcome;
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Add a song"
      subtitle="Search, paste a link, or pick something from your library. It lands in the queue right away."
      wide
    >
      <div
        role="tablist"
        aria-label="Add song methods"
        className="mb-4 flex flex-wrap gap-1 rounded-full border border-line bg-bg/60 p-1"
      >
        {TABS.map((entry) => (
          <button
            key={entry.id}
            type="button"
            role="tab"
            id={`add-tab-${entry.id}`}
            aria-selected={tab === entry.id}
            aria-controls={`add-panel-${entry.id}`}
            onClick={() => setTab(entry.id)}
            className={`inline-flex flex-1 items-center justify-center gap-1.5 rounded-full px-3 py-1.5 text-[0.78rem] font-semibold transition-colors ${
              tab === entry.id
                ? 'bg-accent text-[var(--on-accent)] shadow-sm'
                : 'text-muted hover:bg-surface-2 hover:text-ink'
            }`}
          >
            <Icon
              name={
                entry.id === 'search'
                  ? 'search'
                  : entry.id === 'link'
                    ? 'link'
                    : entry.id === 'suggested'
                      ? 'sparkles'
                      : 'star'
              }
              size={13}
            />
            {entry.label}
          </button>
        ))}
      </div>

      <div role="tabpanel" id={`add-panel-${tab}`} aria-labelledby={`add-tab-${tab}`}>
        {tab === 'search' && <SongSearch onAdd={addLink} disabled={disabled} />}
        {tab === 'link' && <AddSongLink onAdd={addLink} disabled={disabled} />}
        {tab === 'suggested' && (
          <Suggestions
            roomId={roomId}
            activeKey={activeKey}
            artists={artists}
            onAdd={addQuery}
            disabled={disabled}
          />
        )}
        {tab === 'library' &&
          (libraryEmpty ? (
            <div className="rounded-2xl border border-dashed border-line px-4 py-10 text-center">
              <span className="mx-auto grid h-11 w-11 place-items-center rounded-full bg-surface-2 text-muted">
                <Icon name="star" size={18} />
              </span>
              <p className="mt-3 font-display text-lg font-semibold">Your library is empty for now.</p>
              <p className="mx-auto mt-1 max-w-xs text-sm text-muted">
                Star a song that&apos;s playing, or just listen — songs played in rooms show up
                here so you can queue them again.
              </p>
            </div>
          ) : (
            <MyLibrary onAdd={addQuery} disabled={disabled} />
          ))}
      </div>
    </Dialog>
  );
}
