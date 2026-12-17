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
import AddSongLink from '../components/AddSongLink';
import BanList from '../components/BanList';
import ChatPanel from '../components/ChatPanel';
import MemberList from '../components/MemberList';
import MyLibrary from '../components/MyLibrary';
import NowPlayingCard from '../components/NowPlayingCard';
import PlaybackControls from '../components/PlaybackControls';
import Player from '../components/Player';
import QueuePanel from '../components/QueuePanel';
import ReportInbox from '../components/ReportInbox';
import RoomHeader from '../components/RoomHeader';
import SettingsPanel from '../components/SettingsPanel';
import SongSearch from '../components/SongSearch';
import Suggestions from '../components/Suggestions';
import Toasts, { type Toast } from '../components/Toasts';
import { getGuest } from '../lib/guest';
import {
  libraryArtists,
  libraryKey,
  recordPlay,
  toggleFavorite,
  useLibrary,
} from '../lib/library';
import { getSocket, type VibeSocket } from '../lib/socket';
import { medianOffset } from '../lib/sync';

export default function RoomPage() {
  const { roomId = '' } = useParams();
  const navigate = useNavigate();
  const guest = useRef(getGuest()).current;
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
  const [reports, setReports] = useState<Report[]>([]);
  const [bans, setBans] = useState<BannedUser[]>([]);
  const toastId = useRef(0);
  const library = useLibrary();
  const favoriteKeys = new Set(library.favorites.map((song) => song.key));
  const tasteArtists = libraryArtists(library, 12);
  const lastRecordedSong = useRef<string | null>(null);
  const lastNotice = useRef<string | null>(null);

  const playingSong = state?.playback.song ?? null;
  useEffect(() => {
    if (!playingSong) return;
    const marker = playingSong.id || libraryKey(playingSong.artist, playingSong.title);
    if (lastRecordedSong.current === marker) return;
    lastRecordedSong.current = marker;
    recordPlay(playingSong);
  }, [playingSong]);

  function notify(kind: Toast['kind'], text: string) {
    const id = ++toastId.current;
    setToasts((prev) => [...prev.slice(-3), { id, kind, text }]);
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
      socket.emit('room:join', { roomId, guestId: guest.id, nickname: guest.nickname }, (next) => {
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
      window.setTimeout(() => navigate('/'), 1_500);
    }
    function onChatMessage(message: RoomState['messages'][number]) {
      setState((prev) => {
        if (!prev) return prev;
        if (prev.messages.some((m) => m.id === message.id)) return prev;
        return { ...prev, messages: [...prev.messages, message] };
      });
    }
    function onChatDelete(payload: { messageId: string }) {
      setState((prev) =>
        prev ? { ...prev, messages: prev.messages.filter((m) => m.id !== payload.messageId) } : prev,
      );
    }
    function onModChanged() {
      refreshInbox();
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
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2_000);
    } catch {
      notify('error', 'Could not copy the link. Copy it from the address bar instead.');
    }
  }

  if (!state) {
    return (
      <main className="flex min-h-screen flex-col items-center justify-center gap-3 bg-slate-950 text-slate-100">
        <p className="max-w-md px-6 text-center text-slate-400">
          {fatalError ?? 'Joining room…'}
        </p>
        <Link to="/" className="text-sm text-indigo-400 hover:underline">
          Back to lobby
        </Link>
      </main>
    );
  }

  const me = state.members.find((member) => member.userId === guest.id);
  const isHost = me?.role === 'host';
  const isMod = isHost || me?.role === 'mod';

  return (
    <main className="min-h-screen bg-slate-950 px-3 py-4 text-slate-100 sm:px-6 sm:py-6">
      <div className="mx-auto max-w-6xl space-y-4">
        <RoomHeader room={state.room} joined={joined} />
        {!connected && (
          <div
            role="status"
            className="flex items-center gap-2 rounded-lg border border-amber-900 bg-amber-950/40 px-4 py-2 text-sm text-amber-300"
          >
            <span className="h-2 w-2 animate-pulse rounded-full bg-amber-400" aria-hidden="true" />
            Reconnecting… playback and chat will resume automatically.
          </div>
        )}
        {fatalError && (
          <p className="rounded-lg border border-rose-900 bg-rose-950/40 px-4 py-2 text-sm text-rose-300">
            {fatalError}
          </p>
        )}

        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
          <div className="space-y-4">
            <NowPlayingCard
              playback={state.playback}
              isFavorite={
                state.playback.song
                  ? favoriteKeys.has(
                      libraryKey(state.playback.song.artist, state.playback.song.title),
                    )
                  : false
              }
              onToggleFavorite={
                state.playback.song ? () => toggleFavorite(state.playback.song!) : undefined
              }
            />
            <Player
              playback={state.playback}
              clockOffsetMs={clockOffsetMs}
              onBroken={reportBroken}
              onLocalControlBlocked={() =>
                notify(
                  'info',
                  isMod
                    ? 'Use the room Pause button to pause for everyone'
                    : 'Only hosts/mods can pause the room',
                )
              }
            />
            <PlaybackControls
              playback={state.playback}
              skipState={skipState}
              canControlPlayback={isMod}
              onSkipVote={skipVote}
              onPause={pause}
              onResume={resume}
              onReaction={react}
            />
            <Suggestions
              roomId={roomId}
              activeKey={`${state.playback.song?.id ?? ''}:${state.queue.map((i) => i.id).join(',')}`}
              artists={tasteArtists}
              onAdd={addQuery}
              disabled={!joined}
            />
            <SongSearch onAdd={addSong} disabled={!joined} />
            <AddSongLink onAdd={addSong} disabled={!joined} />
            <QueuePanel
              queue={state.queue}
              currentUserId={guest.id}
              isHost={isMod}
              favoriteKeys={favoriteKeys}
              onVote={vote}
              onRemove={removeSong}
              onToggleFavorite={(song) => toggleFavorite(song)}
            />
          </div>

          <div className="space-y-4">
            <div className="relative flex h-[360px] sm:h-[420px]">
              <ChatPanel
                messages={state.messages}
                onSend={sendMessage}
                onReport={reportMessage}
                onDelete={isMod ? deleteMessage : undefined}
                disabled={!joined}
                error={chatError}
              />
              <div className="pointer-events-none absolute bottom-16 right-3 flex flex-col items-end gap-1">
                {reactions.map((reaction) => (
                  <span
                    key={`${reaction.at}-${reaction.userId}`}
                    className="rounded-full bg-slate-800/90 px-2 py-1 text-sm text-slate-100 shadow"
                  >
                    {reaction.emoji} <span className="text-xs text-slate-400">{reaction.nickname}</span>
                  </span>
                ))}
              </div>
            </div>
            <MemberList
              members={state.members}
              currentUserId={guest.id}
              viewerRole={me?.role}
              onKick={kick}
              onBan={ban}
              onSetRole={setRole}
              onTransferHost={transferHost}
            />
            {isMod && <ReportInbox reports={reports} onDismiss={dismissReport} />}
            {isHost && <BanList bans={bans} onUnban={unban} />}
            <MyLibrary onAdd={addQuery} disabled={!joined} />
            {isHost && <SettingsPanel settings={state.settings} onUpdate={updateSettings} />}
            <section className="rounded-xl border border-slate-800 bg-slate-900 p-4 text-sm text-slate-400">
              <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-400">Invite</h2>
              <p className="mt-2 text-xs text-slate-500">Share this room link with friends.</p>
              <button
                onClick={() => void copyLink()}
                aria-label={copied ? 'Room link copied' : 'Copy room link'}
                className="mt-3 w-full rounded-lg border border-slate-700 px-3 py-2 text-xs hover:border-slate-500"
              >
                {copied ? 'Copied!' : 'Copy room link'}
              </button>
            </section>
          </div>
        </div>
      </div>
      <Toasts toasts={toasts} onDismiss={dismissToast} />
    </main>
  );
}
