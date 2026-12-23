import type { QueueItem, Song } from '@viberooms/shared';
import { libraryKey } from '../lib/library';
import { sourceLabel } from '../lib/sources';
import Icon from './ui/Icon';
import SwapIcon from './ui/SwapIcon';
import TactileButton from './ui/TactileButton';

function formatDuration(ms: number): string {
  const total = Math.round(ms / 1000);
  const minutes = Math.floor(total / 60);
  const seconds = total % 60;
  return `${minutes}:${String(seconds).padStart(2, '0')}`;
}

type Props = {
  queue: QueueItem[];
  currentUserId: string;
  isHost: boolean;
  favoriteKeys?: ReadonlySet<string>;
  onVote: (queueItemId: string, value: 1 | -1) => void;
  onRemove: (queueItemId: string) => void;
  onToggleFavorite?: (song: Song) => void;
  onAdd?: () => void;
  /** Drop the outer card chrome when the panel already sits inside one. */
  embedded?: boolean;
  /** Show a chevron to fold the tray down to its header. */
  collapsible?: boolean;
  collapsed?: boolean;
  onToggleCollapsed?: () => void;
};

export default function QueuePanel({
  queue,
  currentUserId,
  isHost,
  favoriteKeys,
  onVote,
  onRemove,
  onToggleFavorite,
  onAdd,
  embedded = false,
  collapsible = false,
  collapsed = false,
  onToggleCollapsed,
}: Props) {
  return (
    <section
      className={`${
        embedded ? '' : 'card '
      }flex h-full min-h-0 flex-col overflow-hidden`}
    >
      <div className="flex items-center justify-between gap-2 border-b border-line px-3.5 py-2.5">
        <h2 className="vr-panel-title">Up next ({queue.length})</h2>
        <div className="flex items-center gap-1.5">
          {onAdd ? (
            <TactileButton type="button" onClick={onAdd} className="btn btn-secondary btn-xs">
              <Icon name="plus" size={12} />
              Add to queue
            </TactileButton>
          ) : null}
          {collapsible && onToggleCollapsed ? (
            <TactileButton
              type="button"
              onClick={onToggleCollapsed}
              aria-expanded={!collapsed}
              aria-label={collapsed ? 'Expand queue' : 'Collapse queue'}
              title={collapsed ? 'Show queue' : 'Hide queue'}
              className="btn btn-ghost btn-icon !h-7 !w-7 rounded-full"
            >
              <Icon
                name="chevronDown"
                size={14}
                className={`transition-transform duration-200 ${collapsed ? '-rotate-90' : ''}`}
              />
            </TactileButton>
          ) : null}
        </div>
      </div>

      {!collapsed && (queue.length === 0 ? (
        <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-2 px-4 py-5 text-center">
          <p className="text-sm text-muted">Queue is empty. Add a song or video.</p>
          {onAdd && (
            <TactileButton type="button" onClick={onAdd} className="btn btn-ghost btn-xs">
              Browse suggestions
            </TactileButton>
          )}
        </div>
      ) : (
        <ul className="min-h-0 flex-1 divide-y divide-line/70 overflow-y-auto">
          {queue.map((item, index) => {
            const canRemove = isHost || item.addedBy === currentUserId;
            const favorite = favoriteKeys?.has(libraryKey(item.song.artist, item.song.title)) ?? false;
            return (
              <li key={item.id} className="group flex items-center gap-2 px-3 py-2 sm:gap-3">
                <span className="w-4 shrink-0 text-right font-mono text-[0.68rem] text-faint">
                  {index + 1}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-ink">{item.song.title}</p>
                  <p className="truncate text-[0.7rem] text-faint">
                    {item.song.artist} · {sourceLabel(item.source.source)} · {item.addedByNickname}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-0.5">
                  <TactileButton
                    type="button"
                    onClick={() => onVote(item.id, 1)}
                    aria-label="Upvote"
                    className="grid h-7 w-6 place-items-center rounded-md text-faint transition-colors hover:bg-live-soft hover:text-live"
                  >
                    <Icon name="arrowUp" size={14} />
                  </TactileButton>
                  <span
                    className={`w-6 text-center text-xs font-bold tabular-nums ${
                      item.score > 0 ? 'text-live' : item.score < 0 ? 'text-danger' : 'text-faint'
                    }`}
                  >
                    {item.score}
                  </span>
                  <TactileButton
                    type="button"
                    onClick={() => onVote(item.id, -1)}
                    aria-label="Downvote"
                    className="grid h-7 w-6 place-items-center rounded-md text-faint transition-colors hover:bg-danger-soft hover:text-danger"
                  >
                    <Icon name="arrowDown" size={14} />
                  </TactileButton>
                </div>
                <span className="hidden shrink-0 font-mono text-[0.68rem] text-faint sm:inline">
                  {formatDuration(item.source.durationMs)}
                </span>
                {onToggleFavorite && (
                  <TactileButton
                    type="button"
                    onClick={() => onToggleFavorite(item.song)}
                    aria-pressed={favorite}
                    aria-label={`Toggle favorite for ${item.song.title}`}
                    title="Save to favorites"
                    className={`grid h-7 w-7 shrink-0 place-items-center rounded-md transition-colors ${
                      favorite ? 'text-[var(--favorite)]' : 'text-faint hover:text-[var(--favorite)]'
                    }`}
                  >
                    <SwapIcon name="star" active={favorite} size={14} />
                  </TactileButton>
                )}
                {canRemove && (
                  <TactileButton
                    type="button"
                    onClick={() => onRemove(item.id)}
                    aria-label="Remove from queue"
                    title="Remove from queue"
                    className="grid h-7 w-7 shrink-0 place-items-center rounded-md text-faint transition-colors hover:bg-danger-soft hover:text-danger"
                  >
                    <Icon name="x" size={14} />
                  </TactileButton>
                )}
              </li>
            );
          })}
        </ul>
      ))}
    </section>
  );
}
