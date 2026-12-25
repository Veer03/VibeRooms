import { useEffect, useState, type ReactNode } from 'react';
import type { LocalFileState, PlaybackState, RoomKind } from '@viberooms/shared';
import { roomKindMeta } from '../lib/roomKind';
import { sourceLabel } from '../lib/sources';
import Icon from './ui/Icon';
import EqBars from './ui/EqBars';
import SwapIcon from './ui/SwapIcon';
import TactileButton from './ui/TactileButton';
import Player from './Player';
import ScreenShareStage from './ScreenShareStage';

type Props = {
  playback: PlaybackState;
  clockOffsetMs: number;
  isFavorite?: boolean;
  onToggleFavorite?: () => void;
  canControlPlayback: boolean;
  skipState: { votes: number; needed: number };
  onSkipVote: () => void;
  onPause: () => void;
  onResume: () => void;
  onReaction: (emoji: string) => void;
  onBroken: (songId: string, code: number) => void;
  onLocalControlBlocked: () => void;
  onAddSong: () => void;
  /** Room type decides whether the player opens in music or video mode. */
  roomKind?: RoomKind;
  /** Reports Theater mode entering/leaving so chat messages can pop up over it. */
  onTheaterChange?: (active: boolean) => void;
  reactionLayer?: ReactNode;
  /** When someone shares a screen, it takes over the Stage. */
  screenShare?: {
    presenterName: string;
    stream: MediaStream | null;
    isLocal: boolean;
    hasAudio: boolean;
  } | null;
  /** Active P2P local video; it replaces the queue player while it runs. */
  localFile?: LocalFileState | null;
  localFileStage?: ReactNode;
  /** Host/mod entry point for picking a local video file. */
  onPickLocalFile?: () => void;
  /** Mic/camera/share toggles folded into the stage header on desktop. */
  mediaControls?: ReactNode;
};

const REACTIONS = ['🔥', '❤️', '😂', '🎉', '👏'];

function formatTime(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const minutes = Math.floor(total / 60);
  const seconds = total % 60;
  return `${minutes}:${String(seconds).padStart(2, '0')}`;
}

export default function StageCard({
  playback,
  clockOffsetMs,
  isFavorite,
  onToggleFavorite,
  canControlPlayback,
  skipState,
  onSkipVote,
  onPause,
  onResume,
  onReaction,
  onBroken,
  onLocalControlBlocked,
  onAddSong,
  roomKind,
  onTheaterChange,
  reactionLayer,
  screenShare,
  localFile,
  localFileStage,
  onPickLocalFile,
  mediaControls,
}: Props) {
  const kindMeta = roomKindMeta(roomKind);
  const hasSong = Boolean(playback.song);
  const idle = playback.status === 'idle' || !hasSong;
  const paused = playback.status === 'paused';
  const statusLabel = paused ? 'Paused' : 'Now playing';
  const localFileActive = Boolean(localFile && localFileStage);
  const emptyIdle = idle && !screenShare && !localFileActive;
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (idle || paused) return;
    setNow(Date.now());
    const timer = window.setInterval(() => setNow(Date.now()), 1_000);
    return () => window.clearInterval(timer);
  }, [idle, paused, playback.startedAtServerMs]);

  const durationMs = playback.source?.durationMs ?? 0;
  const positionMs = paused
    ? playback.pausedPositionMs ?? 0
    : playback.startedAtServerMs != null
      ? Math.max(0, now + clockOffsetMs - playback.startedAtServerMs)
      : 0;
  const progress = durationMs > 0 ? Math.min(1, Math.max(0, positionMs / durationMs)) : 0;

  return (
    <section
      className="stage-card card relative flex min-h-0 flex-col overflow-hidden p-3 sm:p-4 lg:flex-1"
      data-sharing={screenShare && !localFileActive ? 'true' : undefined}
    >
      {/* Header: title/status only once something is on stage, but available
          media controls stay reachable even in a quiet room. */}
      <div className="flex items-start justify-between gap-3">
        {!emptyIdle && (
          <div className="min-w-0">
            {localFile ? (
              <>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="live-dot !h-1.5 !w-1.5" aria-hidden="true" />
                    <span className="text-[0.66rem] font-bold uppercase tracking-[0.14em] text-live">
                      Local video
                    </span>
                  </span>
                  <span className="badge badge-neutral">P2P · no upload</span>
                  <span className="hidden truncate text-[0.7rem] text-faint sm:inline">
                    from {localFile.ownerNickname}
                  </span>
                </div>
                <h2 className="mt-1.5 truncate font-display text-[clamp(1.2rem,2vw,1.65rem)] font-semibold leading-tight tracking-tight">
                  {localFile.title}
                </h2>
                <p className="mt-0.5 truncate text-sm text-muted">
                  Streaming from {localFile.ownerNickname}’s device · up to {localFile.maxViewers}{' '}
                  viewers
                </p>
              </>
            ) : hasSong ? (
              <>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1.5">
                    {paused ? (
                      <span className="grid h-3.5 w-3.5 place-items-center text-faint" aria-hidden="true">
                        <Icon name="pause" size={11} />
                      </span>
                    ) : (
                      <EqBars playing className="text-live" />
                    )}
                    <span
                      className={`text-[0.66rem] font-bold uppercase tracking-[0.14em] ${
                        paused ? 'text-faint' : 'text-live'
                      }`}
                    >
                      {statusLabel}
                    </span>
                  </span>
                  {playback.source && (
                    <span className="badge badge-neutral">{sourceLabel(playback.source.source)}</span>
                  )}
                  {playback.addedByNickname && (
                    <span className="hidden truncate text-[0.7rem] text-faint sm:inline">
                      added by {playback.addedByNickname}
                    </span>
                  )}
                </div>
                <h2 className="mt-1.5 truncate font-display text-[clamp(1.2rem,2vw,1.65rem)] font-semibold leading-tight tracking-tight">
                  {playback.song?.title}
                </h2>
                <p className="mt-0.5 truncate text-sm text-muted">{playback.song?.artist}</p>
              </>
            ) : null}
          </div>
        )}

        <div className="ml-auto flex shrink-0 items-center gap-1.5">
          {mediaControls}
          {hasSong && !localFile && onToggleFavorite && (
            <TactileButton
              type="button"
              onClick={onToggleFavorite}
              aria-pressed={isFavorite}
              aria-label={
                isFavorite
                  ? 'Remove what is playing from favorites'
                  : 'Save what is playing to favorites'
              }
              title={isFavorite ? 'Remove from favorites' : 'Save to favorites'}
              className={`btn btn-ghost btn-icon rounded-full ${
                isFavorite ? '!text-[var(--favorite)]' : ''
              }`}
            >
              <SwapIcon name="star" active={Boolean(isFavorite)} size={19} />
            </TactileButton>
          )}
        </div>
      </div>

      {/* Stage */}
      <div
        className={`stage-viewport mt-3 flex min-h-0 flex-1 items-center justify-center overflow-hidden rounded-[1.1rem] max-lg:flex-none ${
          emptyIdle ? 'max-lg:h-auto max-lg:min-h-[212px]' : 'max-lg:h-[212px]'
        }`}
      >
        {localFileStage ? (
          localFileStage
        ) : idle && !screenShare ? (
          <div className="flex h-full min-h-[13rem] w-full flex-col items-center justify-center gap-3 rounded-[1.1rem] border border-dashed border-line-strong/60 bg-surface-2/60 px-4 py-6 text-center sm:gap-4 sm:px-5 sm:py-8">
            <div className="relative" aria-hidden="true">
              <div className="grid h-14 w-14 place-items-center rounded-2xl bg-accent-soft text-accent shadow-inner sm:h-16 sm:w-16">
                <Icon name={kindMeta.icon} size={28} />
              </div>
              <span className="live-dot absolute -right-1 -top-1" />
            </div>
            <div>
              <p className="font-display text-xl font-semibold tracking-tight">Start the room</p>
              <p className="mx-auto mt-1 max-w-sm text-sm text-muted">
                Add a song or video and everyone experiences it together.
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-2">
              <TactileButton type="button" onClick={onAddSong} className="btn btn-primary">
                <Icon name="plus" size={16} />
                Add to queue
              </TactileButton>
              {onPickLocalFile && (
                <TactileButton
                  type="button"
                  onClick={onPickLocalFile}
                  className="btn btn-secondary"
                  title="Hosts and mods can stream a video from their device over P2P"
                >
                  <Icon name="video" size={16} />
                  Play local file
                </TactileButton>
              )}
            </div>
          </div>
        ) : !idle ? (
          <div className="stage-frame max-lg:!w-full max-lg:!max-h-none max-lg:min-h-[212px]">
            <Player
              playback={playback}
              clockOffsetMs={clockOffsetMs}
              onBroken={onBroken}
              onLocalControlBlocked={onLocalControlBlocked}
              initialMode={kindMeta.playerMode}
              onTheaterChange={onTheaterChange}
              canControlPlayback={canControlPlayback}
              skipState={skipState}
              onPause={onPause}
              onResume={onResume}
              onSkipVote={onSkipVote}
              onAddSong={onAddSong}
            />
          </div>
        ) : null}

        {screenShare && !localFileStage && (
          <ScreenShareStage
            presenterName={screenShare.presenterName}
            stream={screenShare.stream}
            isLocal={screenShare.isLocal}
            hasAudio={screenShare.hasAudio}
          />
        )}
      </div>

      {/* Progress + controls */}
      {!idle && !localFileActive && (
        <div className="mt-2.5 flex items-center gap-3">
          <span className="w-9 shrink-0 text-right font-mono text-[0.66rem] text-faint">
            {formatTime(positionMs)}
          </span>
          <div
            className="h-1.5 flex-1 overflow-hidden rounded-full bg-surface-2"
            role="progressbar"
            aria-label="Playback progress"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(progress * 100)}
          >
            <div
              className="h-full rounded-full bg-accent transition-[width] duration-1000 ease-linear"
              style={{ width: `${progress * 100}%` }}
            />
          </div>
          <span className="w-9 shrink-0 font-mono text-[0.66rem] text-faint">
            {durationMs > 0 ? formatTime(durationMs) : '--:--'}
          </span>
        </div>
      )}

      {!emptyIdle && (
        <div className="mt-2.5 flex flex-wrap items-center gap-2">
          {hasSong && !localFileActive ? (
          <>
            {canControlPlayback && (
              <>
                {playingNow(playback) ? (
                  <TactileButton
                    type="button"
                    onClick={onPause}
                    aria-label="Pause"
                    title="Pause for everyone"
                    className="btn btn-primary btn-icon !h-10 !w-10"
                  >
                    <Icon name="pause" size={17} />
                  </TactileButton>
                ) : (
                  <TactileButton
                    type="button"
                    onClick={onResume}
                    disabled={paused === false}
                    aria-label="Resume"
                    title="Resume for everyone"
                    className="btn btn-primary btn-icon !h-10 !w-10"
                  >
                    <Icon name="play" size={17} className="translate-x-[1px]" />
                  </TactileButton>
                )}
              </>
            )}
            <TactileButton type="button" onClick={onSkipVote} className="btn btn-secondary btn-sm">
              Skip ({skipState.votes}/{skipState.needed})
            </TactileButton>
            <TactileButton type="button" onClick={onAddSong} className="btn btn-secondary btn-sm">
              <Icon name="plus" size={14} />
              Add to queue
            </TactileButton>
            {onPickLocalFile && (
              <TactileButton
                type="button"
                onClick={onPickLocalFile}
                className="btn btn-secondary btn-sm"
                title="Hosts and mods can stream a video from their device over P2P"
              >
                <Icon name="video" size={14} />
                Play local file
              </TactileButton>
            )}
          </>
        ) : null}
          {localFileActive && (
            <span className="text-[0.7rem] text-faint">
              Queue paused while the local video plays. It stays paused until the host resumes it.
            </span>
          )}

          <div className="ml-auto flex items-center gap-0.5">
            {REACTIONS.map((emoji) => (
              <TactileButton
                key={emoji}
                type="button"
                onClick={() => onReaction(emoji)}
                aria-label={`React ${emoji}`}
                className="grid h-9 w-9 place-items-center rounded-full text-[1.05rem] transition-transform duration-150 hover:scale-125 hover:bg-surface-2 active:scale-95 sm:h-8 sm:w-8"
              >
                {emoji}
              </TactileButton>
            ))}
          </div>
        </div>
      )}

      {/* Floating reactions — kept to the strip below the stage so they never
          cover the embedded player or its native controls. */}
      {reactionLayer && !emptyIdle && (
        <div
          className="pointer-events-none absolute inset-x-0 bottom-0 z-30 h-20 overflow-hidden sm:h-24"
          aria-live="polite"
        >
          {reactionLayer}
        </div>
      )}
    </section>
  );
}

function playingNow(playback: PlaybackState): boolean {
  return playback.status === 'playing';
}
