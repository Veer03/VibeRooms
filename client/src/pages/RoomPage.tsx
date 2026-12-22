import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import type {
  BannedUser,
  ChatMessage,
  PlaybackState,
  QueueItem,
  Reaction,
  Report,
  RoomSettings,
  RoomState,
  SkipVoteState,
} from '@viberooms/shared';
import AddSongDialog from '../components/AddSongDialog';
import ChatPanel from '../components/ChatPanel';
import HostToolsSheet from '../components/HostToolsSheet';
import MemberList from '../components/MemberList';
import QueuePanel from '../components/QueuePanel';
import StageCard from '../components/StageCard';
import Toasts, { type Toast } from '../components/Toasts';
import Brand from '../components/ui/Brand';
import Icon from '../components/ui/Icon';
import ThemeLamp from '../components/ui/ThemeLamp';
import SegmentedControl, { type SegmentItem } from '../components/ui/SegmentedControl';
import SiteFooter from '../components/ui/SiteFooter';
import SwapIcon from '../components/ui/SwapIcon';
import TactileButton from '../components/ui/TactileButton';
import { getGuest } from '../lib/guest';
import {
  libraryArtists,
  libraryKey,
  recordPlay,
  toggleFavorite,
  useLibrary,
} from '../lib/library';
import { roomKindMeta } from '../lib/roomKind';
import { roomTagLabels } from '../lib/roomTags';
import { getSocket, type VibeSocket } from '../lib/socket';
import { medianOffset } from '../lib/sync';
import { useMediaQuery } from '../lib/useMediaQuery';
import { WAKE_HINT } from '../lib/wake';
import { useFeedback } from '../components/FeedbackProvider';

type RightTab = 'chat' | 'people';
type MobileTab = 'queue' | 'chat' | 'people';

export default function RoomPage() {
  const { roomId = '' } = useParams();
  const navigate = useNavigate();
  const guest = useRef(getGuest()).current;
  const isDesktop = useMediaQuery('(min-width: 1024px)');
  const [state, setState] = useState<RoomState | null>(null);
  const [fatalError, setFatalError] = useState<string | null>(null);
  const [chatError, setChatError] = useState<string | null>(null);
  const [joined, setJoined] = useState(false);
  const [connected, setConnected] = useState(() => getSocket().connected);
  const [clockOffsetMs, setClockOffsetMs] = useState(0);
  const [skipState, setSkipState] = useState<SkipVoteState>({ votes: 0, needed: 1 });
  const [reactions, setReactions] = useState<Reaction[]>([]);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [copied, setCopied] = useState(false);
  const [linkPulse, setLinkPulse] = useState<'success' | 'error' | null>(null);
  const linkPulseTimer = useRef<number | undefined>(undefined);
  const [reports, setReports] = useState<Report[]>([]);
  const [bans, setBans] = useState<BannedUser[]>([]);
  const [rightTab, setRightTab] = useState<RightTab>('chat');
  const [mobileTab, setMobileTab] = useState<MobileTab>('chat');
  const [addOpen, setAddOpen] = useState(false);
  const [hostOpen, setHostOpen] = useState(false);
  const toastId = useRef(0);
  /** True while this viewer is in Theater mode (the stage covers the panels). */
  const theaterActiveRef = useRef(false);
  const library = useLibrary();
  const favoriteKeys = new Set(library.favorites.map((song) => song.key));
  const tasteArtists = libraryArtists(library, 12);
  const lastRecordedSong = useRef<string | null>(null);
  const lastNotice = useRef<string | null>(null);

  const playingSong = state?.playback.song ?? null;
  const feedback = useFeedback();
  const currentTrack = playingSong
    ? `${playingSong.artist} — ${playingSong.title}`
    : null;
  useEffect(() => {
    feedback?.setRoomContext({ roomId: roomId || null, currentTrack });
    return () => feedback?.setRoomContext(null);
  }, [feedback, roomId, currentTrack]);
  useEffect(() => () => window.clearTimeout(linkPulseTimer.current), []);
  useEffect(() => {
    if (!playingSong) return;
    const marker = playingSong.id || libraryKey(playingSong.artist, playingSong.title);
    if (lastRecordedSong.current === marker) return;
    lastRecordedSong.current = marker;
    recordPlay(playingSong);
  }, [playingSong]);

  function notify(kind: Toast['kind'], text: string) {
    const id = ++toastId.current;
    // Keep the stack short: at most 3 chat pop-ups (or 3 notices), newest last.
    setToasts((prev) => [...prev.slice(kind === 'chat' ? -2 : -3), { id, kind, text }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((toast) => toast.id !== id));
    }, 4_500);
  }

  function dismissToast(id: number) {
    setToasts((prev) => prev.filter((toast) => toast.id !== id));
  }

  useEffect(() => {
    if (!roomId) return;
    const socket: VibeSocket = getSocket();
    let active = true;

    function joinRoom() {
      lastNotice.current = null;
      socket.emit(
        'room:join',
        { roomId, guestId: guest.id, guestSecret: guest.secret, nickname: guest.nickname },
        (next) => {
        if (!active) return;
        if (!next) {
          setFatalError(
            lastNotice.current ??
              'Could not join this room. It may have closed or the link is wrong.',
          );
          setJoined(false);
          return;
        }
        setFatalError(null);
        setState(next);
        setJoined(true);
        const me = next.members.find((member) => member.userId === guest.id);
        if (me?.role === 'host' || me?.role === 'mod') refreshInbox();
      });
    }

    function refreshInbox() {
      if (!active) return;
      socket.emit('mod:inbox', { roomId }, (result) => {
        if (!active || !result.ok) return;
        setReports(result.reports ?? []);
        setBans(result.bans ?? []);
      });
    }

    function onConnect() {
      if (!active) return;
      setConnected(true);
      joinRoom();
    }
    function onDisconnect() {
      if (!active) return;
      setConnected(false);
    }
    function onConnectError() {
      if (!active) return;
      setConnected(false);
    }
    function onState(next: RoomState) {
      setState(next);
    }
    function onMembers(members: RoomState['members']) {
      setState((prev) => (prev ? { ...prev, members } : prev));
    }
    function onQueue(queue: QueueItem[]) {
      setState((prev) => (prev ? { ...prev, queue } : prev));
    }
    function onPlayback(playback: PlaybackState) {
      setState((prev) => (prev ? { ...prev, playback } : prev));
      setSkipState((prev) => ({ ...prev, votes: 0 }));
    }
    function onSkipState(payload: SkipVoteState & { roomId: string }) {
      setSkipState({ votes: payload.votes, needed: payload.needed });
    }
    function onReaction(reaction: Reaction) {
      setReactions((prev) => [...prev.slice(-4), reaction]);
      window.setTimeout(() => {
        setReactions((prev) => prev.filter((r) => r.at !== reaction.at));
      }, 4_000);
    }
    function onNotice(payload: { text: string }) {
      if (payload.text === 'connected') return;
      lastNotice.current = payload.text;
      notify('info', payload.text);
    }
    function onSettingsUpdated(payload: { roomId: string; settings: RoomSettings }) {
      setState((prev) => (prev ? { ...prev, settings: payload.settings } : prev));
    }
    function onKicked(payload: { roomId: string; userId: string; reason: string }) {
      if (payload.userId !== guest.id) return;
      setJoined(false);
      const message =
        payload.reason === 'banned'
          ? 'You were banned from this room.'
          : 'You were removed from this room.';
      setFatalError(message);
      notify('error', message);
      window.setTimeout(() => navigate('/rooms'), 1_500);
    }
    function onChatMessage(message: RoomState['messages'][number]) {
      setState((prev) => {
        if (!prev) return prev;
        if (prev.messages.some((m) => m.id === message.id)) return prev;
        return { ...prev, messages: [...prev.messages, message] };
      });
      // Theater covers the side panels; surface new messages from other people
      // as toasts above it so nobody misses chat while watching.
      if (
        theaterActiveRef.current &&
        !message.system &&
        message.userId !== guest.id
      ) {
        notify('chat', `${message.nickname}: ${message.body}`);
      }
    }
    function onChatDelete(payload: { messageId: string }) {
      setState((prev) =>
        prev ? { ...prev, messages: prev.messages.filter((m) => m.id !== payload.messageId) } : prev,
      );
    }
    function onModChanged() {
      refreshInbox();
    }
    function onRoomDeleted(payload: { roomId: string }) {
      if (payload.roomId !== roomId) return;
      setJoined(false);
      navigate('/rooms');
    }

    socket.on('connect', onConnect);
    socket.on('disconnect', onDisconnect);
    socket.on('connect_error', onConnectError);
    socket.on('room:state', onState);
    socket.on('room:members', onMembers);
    socket.on('queue:update', onQueue);
    socket.on('playback:update', onPlayback);
    socket.on('playback:skipState', onSkipState);
    socket.on('reaction', onReaction);
    socket.on('chat:message', onChatMessage);
    socket.on('notice', onNotice);
    socket.on('room:settingsUpdated', onSettingsUpdated);
    socket.on('room:kicked', onKicked);
    socket.on('chat:delete', onChatDelete);
    socket.on('mod:changed', onModChanged);
    socket.on('room:deleted', onRoomDeleted);

    if (socket.connected) joinRoom();

    return () => {
      active = false;
      socket.emit('room:leave', { roomId });
      socket.off('connect', onConnect);
      socket.off('disconnect', onDisconnect);
      socket.off('connect_error', onConnectError);
      socket.off('room:state', onState);
      socket.off('room:members', onMembers);
      socket.off('queue:update', onQueue);
      socket.off('playback:update', onPlayback);
      socket.off('playback:skipState', onSkipState);
      socket.off('reaction', onReaction);
      socket.off('chat:message', onChatMessage);
      socket.off('notice', onNotice);
      socket.off('room:settingsUpdated', onSettingsUpdated);
      socket.off('room:kicked', onKicked);
      socket.off('chat:delete', onChatDelete);
      socket.off('mod:changed', onModChanged);
      socket.off('room:deleted', onRoomDeleted);
      setJoined(false);
    };
  }, [roomId, guest.id, guest.nickname]);

  // Clock sync: on mount, on socket reconnect, and when the tab wakes up.
  useEffect(() => {
    if (!roomId) return;
    const socket = getSocket();
    let cancelled = false;

    function pingOnce(): Promise<number> {
      return new Promise((resolve) => {
        let done = false;
        const timer = window.setTimeout(() => {
          if (done) return;
          done = true;
          resolve(Number.NaN);
        }, 3_000);
        socket.emit('time:ping', { t0: Date.now() }, (res) => {
          if (done) return;
          done = true;
          window.clearTimeout(timer);
          resolve(res.serverNow - Date.now());
        });
      });
    }

    async function syncClock() {
      if (!socket.connected) return;
      const samples = await Promise.all(Array.from({ length: 5 }, pingOnce));
      const valid = samples.filter((sample) => Number.isFinite(sample));
      if (cancelled || valid.length === 0) return;
      setClockOffsetMs(medianOffset(valid));
    }

    function onWake() {
      if (document.visibilityState === 'visible') void syncClock();
    }

    void syncClock();
    const clockTimer = window.setInterval(() => void syncClock(), 60_000);
    socket.on('connect', syncClock);
    document.addEventListener('visibilitychange', onWake);
    window.addEventListener('online', onWake);

    return () => {
      cancelled = true;
      window.clearInterval(clockTimer);
      socket.off('connect', syncClock);
      document.removeEventListener('visibilitychange', onWake);
      window.removeEventListener('online', onWake);
    };
  }, [roomId]);

  // Close host tools if the viewer is no longer a host/mod.
  const me = state?.members.find((member) => member.userId === guest.id);
  const isHost = me?.role === 'host';
  const isMod = isHost || me?.role === 'mod';
  useEffect(() => {
    if (!isMod) setHostOpen(false);
  }, [isMod]);

  function sendMessage(body: string) {
    getSocket().emit('chat:send', { roomId, body }, (result) => {
      setChatError(result.ok ? null : result.error ?? 'Could not send message');
    });
  }

  function addSong(link: string): Promise<{ ok: boolean; error?: string }> {
    return new Promise((resolve) => {
      getSocket().emit('queue:add', { roomId, link }, resolve);
    });
  }

  function addQuery(query: string): Promise<{ ok: boolean; error?: string }> {
    return new Promise((resolve) => {
      getSocket().emit('queue:addQuery', { roomId, query }, resolve);
    });
  }

  function vote(queueItemId: string, value: 1 | -1) {
    getSocket().emit('queue:vote', { roomId, queueItemId, value }, (result) => {
      if (!result.ok) notify('error', result.error ?? 'Could not vote');
    });
  }

  function removeSong(queueItemId: string) {
    getSocket().emit('queue:remove', { roomId, queueItemId }, (result) => {
      if (!result.ok) notify('error', result.error ?? 'Could not remove that song');
    });
  }

  function skipVote() {
    getSocket().emit('playback:skipVote', { roomId }, (result) => {
      if (!result.ok) notify('error', result.error ?? 'Could not vote to skip');
    });
  }

  function pause() {
    getSocket().emit('playback:pause', { roomId }, (result) => {
      if (!result.ok) notify('error', result.error ?? 'Could not pause');
    });
  }

  function resume() {
    getSocket().emit('playback:resume', { roomId }, (result) => {
      if (!result.ok) notify('error', result.error ?? 'Could not resume');
    });
  }

  function react(emoji: string) {
    getSocket().emit('reaction:send', { roomId, emoji });
  }

  function reportBroken(songId: string, code: number) {
    getSocket().emit('playback:broken', { roomId, songId, code });
  }

  function kick(userId: string) {
    getSocket().emit('mod:kick', { roomId, userId }, (result) => {
      if (!result.ok) notify('error', result.error ?? 'Could not remove that person');
    });
  }

  function ban(userId: string) {
    getSocket().emit('mod:ban', { roomId, userId }, (result) => {
      if (!result.ok) notify('error', result.error ?? 'Could not ban that person');
    });
  }

  function setRole(userId: string, role: 'mod' | 'member') {
    getSocket().emit('mod:role', { roomId, userId, role }, (result) => {
      if (!result.ok) notify('error', result.error ?? 'Could not change that role');
    });
  }

  function transferHost(userId: string) {
    if (!window.confirm('Make this person the host? You will become a moderator.')) return;
    getSocket().emit('mod:transferHost', { roomId, userId }, (result) => {
      if (!result.ok) notify('error', result.error ?? 'Could not transfer host');
    });
  }

  function unban(userId: string) {
    getSocket().emit('mod:unban', { roomId, userId }, (result) => {
      if (!result.ok) notify('error', result.error ?? 'Could not unban that person');
    });
  }

  function deleteMessage(messageId: string) {
    getSocket().emit('chat:delete', { roomId, messageId }, (result) => {
      if (!result.ok) notify('error', result.error ?? 'Could not delete that message');
    });
  }

  function dismissReport(reportId: string) {
    getSocket().emit('report:dismiss', { roomId, reportId }, (result) => {
      if (!result.ok) notify('error', result.error ?? 'Could not dismiss that report');
    });
  }

  function updateSettings(patch: Partial<RoomSettings>) {
    getSocket().emit('room:settings', { roomId, settings: patch }, (result) => {
      if (!result.ok) notify('error', result.error ?? 'Could not update settings');
    });
  }

  function deleteRoom() {
    getSocket().emit('room:delete', { roomId }, (result) => {
      if (!result.ok) notify('error', result.error ?? 'Could not delete this room');
    });
  }

  function reportMessage(message: ChatMessage) {
    const reason = window.prompt('Why are you reporting this message?');
    if (!reason || reason.trim().length < 3) return;
    getSocket().emit(
      'report:create',
      { roomId, targetType: 'message', targetId: message.id, reason: reason.trim() },
      (result) => {
        if (!result.ok) {
          notify('error', result.error ?? 'Could not send report');
          return;
        }
        notify('info', 'Report sent to the host');
      },
    );
  }

  async function copyLink() {
    function flash(pulse: 'success' | 'error') {
      setLinkPulse(pulse);
      window.clearTimeout(linkPulseTimer.current);
      linkPulseTimer.current = window.setTimeout(() => setLinkPulse(null), 640);
    }
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      flash('success');
      window.setTimeout(() => setCopied(false), 2_000);
    } catch {
      flash('error');
      notify('error', 'Could not copy the link. Copy it from the address bar instead.');
    }
  }

  if (!state) {
    return (
      <main className="flex min-h-dvh flex-col items-center justify-center gap-4 bg-bg px-6 text-ink">
        <Brand to="/" />
        <div className="card flex max-w-md flex-col items-center gap-3 px-6 py-7 text-center">
          {fatalError ? (
            <span className="grid h-11 w-11 place-items-center rounded-full bg-danger-soft text-danger">
              <Icon name="door" size={20} />
            </span>
          ) : (
            <span className="eq h-4 text-accent" aria-hidden="true">
              <span /><span /><span /><span />
            </span>
          )}
          {fatalError ? (
            <p className="text-sm leading-relaxed text-muted">{fatalError}</p>
          ) : (
            <>
              <p className="font-display text-lg font-semibold text-ink">
                {connected ? 'Joining the room…' : 'Waking up the server…'}
              </p>
              <p className="text-sm leading-relaxed text-muted">
                {connected
                  ? 'You’ll be in the room in a moment.'
                  : `${WAKE_HINT} You’ll join automatically when it’s ready.`}
              </p>
            </>
          )}
          <Link to="/rooms" className="btn btn-secondary btn-sm">
            Back to lobby
          </Link>
        </div>
      </main>
    );
  }

  const activeKey = `${state.playback.song?.id ?? ''}:${state.queue.map((i) => i.id).join(',')}`;
  const reactionLayer = reactions.map((reaction, index) => (
    <span
      key={`${reaction.at}-${reaction.userId}`}
      className="reaction-bubble absolute"
      style={{ left: `${26 + (index % 3) * 12}%`, bottom: `${(index % 2) * 18}%` }}
    >
      <span className="rounded-full">
        {reaction.emoji} <span className="text-xs font-medium opacity-75">{reaction.nickname}</span>
      </span>
    </span>
  ));

  const stage = (
    <StageCard
      playback={state.playback}
      clockOffsetMs={clockOffsetMs}
      isFavorite={
        state.playback.song
          ? favoriteKeys.has(libraryKey(state.playback.song.artist, state.playback.song.title))
          : false
      }
      onToggleFavorite={
        state.playback.song ? () => toggleFavorite(state.playback.song!) : undefined
      }
      canControlPlayback={isMod}
      skipState={skipState}
      onSkipVote={skipVote}
      onPause={pause}
      onResume={resume}
      onReaction={react}
      onBroken={reportBroken}
      onLocalControlBlocked={() =>
        notify(
          'info',
          isMod
            ? 'Use the room Pause button to pause for everyone'
            : 'Only hosts/mods can pause the room',
        )
      }
      onAddSong={() => setAddOpen(true)}
      roomKind={state.room.kind}
      onTheaterChange={(active) => {
        theaterActiveRef.current = active;
      }}
      reactionLayer={reactionLayer}
    />
  );

  const queuePanel = (withAdd: boolean) => (
    <QueuePanel
      queue={state.queue}
      currentUserId={guest.id}
      isHost={isMod}
      favoriteKeys={favoriteKeys}
      onVote={vote}
      onRemove={removeSong}
      onToggleFavorite={(song) => toggleFavorite(song)}
      onAdd={withAdd ? () => setAddOpen(true) : undefined}
    />
  );

  const chatPanel = (
    <ChatPanel
      messages={state.messages}
      onSend={sendMessage}
      onReport={reportMessage}
      onDelete={isMod ? deleteMessage : undefined}
      disabled={!joined}
      error={chatError}
    />
  );

  const memberList = (
    <MemberList
      members={state.members}
      currentUserId={guest.id}
      viewerRole={me?.role}
      onKick={kick}
      onBan={ban}
      onSetRole={setRole}
      onTransferHost={transferHost}
    />
  );

  const tags = roomTagLabels(state.room);
  const kindMeta = roomKindMeta(state.room.kind);
  const panelTabs: SegmentItem<RightTab>[] = [
    { id: 'chat', label: 'Chat', ariaLabel: 'Chat', icon: <Icon name="send" size={14} /> },
    {
      id: 'people',
      label: `People (${state.members.length})`,
      icon: <Icon name="users" size={14} />,
    },
  ];

  return (
    <main className="relative flex h-dvh flex-col overflow-hidden bg-bg text-ink">
      {/* Top bar */}
      <header
        className="site-header flex h-14 shrink-0 items-center gap-2 border-b border-line px-2.5 sm:gap-3 sm:px-4"
        data-scrolled="false"
      >
        <Brand to="/" compact />
        <div className="min-w-0 flex-1">
          <div className="flex min-w-0 items-center gap-2">
            <h1 className="truncate font-display text-[1.05rem] font-semibold leading-tight tracking-tight">
              {state.room.name}
            </h1>
            <span
              className="badge badge-neutral hidden shrink-0 !py-0.5 !text-[0.6rem] sm:inline-flex"
              title={`Room type: ${kindMeta.badge}`}
            >
              <Icon name={kindMeta.icon} size={11} className="text-accent" />
              {kindMeta.badge}
            </span>
            {tags.map((tag) => (
              <span key={tag} className="chip hidden !py-0.5 md:inline-flex">
                {tag}
              </span>
            ))}
          </div>
          <p className="flex items-center gap-1.5 text-[0.7rem] leading-tight text-faint">
            {joined ? (
              <span className="inline-flex items-center gap-1.5">
                <span className="live-dot !h-1.5 !w-1.5" aria-hidden="true" />
                <span>Connected</span>
              </span>
            ) : (
              <span>{connected ? 'Joining…' : 'Waking server…'}</span>
            )}
            <span aria-hidden="true">·</span>
            <span>{state.members.length} in the room</span>
          </p>
        </div>

        <div className="flex shrink-0 items-center gap-0.5 sm:gap-1.5">
          <TactileButton
            type="button"
            onClick={() => void copyLink()}
            aria-label={copied ? 'Room link copied' : 'Copy room link'}
            title="Copy room link"
            pulse={linkPulse}
            className="btn btn-secondary btn-sm !px-2.5 sm:!px-3"
          >
            <SwapIcon name="copy" activeName="check" active={copied} size={15} />
            <span className="hidden md:inline" aria-hidden="true">
              {copied ? 'Copied!' : 'Copy room link'}
            </span>
          </TactileButton>
          {isMod && (
            <TactileButton
              type="button"
              onClick={() => setHostOpen(true)}
              aria-label="Host tools"
              title="Host tools"
              className="btn btn-secondary btn-sm !px-2.5 sm:!px-3"
            >
              <Icon name="settings" size={15} />
              <span className="hidden md:inline">Host tools</span>
            </TactileButton>
          )}
          <ThemeLamp />
          <Link to="/rooms" aria-label="Leave room" title="Leave room" className="btn btn-ghost btn-sm !px-2.5">
            <Icon name="door" size={15} />
            <span className="hidden sm:inline">Leave</span>
          </Link>
        </div>
      </header>

      {!connected && (
        <div
          role="status"
          className="pointer-events-none absolute left-1/2 top-[4.25rem] z-40 flex -translate-x-1/2 items-center gap-2 rounded-full border border-[var(--warn)]/40 bg-surface px-4 py-1.5 text-xs font-medium text-[var(--warn)] shadow-[var(--shadow)]"
        >
          <span className="h-2 w-2 animate-pulse rounded-full bg-[var(--warn)]" aria-hidden="true" />
          Reconnecting… if the server went to sleep, waking it can take about 45 seconds. Playback
          and chat will resume automatically.
        </div>
      )}
      {fatalError && (
        <p
          role="alert"
          className="absolute left-1/2 top-[4.25rem] z-40 -translate-x-1/2 rounded-full border border-danger/40 bg-danger-soft px-4 py-1.5 text-xs font-medium text-danger shadow-[var(--shadow)]"
        >
          {fatalError}
        </p>
      )}

      {isDesktop ? (
        <>
          <div className="grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)_360px] gap-3 p-3 xl:grid-cols-[minmax(0,1fr)_380px]">
            {/* Stage + queue tray */}
            <div className="flex min-h-0 flex-col gap-3">
              {stage}
              <div className="h-[10rem] shrink-0">{queuePanel(true)}</div>
            </div>

            {/* Chat / People rail */}
            <aside className="flex min-h-0 flex-col overflow-hidden rounded-[1.15rem] border border-line bg-surface">
              <div className="shrink-0 border-b border-line p-1.5">
                <SegmentedControl
                  role="tablist"
                  ariaLabel="Room panel"
                  idPrefix="room-panel"
                  items={panelTabs}
                  value={rightTab}
                  onChange={setRightTab}
                  stretch
                />
              </div>
              <div
                id={`room-panel-panel-${rightTab}`}
                role="tabpanel"
                aria-labelledby={`room-panel-tab-${rightTab}`}
                className="flex min-h-0 flex-1 flex-col overflow-hidden"
              >
                {rightTab === 'chat' ? chatPanel : memberList}
              </div>
            </aside>
          </div>
          <SiteFooter compact className="shrink-0" />
        </>
      ) : (
        <>
          <div className="flex min-h-0 flex-1 flex-col gap-2 p-2">
            {stage}
            <div className="card flex min-h-0 flex-1 flex-col overflow-hidden">
              {mobileTab === 'queue' && queuePanel(true)}
              {mobileTab === 'chat' && chatPanel}
              {mobileTab === 'people' && memberList}
            </div>
          </div>
          <nav
            aria-label="Room panels"
            className="grid h-[3.6rem] shrink-0 grid-cols-3 border-t border-line bg-surface px-2 pb-[env(safe-area-inset-bottom)]"
          >
            {(
              [
                { id: 'queue', label: 'Queue', icon: 'music', badge: state.queue.length },
                { id: 'chat', label: 'Chat', icon: 'send', badge: null },
                { id: 'people', label: 'People', icon: 'users', badge: state.members.length },
              ] as const
            ).map((tab) => {
              const active = mobileTab === tab.id;
              return (
                <TactileButton
                  key={tab.id}
                  type="button"
                  onClick={() => setMobileTab(tab.id)}
                  aria-pressed={active}
                  className={`flex flex-col items-center justify-center gap-0.5 text-[0.66rem] font-semibold transition-colors ${
                    active ? 'text-accent' : 'text-faint hover:text-ink'
                  }`}
                >
                  <span className="relative">
                    <Icon name={tab.icon} size={19} />
                    {tab.badge !== null && tab.badge > 0 && (
                      <span className="absolute -right-2.5 -top-1.5 min-w-[1rem] rounded-full bg-accent px-1 text-center text-[0.56rem] font-bold leading-4 text-[var(--on-accent)]">
                        {tab.badge}
                      </span>
                    )}
                  </span>
                  {tab.label}
                </TactileButton>
              );
            })}
          </nav>
        </>
      )}

      <AddSongDialog
        open={addOpen}
        onClose={() => setAddOpen(false)}
        roomId={roomId}
        roomKind={state.room.kind}
        activeKey={activeKey}
        artists={tasteArtists}
        onAddLink={addSong}
        onAddQuery={addQuery}
        disabled={!joined}
      />

      {isMod && (
        <HostToolsSheet
          open={hostOpen}
          onClose={() => setHostOpen(false)}
          isHost={isHost}
          settings={state.settings}
          onUpdateSettings={updateSettings}
          reports={reports}
          onDismissReport={dismissReport}
          bans={bans}
          onUnban={unban}
          onDeleteRoom={deleteRoom}
        />
      )}

      <Toasts toasts={toasts} onDismiss={dismissToast} />
    </main>
  );
}
