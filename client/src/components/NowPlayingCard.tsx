import type { PlaybackState } from '@viberooms/shared';

export default function NowPlayingCard({ playback }: { playback: PlaybackState }) {
  const hasSong = Boolean(playback.song);
  return (
    <section className="rounded-xl border border-slate-800 bg-slate-900 px-5 py-4">
      <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
        {playback.status === 'paused' ? 'Paused' : 'Now playing'}
      </p>
      {hasSong ? (
        <>
          <h2 className="mt-1 truncate text-xl font-bold">{playback.song?.title}</h2>
          <p className="truncate text-sm text-slate-400">
            {playback.song?.artist}
            {playback.addedByNickname ? ` · added by ${playback.addedByNickname}` : ''}
          </p>
        </>
      ) : (
        <>
          <h2 className="mt-1 text-xl font-bold text-slate-400">Nothing yet</h2>
          <p className="text-sm text-slate-500">Paste a YouTube link to start this room.</p>
        </>
      )}
    </section>
  );
}
