import type { PlaybackState, SkipVoteState } from '@viberooms/shared';

const REACTIONS = ['🔥', '❤️', '😂', '🎉', '👏'];

type Props = {
  playback: PlaybackState;
  skipState: SkipVoteState;
  canControlPlayback: boolean;
  onSkipVote: () => void;
  onPause: () => void;
  onResume: () => void;
  onReaction: (emoji: string) => void;
};

export default function PlaybackControls({
  playback,
  skipState,
  canControlPlayback,
  onSkipVote,
  onPause,
  onResume,
  onReaction,
}: Props) {
  const idle = playback.status === 'idle';

  return (
    <div className="flex flex-wrap items-center gap-2">
      <button
        onClick={onSkipVote}
        disabled={idle}
        className="rounded-lg border border-slate-700 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:border-amber-500 disabled:opacity-40"
      >
        Skip {idle ? '' : `(${skipState.votes}/${skipState.needed})`}
      </button>

      {canControlPlayback && (
        <>
          {playback.status === 'playing' ? (
            <button
              onClick={onPause}
              className="rounded-lg border border-slate-700 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:border-indigo-500"
            >
              Pause
            </button>
          ) : (
            <button
              onClick={onResume}
              disabled={playback.status !== 'paused'}
              className="rounded-lg border border-slate-700 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:border-indigo-500 disabled:opacity-40"
            >
              Resume
            </button>
          )}
        </>
      )}

      <div className="ml-auto flex items-center gap-1">
        {REACTIONS.map((emoji) => (
          <button
            key={emoji}
            onClick={() => onReaction(emoji)}
            aria-label={`React ${emoji}`}
            className="rounded px-1.5 py-1 text-base transition hover:scale-110 hover:bg-slate-800"
          >
            {emoji}
          </button>
        ))}
      </div>
    </div>
  );
}
