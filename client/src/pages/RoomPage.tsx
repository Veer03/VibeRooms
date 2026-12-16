import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import type {
  ChatMessage,
  PlaybackState,
  QueueItem,
  Reaction,
  RoomSettings,
  RoomState,
  SkipVoteState,
} from '@viberooms/shared';
import AddSongLink from '../components/AddSongLink';
import ChatPanel from '../components/ChatPanel';
import MemberList from '../components/MemberList';
import NowPlayingCard from '../components/NowPlayingCard';
import PlaybackControls from '../components/PlaybackControls';
import Player from '../components/Player';
import QueuePanel from '../components/QueuePanel';
import RoomHeader from '../components/RoomHeader';
import SettingsPanel from '../components/SettingsPanel';
import SongSearch from '../components/SongSearch';
import Suggestions from '../components/Suggestions';
import { getGuest } from '../lib/guest';
import { getSocket, type VibeSocket } from '../lib/socket';
import { medianOffset } from '../lib/sync';

export default function RoomPage() {
  const { roomId = '' } = useParams();
  const navigate = useNavigate();
  const guest = useRef(getGuest()).current;
  const [state, setState] = useState<RoomState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [chatError, setChatError] = useState<string | null>(null);
  const [joined, setJoined] = useState(false);
  const [clockOffsetMs, setClockOffsetMs] = useState(0);
  const [skipState, setSkipState] = useState<SkipVoteState>({ votes: 0, needed: 1 });
  const [reactions, setReactions] = useState<Reaction[]>([]);

  useEffect(() => {
    if (!roomId) return;
    const socket: VibeSocket = getSocket();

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
      if (payload.text !== 'connected') setError(payload.text);
    }
    function onSettingsUpdated(payload: { roomId: string; settings: RoomSettings }) {
      setState((prev) => (prev ? { ...prev, settings: payload.settings } : prev));
    }
    function onKicked(payload: { roomId: string; userId: string; reason: string }) {
      if (payload.userId !== guest.id) return;
      setJoined(false);
      setError(
        payload.reason === 'banned'
          ? 'You were banned from this room.'
          : 'You were removed from this room.',
      );
      window.setTimeout(() => navigate('/'), 1_500);
    }
    function onChatMessage(message: RoomState['messages'][number]) {
      setState((prev) => {
        if (!prev) return prev;
        if (prev.messages.some((m) => m.id === message.id)) return prev;
        return { ...prev, messages: [...prev.messages, message] };
      });
    }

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

    socket.emit('room:join', { roomId, guestId: guest.id, nickname: guest.nickname }, (next) => {
      if (!next) {
        setError('Could not join this room. It may have closed or the link is wrong.');
        return;
      }
      setState(next);
      setJoined(true);
    });

    async function syncClock() {
      const samples = await Promise.all(
        Array.from({ length: 5 }, () =>
          new Promise<number>((resolve) => {
            socket.emit('time:ping', { t0: Date.now() }, (res) => resolve(res.serverNow - Date.now()));
          }),
        ),
      );
      setClockOffsetMs(medianOffset(samples));
    }

    void syncClock();
    const clockTimer = window.setInterval(() => void syncClock(), 60_000);

    return () => {
      window.clearInterval(clockTimer);
      socket.emit('room:leave', { roomId });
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
      setJoined(false);
    };
  }, [roomId, guest.id, guest.nickname]);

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
      if (!result.ok) setError(result.error ?? 'Could not vote');
    });
  }

  function removeSong(queueItemId: string) {
    getSocket().emit('queue:remove', { roomId, queueItemId }, (result) => {
      if (!result.ok) setError(result.error ?? 'Could not remove that song');
    });
  }

  function skipVote() {
    getSocket().emit('playback:skipVote', { roomId }, (result) => {
      if (!result.ok) setError(result.error ?? 'Could not vote to skip');
    });
  }

  function pause() {
    getSocket().emit('playback:pause', { roomId }, (result) => {
      if (!result.ok) setError(result.error ?? 'Could not pause');
    });
  }

  function resume() {
    getSocket().emit('playback:resume', { roomId }, (result) => {
      if (!result.ok) setError(result.error ?? 'Could not resume');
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
      if (!result.ok) setError(result.error ?? 'Could not remove that person');
    });
  }

  function ban(userId: string) {
    getSocket().emit('mod:ban', { roomId, userId }, (result) => {
      if (!result.ok) setError(result.error ?? 'Could not ban that person');
    });
  }

  function updateSettings(patch: Partial<RoomSettings>) {
    getSocket().emit('room:settings', { roomId, settings: patch }, (result) => {
      if (!result.ok) setError(result.error ?? 'Could not update settings');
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
          setError(result.error ?? 'Could not send report');
          return;
        }
        setInfo('Report sent to the host');
        window.setTimeout(() => setInfo(null), 3_000);
      },
    );
  }

  if (!state) {
    return (
      <main className="flex min-h-screen flex-col items-center justify-center gap-3 bg-slate-950 text-slate-100">
        <p className="text-slate-400">{error ?? 'Joining room…'}</p>
        <Link to="/" className="text-sm text-indigo-400 hover:underline">
          Back to lobby
        </Link>
      </main>
    );
  }

  const me = state.members.find((member) => member.userId === guest.id);
  const isHost = me?.role === 'host';

  return (
    <main className="min-h-screen bg-slate-950 px-4 py-6 text-slate-100 sm:px-6">
      <div className="mx-auto max-w-6xl space-y-4">
        <RoomHeader room={state.room} joined={joined} />
        {error && (
          <p className="rounded-lg border border-amber-900 bg-amber-950/40 px-4 py-2 text-sm text-amber-300">
            {error}
          </p>
        )}
        {info && (
          <p className="rounded-lg border border-emerald-900 bg-emerald-950/40 px-4 py-2 text-sm text-emerald-300">
            {info}
          </p>
        )}

        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
          <div className="space-y-4">
            <NowPlayingCard playback={state.playback} />
            <Player playback={state.playback} clockOffsetMs={clockOffsetMs} onBroken={reportBroken} />
            <PlaybackControls
              playback={state.playback}
              skipState={skipState}
              isHost={isHost}
              onSkipVote={skipVote}
              onPause={pause}
              onResume={resume}
              onReaction={react}
            />
            <Suggestions
              roomId={roomId}
              activeKey={`${state.playback.song?.id ?? ''}:${state.queue.map((i) => i.id).join(',')}`}
              onAdd={addQuery}
              disabled={!joined}
            />
            <SongSearch onAdd={addSong} disabled={!joined} />
            <AddSongLink onAdd={addSong} disabled={!joined} />
            <QueuePanel
              queue={state.queue}
              currentUserId={guest.id}
              isHost={isHost}
              onVote={vote}
              onRemove={removeSong}
            />
          </div>

          <div className="space-y-4">
            <div className="relative flex h-[420px]">
              <ChatPanel
                messages={state.messages}
                onSend={sendMessage}
                onReport={reportMessage}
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
              isHost={isHost}
              onKick={kick}
              onBan={ban}
            />
            {isHost && <SettingsPanel settings={state.settings} onUpdate={updateSettings} />}
            <section className="rounded-xl border border-slate-800 bg-slate-900 p-4 text-sm text-slate-400">
              <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-400">Invite</h2>
              <p className="mt-2 text-xs text-slate-500">Share this room link with friends.</p>
              <button
                onClick={() => void navigator.clipboard?.writeText(window.location.href)}
                className="mt-3 w-full rounded-lg border border-slate-700 px-3 py-2 text-xs hover:border-slate-500"
              >
                Copy room link
              </button>
            </section>
          </div>
        </div>
      </div>
    </main>
  );
}
