import type { PlaybackState } from '@viberooms/shared';
import { sourceLabel } from '../lib/sources';

type Props = {
  playback: PlaybackState;
  isFavorite?: boolean;
  onToggleFavorite?: () => void;
};

export default function NowPlayingCard({ playback, isFavorite, onToggleFavorite }: Props) {
  const hasSong = Boolean(playback.song);
  return (
    <section className="rounded-xl border border-slate-800 bg-slate-900 px-5 py-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
            {playback.status === 'paused' ? 'Paused' : 'Now playing'}
          </p>
          {hasSong ? (
            <>
              <h2 className="mt-1 truncate text-xl font-bold">{playback.song?.title}</h2>
              <p className="truncate text-sm text-slate-400">
                {playback.song?.artist}
                {playback.source ? ` · ${sourceLabel(playback.source.source)}` : ''}
                {playback.addedByNickname ? ` · added by ${playback.addedByNickname}` : ''}
              </p>
            </>
          ) : (
            <>
              <h2 className="mt-1 text-xl font-bold text-slate-400">Nothing yet</h2>
              <p className="text-sm text-slate-500">
                Search or paste a YouTube, Audius, or Jamendo link to start this room.
              </p>
            </>
          )}
        </div>
        {hasSong && onToggleFavorite && (
          <button
            onClick={onToggleFavorite}
            aria-pressed={isFavorite}
            aria-label={isFavorite ? 'Remove current song from favorites' : 'Save current song to favorites'}
            title={isFavorite ? 'Remove from favorites' : 'Save to favorites'}
            className={`shrink-0 rounded-lg border px-2 py-1 text-lg leading-none transition ${
              isFavorite
                ? 'border-amber-700/60 text-amber-400'
                : 'border-slate-700 text-slate-500 hover:border-slate-500 hover:text-amber-300'
            }`}
          >
            {isFavorite ? '★' : '☆'}
          </button>
        )}
      </div>
    </section>
  );
}
