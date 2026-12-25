import { useCallback, useEffect, useRef, useState, type ChangeEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import type {
  BannedUser,
  ChatMessage,
  LocalFileControl,
  LocalFileQuality,
  LocalFileState,
  MediaPermissions,
  MediaState,
  NetflixCodeResult,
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
import LocalFileStage from '../components/LocalFileStage';
import MediaAudioSinks from '../components/MediaAudioSinks';
import MediaBar from '../components/MediaBar';
import MemberList from '../components/MemberList';
import NetflixNightDialog from '../components/NetflixNightDialog';
import PresenceRail from '../components/PresenceRail';
import QueuePanel from '../components/QueuePanel';
import StageCard from '../components/StageCard';
import Toasts, { type Toast } from '../components/Toasts';
import Brand from '../components/ui/Brand';
import Icon from '../components/ui/Icon';
import ThemeLamp from '../components/ui/ThemeLamp';
import SegmentedControl, { type SegmentItem } from '../components/ui/SegmentedControl';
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
import { useRoomMedia } from '../lib/useRoomMedia';
import { WAKE_HINT } from '../lib/wake';
import { useFeedback } from '../components/FeedbackProvider';

type RightTab = 'chat' | 'people';
type MobileTab = 'queue' | 'chat' | 'people';
type FileControlEnvelope = { seq: number; control: LocalFileControl };

const CAMERAS_PREF_KEY = 'viberooms.camerasHidden';
const QUEUE_PREF_KEY = 'viberooms.queueCollapsed';

const NO_MEMBERS: RoomState['members'] = [];
const NO_MEDIA: MediaState[] = [];

/** Read a picked local video's duration without uploading or playing it. */
function probeVideoDuration(url: string): Promise<number> {
  return new Promise((resolve) => {
    const probe = document.createElement('video');
    probe.preload = 'metadata';
    probe.muted = true;
    let settled = false;
    let timer: number | undefined;
    const finish = (value: number) => {
      if (settled) return;
      settled = true;
      if (timer !== undefined) window.clearTimeout(timer);
      probe.removeAttribute('src');
      try {
        probe.load();
      } catch {
        // Ignore cleanup errors from the detached probe element.
      }
      resolve(value);
    };
    timer = window.setTimeout(() => finish(0), 5_000);
    probe.onloadedmetadata = () => {
      const duration = probe.duration;
      finish(Number.isFinite(duration) && duration > 0 ? Math.round(duration * 1000) : 0);
    };
    probe.onerror = () => finish(-1);
    probe.src = url;
  });
}

function readBoolPref(key: string): boolean | null {
  try {
    const raw = window.localStorage.getItem(key);
    return raw === null ? null : raw === '1';
  } catch {
    return null;
  }
}

function writeBoolPref(key: string, value: boolean) {
  try {
    window.localStorage.setItem(key, value ? '1' : '0');
  } catch {
    // Storage can be unavailable in private browsing; the toggle still works.
  }
}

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
  const [localFileUrl, setLocalFileUrl] = useState<string | null>(null);
  const localFileUrlRef = useRef<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [fileControl, setFileControl] = useState<FileControlEnvelope | null>(null);
  const fileControlSeq = useRef(0);
  const [fileQuality, setFileQuality] = useState<LocalFileQuality>('auto');
  const [reports, setReports] = useState<Report[]>([]);
  const [bans, setBans] = useState<BannedUser[]>([]);
  const [rightTab, setRightTab] = useState<RightTab>('chat');
  const [mobileTab, setMobileTab] = useState<MobileTab>('chat');
  const [addOpen, setAddOpen] = useState(false);
  const [hostOpen, setHostOpen] = useState(false);
  const [netflixOpen, setNetflixOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const mobileMenuRef = useRef<HTMLDivElement>(null);
  const [camerasHidden, setCamerasHidden] = useState(
    () => readBoolPref(CAMERAS_PREF_KEY) ?? false,
  );
  const [queueCollapsedPref, setQueueCollapsedPref] = useState<boolean | null>(() =>
    readBoolPref(QUEUE_PREF_KEY),
  );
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
    function onMediaState(payload: { roomId: string; media: MediaState[] }) {
      if (payload.roomId !== roomId) return;
      setState((prev) => (prev ? { ...prev, media: payload.media } : prev));
    }
    function onFileState(payload: { roomId: string; file: LocalFileState | null }) {
      if (payload.roomId !== roomId) return;
      setState((prev) => (prev ? { ...prev, localFile: payload.file } : prev));
      if (!payload.file) setFileControl(null);
    }
    function onFileControl(payload: { roomId: string; control: LocalFileControl }) {
      if (payload.roomId !== roomId) return;
      fileControlSeq.current += 1;
      setFileControl({ seq: fileControlSeq.current, control: payload.control });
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
    socket.on('media:state', onMediaState);
    socket.on('file:state', onFileState);
    socket.on('file:control', onFileControl);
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
      socket.off('media:state', onMediaState);
      socket.off('file:state', onFileState);
      socket.off('file:control', onFileControl);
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
  const isPrivate = Boolean(state && !state.room.isPublic);
  const mediaPermissions: MediaPermissions = {
    voice:
      Boolean(me) &&
      (state?.settings.voiceAccess === 'everyone' ||
        (state?.settings.voiceAccess === 'host' && isHost)),
    camera: Boolean(me) && isPrivate && state?.settings.cameraAccess === 'everyone',
    screen:
      Boolean(me) &&
      isPrivate &&
      (state?.settings.screenShareAccess === 'everyone' ||
        (state?.settings.screenShareAccess === 'host' && isHost)),
    file: Boolean(me) && isMod,
  };
  const media = useRoomMedia({
    socket: getSocket(),
    roomId,
    guestId: guest.id,
    joined,
    connected,
    members: state?.members ?? NO_MEMBERS,
    mediaStates: state?.media ?? NO_MEDIA,
    permissions: mediaPermissions,
    notify,
  });
  const mediaStates = state?.media ?? NO_MEDIA;
  const anyVoiceActive = mediaStates.some((entry) => entry.voice);
  const screenSharer =
    state?.members.find((member) => media.activeFlags[member.userId]?.screen) ?? null;
  const activeLocalFile = state?.localFile ?? null;
  const activeLocalFileOwner = activeLocalFile?.ownerId ?? null;
  const localFileRemoteStream =
    activeLocalFile && activeLocalFileOwner && activeLocalFileOwner !== guest.id
      ? media.localStreams[activeLocalFileOwner]?.file ?? null
      : null;
  const localFileViewerAllowed = Boolean(
    activeLocalFile &&
      state &&
      (activeLocalFile.ownerId === guest.id ||
        state.members
          .filter((member) => member.userId !== activeLocalFile.ownerId)
          .slice(0, activeLocalFile.maxViewers)
          .some((member) => member.userId === guest.id)),
  );
  const { stopFileStream: stopMediaFileStream, setFileQuality: applyMediaFileQuality } = media;

  // Release the owner's object URL (and captured stream) once the P2P file ends
  // or another host/mod takes the stage.
  useEffect(() => {
    if (localFileUrlRef.current && activeLocalFileOwner !== guest.id) {
      URL.revokeObjectURL(localFileUrlRef.current);
      localFileUrlRef.current = null;
      setLocalFileUrl(null);
      stopMediaFileStream();
    }
    if (!activeLocalFileOwner) {
      setFileControl(null);
      setFileQuality('auto');
      applyMediaFileQuality('auto');
    }
  }, [activeLocalFileOwner, guest.id, stopMediaFileStream, applyMediaFileQuality]);

  useEffect(
    () => () => {
      if (localFileUrlRef.current) {
        URL.revokeObjectURL(localFileUrlRef.current);
        localFileUrlRef.current = null;
      }
    },
    [],
  );

  useEffect(() => {
    if (!isMod) setHostOpen(false);
  }, [isMod]);

  useEffect(() => {
    if (!joined || !isPrivate) setNetflixOpen(false);
  }, [joined, isPrivate]);

  useEffect(() => {
    if (!mobileMenuOpen) return;
    const container = mobileMenuRef.current;
    const trigger = container?.querySelector<HTMLButtonElement>('[aria-label="Room menu"]');
    const menuItems = () => [
      ...(container?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? []),
    ];
    const focusFrame = window.requestAnimationFrame(() => menuItems()[0]?.focus());

    function onPointerDown(event: PointerEvent) {
      if (event.target instanceof Node && container?.contains(event.target)) return;
      setMobileMenuOpen(false);
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setMobileMenuOpen(false);
        trigger?.focus();
        return;
      }
      const items = menuItems();
      if (items.length === 0) return;
      const current = items.indexOf(document.activeElement as HTMLElement);
      let next = -1;
      if (event.key === 'ArrowDown') next = current < 0 ? 0 : (current + 1) % items.length;
      else if (event.key === 'ArrowUp') next = current <= 0 ? items.length - 1 : current - 1;
      else if (event.key === 'Home') next = 0;
      else if (event.key === 'End') next = items.length - 1;
      if (next >= 0) {
        event.preventDefault();
        items[next]?.focus();
      }
    }
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      window.cancelAnimationFrame(focusFrame);
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [mobileMenuOpen]);

  const requestNetflixCode = useCallback(
    (targetRoomId: string) =>
      new Promise<NetflixCodeResult>((resolve) => {
        let done = false;
        let timer = 0;
        const finish = (result: NetflixCodeResult) => {
          if (done) return;
          done = true;
          window.clearTimeout(timer);
          resolve(result);
        };
        timer = window.setTimeout(
          () => finish({ ok: false, error: 'The server did not respond. Try again.' }),
          10_000,
        );
        getSocket().emit('netflix:code', { roomId: targetRoomId }, finish);
      }),
    [],
  );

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

  function muteAllMics() {
    getSocket().emit('media:muteAll', { roomId }, (result) => {
      if (!result.ok) notify('error', result.error ?? 'Could not mute everyone');
    });
  }

  function sendFileSync(positionMs: number, status: 'playing' | 'paused') {
    const socket = getSocket();
    if (!socket.connected) return;
    socket.emit(
      'file:sync',
      { roomId, positionMs: Math.max(0, Math.round(positionMs)), status },
      () => {},
    );
  }

  function sendFileControl(control: LocalFileControl) {
    const socket = getSocket();
    if (control.type === 'stop') {
      socket.emit('file:stop', { roomId }, (result) => {
        if (!result.ok) notify('error', result.error ?? 'Could not stop the local video');
      });
      return;
    }
    socket.emit('file:control', { roomId, control }, (result) => {
      if (!result.ok) notify('error', result.error ?? 'Could not control the local video');
    });
  }

  function openLocalFilePicker() {
    if (!mediaPermissions.file) {
      notify('error', 'Only hosts and mods can play a local video.');
      return;
    }
    if (activeLocalFile && activeLocalFile.ownerId !== guest.id) {
      notify('error', 'A local video is already playing.');
      return;
    }
    fileInputRef.current?.click();
  }

  async function handleLocalFilePicked(event: ChangeEvent<HTMLInputElement>) {
    const input = event.currentTarget;
    const file = input.files?.[0] ?? null;
    // Allow picking the same file again after stopping or a failed start.
    input.value = '';
    if (!file) return;
    if (file.size === 0) {
      notify('error', 'That video file is empty.');
      return;
    }
    if (file.type && !file.type.startsWith('video/')) {
      notify('error', 'Pick a video file to share.');
      return;
    }

    const url = URL.createObjectURL(file);
    const durationMs = await probeVideoDuration(url);
    if (durationMs < 0) {
      URL.revokeObjectURL(url);
      notify('error', 'That file does not look like a playable video. Try MP4, WebM, or MOV.');
      return;
    }

    const ack = await new Promise<{ ok: boolean; error?: string; file?: LocalFileState }>(
      (resolve) => {
        getSocket().emit('file:start', { roomId, title: file.name, durationMs }, resolve);
      },
    );
    if (!ack.ok) {
      URL.revokeObjectURL(url);
      notify('error', ack.error ?? 'Could not start that local video');
      return;
    }

    if (localFileUrlRef.current) URL.revokeObjectURL(localFileUrlRef.current);
    localFileUrlRef.current = url;
    setLocalFileUrl(url);
    setFileControl(null);
    setFileQuality('auto');
    applyMediaFileQuality('auto');
  }

  function toggleCamerasHidden() {
    setCamerasHidden((prev) => {
      const next = !prev;
      writeBoolPref(CAMERAS_PREF_KEY, next);
      return next;
    });
  }

  function toggleQueueCollapsed() {
    setQueueCollapsedPref((prev) => {
      const current = prev ?? (state?.room.kind === 'watch' || (state?.queue.length ?? 0) === 0);
      const next = !current;
      writeBoolPref(QUEUE_PREF_KEY, next);
      return next;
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

  const mediaBar = (variant: 'bar' | 'inline' = 'bar') => (
    <MediaBar
      variant={variant}
      local={media.local}
      permissions={mediaPermissions}
      busy={media.busy}
      audioBlocked={media.audioBlocked}
      isPrivate={isPrivate}
      isHost={isHost}
      anyVoiceActive={anyVoiceActive}
      onToggleVoice={() => void media.toggleVoice()}
      onToggleCamera={() => void media.toggleCamera()}
      onToggleScreen={() => void media.toggleScreen()}
      onResumeAudio={media.resumeAudio}
      onMuteAll={muteAllMics}
    />
  );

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
      screenShare={
        screenSharer
          ? {
              presenterName:
                screenSharer.userId === guest.id ? guest.nickname : screenSharer.nickname,
              stream: media.localStreams[screenSharer.userId]?.screen ?? null,
              isLocal: screenSharer.userId === guest.id,
              hasAudio: media.hasScreenAudio(screenSharer.userId),
            }
          : null
      }
      localFile={activeLocalFile}
      localFileStage={
        activeLocalFile ? (
          <LocalFileStage
            file={activeLocalFile}
            clockOffsetMs={clockOffsetMs}
            currentUserId={guest.id}
            members={state.members}
            sourceUrl={activeLocalFile.ownerId === guest.id ? localFileUrl : null}
            remoteStream={
              activeLocalFile.ownerId === guest.id ? null : localFileRemoteStream
            }
            viewerAllowed={localFileViewerAllowed}
            canControl={isMod}
            isHost={isHost}
            control={activeLocalFile.ownerId === guest.id ? fileControl : null}
            quality={fileQuality}
            onQualityChange={(next) => {
              setFileQuality(next);
              applyMediaFileQuality(next);
            }}
            onPublishStream={(stream) => {
              if (!stream) {
                stopMediaFileStream();
                return;
              }
              if (!media.publishFileStream(stream)) {
                notify('error', 'Could not publish your local video stream.');
              }
            }}
            onSync={sendFileSync}
            onControlRequest={sendFileControl}
            onPassHost={transferHost}
          />
        ) : null
      }
      onPickLocalFile={
        mediaPermissions.file && !activeLocalFile ? openLocalFilePicker : undefined
      }
      mediaControls={isDesktop ? mediaBar('inline') : undefined}
    />
  );

  const presenceDock = (variant: 'rail' | 'strip') => (
    <PresenceRail
      members={state.members}
      currentUserId={guest.id}
      activeFlags={media.activeFlags}
      streams={media.localStreams}
      hidden={camerasHidden}
      onToggleHidden={toggleCamerasHidden}
      variant={variant}
    />
  );

  const queueCollapsed =
    queueCollapsedPref ?? (state.room.kind === 'watch' || state.queue.length === 0);

  const queuePanel = (withAdd: boolean, embedded = false, collapsible = false) => (
    <QueuePanel
      queue={state.queue}
      currentUserId={guest.id}
      isHost={isMod}
      favoriteKeys={favoriteKeys}
      onVote={vote}
      onRemove={removeSong}
      onToggleFavorite={(song) => toggleFavorite(song)}
      onAdd={withAdd ? () => setAddOpen(true) : undefined}
      embedded={embedded}
      collapsible={collapsible}
      collapsed={collapsible && queueCollapsed}
      onToggleCollapsed={collapsible ? toggleQueueCollapsed : undefined}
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

  const mobilePanelTabs: SegmentItem<MobileTab>[] = [
    {
      id: 'queue',
      label: 'Queue',
      icon: <Icon name="music" size={14} />,
      badge:
        state.queue.length > 0 ? (
          <span className="vr-tab-badge">{state.queue.length}</span>
        ) : undefined,
    },
    { id: 'chat', label: 'Chat', icon: <Icon name="send" size={14} /> },
    {
      id: 'people',
      label: 'People',
      icon: <Icon name="users" size={14} />,
      badge: <span className="vr-tab-badge">{state.members.length}</span>,
    },
  ];

  return (
    <main className="relative flex h-dvh flex-col overflow-hidden bg-bg text-ink">
      {/* Top bar */}
      <header
        className="site-header relative z-30 flex h-12 shrink-0 items-center gap-2 border-b border-line px-2.5 sm:h-14 sm:gap-3 sm:px-4"
        data-scrolled="false"
      >
        <Brand to={null} compact />
        <div className="min-w-0 flex-1">
          <div className="flex min-w-0 items-center gap-2">
            <h1 className="truncate font-display text-[1rem] font-semibold leading-tight tracking-tight sm:text-[1.05rem]">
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
          <p className="flex items-center gap-1.5 text-[0.66rem] leading-tight text-faint sm:text-[0.7rem]">
            {joined ? (
              <span className="inline-flex items-center gap-1.5">
                <span className="live-dot !h-1.5 !w-1.5" aria-hidden="true" />
                <span>Connected</span>
              </span>
            ) : (
              <span>{connected ? 'Joining…' : 'Waking server…'}</span>
            )}
          </p>
        </div>

        {/* Desktop actions */}
        <div className="hidden shrink-0 items-center gap-1.5 md:flex">
          <TactileButton
            type="button"
            onClick={() => void copyLink()}
            aria-label={copied ? 'Room link copied' : 'Copy room link'}
            title="Copy room link"
            pulse={linkPulse}
            className="btn btn-secondary btn-sm !px-3"
          >
            <SwapIcon name="copy" activeName="check" active={copied} size={15} />
            <span aria-hidden="true">{copied ? 'Copied!' : 'Copy link'}</span>
          </TactileButton>
          {joined && isPrivate && (
            <TactileButton
              type="button"
              onClick={() => setNetflixOpen(true)}
              aria-label="Netflix night"
              title="Netflix night"
              className="btn btn-secondary btn-sm !px-3"
            >
              <Icon name="theater" size={15} />
              <span>Netflix night</span>
            </TactileButton>
          )}
          {isMod && (
            <TactileButton
              type="button"
              onClick={() => setHostOpen(true)}
              aria-label="Host tools"
              title="Host tools"
              className="btn btn-secondary btn-sm !px-3"
            >
              <Icon name="settings" size={15} />
              <span>Host tools</span>
            </TactileButton>
          )}
          <ThemeLamp />
          <Link to="/rooms" aria-label="Leave room" title="Leave room" className="btn btn-ghost btn-sm !px-2.5">
            <Icon name="door" size={15} />
            <span>Leave</span>
          </Link>
        </div>

        {/* Mobile actions: leave + one overflow menu keeps the header calm. */}
        <div ref={mobileMenuRef} className="relative flex shrink-0 items-center gap-0.5 md:hidden">
          <Link
            to="/rooms"
            aria-label="Leave room"
            title="Leave room"
            className="btn btn-ghost btn-sm !px-2.5"
          >
            <Icon name="door" size={15} />
          </Link>
          <TactileButton
            type="button"
            onClick={() => setMobileMenuOpen((open) => !open)}
            aria-label="Room menu"
            aria-haspopup="menu"
            aria-expanded={mobileMenuOpen}
            className="btn btn-secondary btn-sm !px-2.5"
          >
            <Icon name={mobileMenuOpen ? 'x' : 'more'} size={16} />
          </TactileButton>

          {mobileMenuOpen && (
            <div role="menu" aria-label="Room menu" className="room-menu card-soft">
              <button
                type="button"
                role="menuitem"
                className="room-menu__item"
                onClick={() => {
                  setMobileMenuOpen(false);
                  void copyLink();
                }}
              >
                <SwapIcon name="copy" activeName="check" active={copied} size={15} />
                <span>{copied ? 'Link copied' : 'Copy room link'}</span>
              </button>
              {joined && isPrivate && (
                <button
                  type="button"
                  role="menuitem"
                  className="room-menu__item"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    setNetflixOpen(true);
                  }}
                >
                  <Icon name="theater" size={15} />
                  <span>Netflix night</span>
                </button>
              )}
              {isMod && (
                <button
                  type="button"
                  role="menuitem"
                  className="room-menu__item"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    setHostOpen(true);
                  }}
                >
                  <Icon name="settings" size={15} />
                  <span>Host tools</span>
                </button>
              )}
              <div className="room-menu__row">
                <span className="flex items-center gap-2 text-sm text-muted">
                  <Icon name="sparkles" size={15} />
                  Night lights
                </span>
                <ThemeLamp />
              </div>
            </div>
          )}
        </div>
      </header>

      <MediaAudioSinks
        members={state.members}
        currentUserId={guest.id}
        activeFlags={media.activeFlags}
        streams={media.localStreams}
        registerMedia={media.registerMedia}
      />
      <input
        ref={fileInputRef}
        type="file"
        accept="video/*,.mkv,.m4v,.mov,.mp4,.webm,.ogv"
        className="hidden"
        aria-hidden="true"
        tabIndex={-1}
        onChange={(event) => void handleLocalFilePicked(event)}
      />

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
        <div className="grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)_360px] gap-3 p-3 xl:grid-cols-[minmax(0,1fr)_380px]">
          {/* Stage + collapsible queue tray */}
          <div className="flex min-h-0 flex-col gap-3">
            {stage}
            <div className={`queue-tray shrink-0 ${queueCollapsed ? 'is-collapsed' : ''}`}>
              {queuePanel(true, false, true)}
            </div>
          </div>

          {/* Chat / People rail, with cameras docked above the tabs */}
          <aside className="flex min-h-0 flex-col overflow-hidden rounded-[1.15rem] border border-line bg-surface">
            {presenceDock('rail')}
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
      ) : (
        <div className="mobile-room-content flex min-h-0 flex-1 flex-col gap-2">
          {stage}
          {mediaBar('bar')}
          <div className="card flex min-h-0 flex-1 flex-col overflow-hidden">
            {presenceDock('strip')}
            <div className="shrink-0 border-b border-line p-1.5">
              <SegmentedControl
                role="tablist"
                ariaLabel="Room panels"
                idPrefix="mobile-room-panel"
                items={mobilePanelTabs}
                value={mobileTab}
                onChange={setMobileTab}
                stretch
              />
            </div>
            <div
              id={`mobile-room-panel-panel-${mobileTab}`}
              role="tabpanel"
              aria-labelledby={`mobile-room-panel-tab-${mobileTab}`}
              className="flex min-h-0 flex-1 flex-col overflow-hidden"
            >
              {mobileTab === 'queue' && queuePanel(true, true)}
              {mobileTab === 'chat' && chatPanel}
              {mobileTab === 'people' && memberList}
            </div>
          </div>
        </div>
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
          isPrivate={isPrivate}
          settings={state.settings}
          onUpdateSettings={updateSettings}
          onMuteAll={muteAllMics}
          hasActiveVoice={anyVoiceActive}
          reports={reports}
          onDismissReport={dismissReport}
          bans={bans}
          onUnban={unban}
          onDeleteRoom={deleteRoom}
        />
      )}

      <NetflixNightDialog
        open={netflixOpen}
        onClose={() => setNetflixOpen(false)}
        roomId={roomId}
        roomName={state.room.name}
        onRequestCode={requestNetflixCode}
      />

      <Toasts toasts={toasts} onDismiss={dismissToast} />
    </main>
  );
}
