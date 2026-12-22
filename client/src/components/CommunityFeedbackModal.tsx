import { useEffect, useState } from 'react';
import Dialog from './ui/Dialog';
import Icon from './ui/Icon';
import {
  fetchFeedbackFeed,
  type FeedbackCategory,
  type FeedbackFeedItem,
} from '../lib/feedback';

type Props = {
  open: boolean;
  onClose: () => void;
  onShare: () => void;
};

const CATEGORY_META: Record<
  FeedbackCategory,
  { label: string; className: string; icon: 'flag' | 'sparkles' | 'send' }
> = {
  bug: { label: 'Bug', className: 'badge badge-danger', icon: 'flag' },
  feature: { label: 'Feature', className: 'badge badge-accent', icon: 'sparkles' },
  other: { label: 'Other', className: 'badge badge-neutral', icon: 'send' },
};

function formatDate(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

/**
 * Read-only public feed of feedback shared by guests. It reads the safe
 * `feedback_feed` view, which never includes session ids, user ids, or room
 * links. No socket traffic is involved.
 */
export default function CommunityFeedbackModal({ open, onClose, onShare }: Props) {
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [items, setItems] = useState<FeedbackFeedItem[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [reload, setReload] = useState(0);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setStatus('loading');
    setError(null);
    void fetchFeedbackFeed().then((result) => {
      if (cancelled) return;
      if (result.ok) {
        setItems(result.items);
        setStatus('ready');
      } else {
        setItems([]);
        setError(result.error);
        setStatus('error');
      }
    });
    return () => {
      cancelled = true;
    };
  }, [open, reload]);

  const loading = status === 'loading';

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Community feedback"
      subtitle="Recent notes and bug reports shared by people using VibeRooms."
      wide
    >
      <div className="mb-3 flex items-center justify-between gap-3">
        <p className="text-xs text-faint">
          {status === 'ready'
            ? `Newest first · ${items.length} ${items.length === 1 ? 'note' : 'notes'}`
            : 'Newest first'}
        </p>
        <button
          type="button"
          className="btn btn-secondary btn-xs"
          onClick={() => setReload((value) => value + 1)}
          disabled={loading}
        >
          Refresh
        </button>
      </div>

      {loading && (
        <div role="status" aria-busy="true" className="space-y-2.5">
          <span className="sr-only">Loading community feedback…</span>
          <div className="skeleton h-20" />
          <div className="skeleton h-24" />
          <div className="skeleton h-16" />
        </div>
      )}

      {status === 'error' && (
        <div
          role="alert"
          className="rounded-2xl border border-danger/35 bg-danger-soft px-4 py-5 text-center text-sm text-danger"
        >
          <p className="leading-relaxed">{error}</p>
          <button
            type="button"
            className="btn btn-secondary btn-sm mt-3"
            onClick={() => setReload((value) => value + 1)}
          >
            Try again
          </button>
        </div>
      )}

      {status === 'ready' && items.length === 0 && (
        <div className="rounded-2xl border border-dashed border-line-strong/60 bg-surface/35 px-4 py-8 text-center">
          <span
            aria-hidden="true"
            className="mx-auto grid h-10 w-10 place-items-center rounded-full bg-accent-soft text-accent"
          >
            <Icon name="sparkles" size={18} />
          </span>
          <p className="mt-3 font-display text-lg font-semibold text-ink">
            Nothing shared yet
          </p>
          <p className="mx-auto mt-1 max-w-sm text-sm leading-relaxed text-muted">
            Be the first to share a bug, idea, or note with everyone in the community.
          </p>
        </div>
      )}

      {status === 'ready' && items.length > 0 && (
        <ul className="space-y-2.5">
          {items.map((item) => {
            const meta = CATEGORY_META[item.category];
            const date = formatDate(item.createdAt);
            return (
              <li
                key={item.id}
                className="rounded-2xl border border-line/80 bg-surface/55 p-3.5 shadow-[inset_0_1px_0_var(--glass-sheen)]"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className={meta.className}>
                    <Icon name={meta.icon} size={11} />
                    {meta.label}
                  </span>
                  {date && (
                    <time dateTime={item.createdAt} className="text-[0.7rem] text-faint">
                      {date}
                    </time>
                  )}
                </div>
                <p className="mt-2.5 whitespace-pre-wrap break-words text-sm leading-relaxed text-ink">
                  {item.message}
                </p>
                {item.currentTrack && (
                  <p className="mt-2.5 flex items-start gap-1.5 text-xs leading-snug text-faint">
                    <Icon name="music" size={13} className="mt-0.5 shrink-0" />
                    <span className="break-words">{item.currentTrack}</span>
                  </p>
                )}
              </li>
            );
          })}
        </ul>
      )}

      <div className="mt-4 flex flex-col-reverse gap-2 border-t border-line/70 pt-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-xs leading-relaxed text-faint">
          Shared without names, session ids, or room links.
        </p>
        <button type="button" className="btn btn-primary btn-sm shrink-0" onClick={onShare}>
          <Icon name="send" size={13} />
          Share feedback
        </button>
      </div>
    </Dialog>
  );
}
