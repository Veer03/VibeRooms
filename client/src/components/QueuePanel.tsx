import type { QueueItem } from '@viberooms/shared';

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
  onVote: (queueItemId: string, value: 1 | -1) => void;
  onRemove: (queueItemId: string) => void;
};

export default function QueuePanel({ queue, currentUserId, isHost, onVote, onRemove }: Props) {
  return (
    <section className="rounded-xl border border-slate-800 bg-slate-900">
      <h2 className="border-b border-slate-800 px-4 py-3 text-sm font-semibold uppercase tracking-wider text-slate-400">
        Up next ({queue.length})
      </h2>
      {queue.length === 0 ? (
        <p className="px-4 py-4 text-sm text-slate-500">Queue is empty. Add a song.</p>
      ) : (
        <ul className="divide-y divide-slate-800/60">
          {queue.map((item, index) => {
            const canRemove = isHost || item.addedBy === currentUserId;
            return (
              <li key={item.id} className="flex items-center gap-3 px-4 py-2.5">
                <span className="w-4 text-right text-xs text-slate-600">{index + 1}</span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">{item.song.title}</p>
                  <p className="truncate text-xs text-slate-500">
                    {item.song.artist} · {item.addedByNickname}
                  </p>
                </div>
                <div className="flex items-center gap-1">
                  <button
                    onClick={() => onVote(item.id, 1)}
                    aria-label="Upvote"
                    className="rounded px-1.5 py-1 text-xs text-slate-400 hover:bg-slate-800 hover:text-emerald-400"
                  >
                    ▲
                  </button>
                  <span
                    className={`w-6 text-center text-xs font-semibold ${
                      item.score > 0 ? 'text-emerald-400' : item.score < 0 ? 'text-rose-400' : 'text-slate-500'
                    }`}
                  >
                    {item.score}
                  </span>
                  <button
                    onClick={() => onVote(item.id, -1)}
                    aria-label="Downvote"
                    className="rounded px-1.5 py-1 text-xs text-slate-400 hover:bg-slate-800 hover:text-rose-400"
                  >
                    ▼
                  </button>
                </div>
                <span className="text-xs text-slate-600">{formatDuration(item.source.durationMs)}</span>
                {canRemove && (
                  <button
                    onClick={() => onRemove(item.id)}
                    aria-label="Remove from queue"
                    className="rounded px-1 text-xs text-slate-600 hover:text-rose-400"
                  >
                    ✕
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
