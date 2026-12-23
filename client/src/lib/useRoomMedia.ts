import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  MediaPermissions,
  MediaState,
  RoomMember,
  RtcIceCandidate,
  RtcSignal,
} from '@viberooms/shared';
import type { VibeSocket } from './socket';

export type MediaKind = 'voice' | 'camera' | 'screen';

export type LocalMediaFlags = {
  voice: boolean;
  camera: boolean;
  screen: boolean;
};

export type LocalMediaStreams = {
  voice: MediaStream | null;
  camera: MediaStream | null;
  screen: MediaStream | null;
};

export type RemoteMediaStreams = {
  voice: MediaStream | null;
  camera: MediaStream | null;
  screen: MediaStream | null;
};

type PeerEntry = {
  pc: RTCPeerConnection;
  senders: RTCRtpSender[] | null;
  pendingCandidates: RTCIceCandidateInit[];
  remoteDescriptionSet: boolean;
  streams: RemoteMediaStreams;
  closed: boolean;
  createdAt: number;
};

type UseRoomMediaOptions = {
  socket: VibeSocket;
  roomId: string;
  guestId: string;
  joined: boolean;
  connected: boolean;
  members: RoomMember[];
  mediaStates: MediaState[];
  permissions: MediaPermissions;
  notify: (kind: 'error' | 'info' | 'chat', text: string) => void;
};

const EMPTY_FLAGS: LocalMediaFlags = { voice: false, camera: false, screen: false };
const EMPTY_STREAMS: LocalMediaStreams = { voice: null, camera: null, screen: null };

/** Fixed transceiver order shared by every peer connection. */
const VOICE = 0;
const CAMERA = 1;
const SCREEN_VIDEO = 2;
const SCREEN_AUDIO = 3;

function iceServers(): RTCIceServer[] {
  const servers: RTCIceServer[] = [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
  ];
  const turnUrl = import.meta.env.VITE_TURN_URL;
  if (turnUrl) {
    servers.push({
      urls: turnUrl,
      username: import.meta.env.VITE_TURN_USERNAME,
      credential: import.meta.env.VITE_TURN_CREDENTIAL,
    });
  }
  return servers;
}

function stopStream(stream: MediaStream | null) {
  stream?.getTracks().forEach((track) => {
    try {
      track.stop();
    } catch {
      // A track may already be stopped by the browser.
    }
  });
}

function streamHasAudio(stream: MediaStream | null): boolean {
  return Boolean(stream && stream.getAudioTracks().length > 0);
}

function mediaErrorMessage(error: unknown, kind: MediaKind): string {
  const name = error instanceof DOMException || error instanceof Error ? error.name : '';
  if (name === 'NotAllowedError' || name === 'SecurityError') {
    if (kind === 'screen') return 'Screen share was cancelled or blocked by the browser.';
    return kind === 'camera'
      ? 'Camera permission was blocked. Allow it in your browser settings and try again.'
      : 'Microphone permission was blocked. Allow it in your browser settings and try again.';
  }
  if (name === 'NotFoundError' || name === 'OverconstrainedError') {
    if (kind === 'screen') return 'No screen was available to share.';
    return kind === 'camera' ? 'No camera was found on this device.' : 'No microphone was found on this device.';
  }
  if (name === 'NotReadableError') {
    return kind === 'camera'
      ? 'Your camera is being used by another app. Close it and try again.'
      : 'Your microphone is being used by another app. Close it and try again.';
  }
  return kind === 'screen'
    ? 'Could not start screen share on this device.'
    : `Could not start your ${kind}.`;
}

/**
 * Small-room WebRTC mesh for voice, cameras, and screen share.
 *
 * Every pair of peers negotiates four fixed transceivers once (voice audio,
 * camera video, screen video, screen audio). Toggling media only swaps the
 * track on the matching sender, so there is no renegotiation storm while
 * people mute/unmute or start/stop sharing.
 *
 * Nothing is recorded or uploaded: frames live in browser memory and all
 * tracks/connections are stopped immediately on leave, disconnect, kick, or
 * room deletion.
 */
export function useRoomMedia({
  socket,
  roomId,
  guestId,
  joined,
  connected,
  members,
  mediaStates,
  permissions,
  notify,
}: UseRoomMediaOptions) {
  const [local, setLocal] = useState<LocalMediaFlags>(EMPTY_FLAGS);
  const [localStreams, setLocalStreams] = useState<LocalMediaStreams>(EMPTY_STREAMS);
  const [remote, setRemote] = useState<Record<string, RemoteMediaStreams>>({});
  const [busy, setBusy] = useState<MediaKind | null>(null);
  const [audioBlocked, setAudioBlocked] = useState(false);

  const localFlagsRef = useRef<LocalMediaFlags>(EMPTY_FLAGS);
  const localStreamsRef = useRef<LocalMediaStreams>(EMPTY_STREAMS);
  const peersRef = useRef(new Map<string, PeerEntry>());
  const pendingSignalsRef = useRef(new Map<string, RTCIceCandidateInit[]>());
  const membersRef = useRef(members);
  const permissionsRef = useRef(permissions);
  const joinedRef = useRef(joined);
  const connectedRef = useRef(connected);
  const socketRef = useRef(socket);
  const roomIdRef = useRef(roomId);
  const guestIdRef = useRef(guestId);
  const notifyRef = useRef(notify);
  const mediaElsRef = useRef(new Map<string, HTMLMediaElement>());
  const previousServerSelfRef = useRef<LocalMediaFlags>({ ...EMPTY_FLAGS });

  membersRef.current = members;
  permissionsRef.current = permissions;
  joinedRef.current = joined;
  connectedRef.current = connected;
  socketRef.current = socket;
  roomIdRef.current = roomId;
  guestIdRef.current = guestId;
  notifyRef.current = notify;

  const sendSignal = useCallback((targetId: string, signal: RtcSignal) => {
    const currentRoom = roomIdRef.current;
    if (!currentRoom || !connectedRef.current) return;
    socketRef.current.emit('rtc:signal', { roomId: currentRoom, targetId, signal });
  }, []);

  const emitMediaState = useCallback(
    (flags: LocalMediaFlags, onRejected?: (message: string) => void) => {
      const currentRoom = roomIdRef.current;
      if (!currentRoom || !joinedRef.current || !connectedRef.current) return;
      socketRef.current.emit(
        'media:state',
        { roomId: currentRoom, voice: flags.voice, camera: flags.camera, screen: flags.screen },
        (result) => {
          if (result?.ok) return;
          const message = result?.error ?? 'Could not update your media.';
          if (onRejected) onRejected(message);
          else notifyRef.current('error', message);
        },
      );
    },
    [],
  );

  const closePeer = useCallback((peerId: string) => {
    const entry = peersRef.current.get(peerId);
    if (entry) {
      entry.closed = true;
      try {
        entry.pc.onicecandidate = null;
        entry.pc.ontrack = null;
        entry.pc.onconnectionstatechange = null;
        entry.pc.close();
      } catch {
        // Closing an already-closed peer is safe.
      }
      entry.streams.voice?.getTracks().forEach((track) => track.stop());
      entry.streams.camera?.getTracks().forEach((track) => track.stop());
      entry.streams.screen?.getTracks().forEach((track) => track.stop());
      peersRef.current.delete(peerId);
    }
    pendingSignalsRef.current.delete(peerId);
    setRemote((prev) => {
      if (!(peerId in prev)) return prev;
      const next = { ...prev };
      delete next[peerId];
      return next;
    });
  }, []);

  const closeAllPeers = useCallback(() => {
    for (const peerId of [...peersRef.current.keys()]) closePeer(peerId);
    pendingSignalsRef.current.clear();
    setRemote({});
  }, [closePeer]);

  const stopKindLocal = useCallback(
    (kind: MediaKind, publish: boolean) => {
      const stream = localStreamsRef.current[kind];
      if (stream) stopStream(stream);
      localStreamsRef.current = { ...localStreamsRef.current, [kind]: null };
      localFlagsRef.current = { ...localFlagsRef.current, [kind]: false };
      setLocalStreams(localStreamsRef.current);
      setLocal(localFlagsRef.current);
      if (publish) emitMediaState(localFlagsRef.current);
    },
    [emitMediaState],
  );

  const cleanupAll = useCallback(() => {
    const streams = localStreamsRef.current;
    stopStream(streams.voice);
    stopStream(streams.camera);
    stopStream(streams.screen);
    localStreamsRef.current = EMPTY_STREAMS;
    localFlagsRef.current = EMPTY_FLAGS;
    previousServerSelfRef.current = { ...EMPTY_FLAGS };
    setLocalStreams(EMPTY_STREAMS);
    setLocal(EMPTY_FLAGS);
    closeAllPeers();
    mediaElsRef.current.clear();
    setAudioBlocked(false);
  }, [closeAllPeers]);

  const attachLocalTracks = useCallback((entry: PeerEntry) => {
    if (entry.closed || !entry.senders) return;
    const streams = localStreamsRef.current;
    const tracks: (MediaStreamTrack | null)[] = [
      streams.voice?.getAudioTracks()[0] ?? null,
      streams.camera?.getVideoTracks()[0] ?? null,
      streams.screen?.getVideoTracks()[0] ?? null,
      streams.screen?.getAudioTracks()[0] ?? null,
    ];
    entry.senders.forEach((sender, index) => {
      const track = tracks[index] ?? null;
      try {
        const pending = sender.replaceTrack(track);
        if (pending && typeof pending.catch === 'function') pending.catch(() => {});
      } catch {
        // Sender may be closed during teardown.
      }
    });
  }, []);

  const attachLocalTracksToAll = useCallback(() => {
    for (const entry of peersRef.current.values()) attachLocalTracks(entry);
  }, [attachLocalTracks]);

  const syncRemoteTracks = useCallback((peerId: string, entry: PeerEntry) => {
    if (entry.closed) return;
    let changed = false;
    const transceivers = entry.pc.getTransceivers();
    transceivers.forEach((transceiver, index) => {
      const track = transceiver.receiver?.track ?? null;
      if (!track) return;
      let key: keyof RemoteMediaStreams;
      if (index === VOICE) key = 'voice';
      else if (index === CAMERA) key = 'camera';
      else if (index === SCREEN_VIDEO || index === SCREEN_AUDIO) key = 'screen';
      else return;
      let stream = entry.streams[key];
      if (!stream) {
        stream = new MediaStream();
        entry.streams[key] = stream;
        changed = true;
      }
      if (!stream.getTracks().includes(track)) {
        stream.addTrack(track);
        changed = true;
      }
    });
    if (!changed) return;
    setRemote((prev) => ({
      ...prev,
      [peerId]: {
        voice: entry.streams.voice,
        camera: entry.streams.camera,
        screen: entry.streams.screen,
      },
    }));
  }, []);

  const createPeer = useCallback(
    (peerId: string) => {
      const pc = new RTCPeerConnection({ iceServers: iceServers() });
      const entry: PeerEntry = {
        pc,
        senders: null,
        pendingCandidates: pendingSignalsRef.current.get(peerId) ?? [],
        remoteDescriptionSet: false,
        streams: { voice: null, camera: null, screen: null },
        closed: false,
        createdAt: Date.now(),
      };
      pendingSignalsRef.current.delete(peerId);
      peersRef.current.set(peerId, entry);

      pc.onicecandidate = (event) => {
        if (!event.candidate) return;
        sendSignal(peerId, {
          type: 'ice',
          candidate: event.candidate.toJSON() as RtcIceCandidate,
        });
      };

      pc.ontrack = (event) => {
        if (entry.closed) return;
        const index = pc.getTransceivers().indexOf(event.transceiver);
        let key: keyof RemoteMediaStreams;
        if (index === VOICE) key = 'voice';
        else if (index === CAMERA) key = 'camera';
        else key = 'screen';

        let stream = entry.streams[key];
        if (!stream) {
          stream = new MediaStream();
          entry.streams[key] = stream;
        }
        if (!stream.getTracks().includes(event.track)) stream.addTrack(event.track);
        setRemote((prev) => ({
          ...prev,
          [peerId]: {
            voice: entry.streams.voice,
            camera: entry.streams.camera,
            screen: entry.streams.screen,
          },
        }));
      };

      pc.onconnectionstatechange = () => {
        if (pc.connectionState === 'failed') {
          // Let the next media-state change or renegotiation start clean.
          if (peersRef.current.get(peerId) === entry) closePeer(peerId);
        }
      };

      return entry;
    },
    [closePeer, sendSignal],
  );

  const flushCandidates = useCallback(async (entry: PeerEntry) => {
    const queued = entry.pendingCandidates.splice(0);
    for (const candidate of queued) {
      try {
        await entry.pc.addIceCandidate(candidate);
      } catch {
        // A candidate that arrived for an old negotiation can be ignored.
      }
    }
  }, []);

  const initiateOffer = useCallback(
    async (peerId: string) => {
      if (peersRef.current.has(peerId)) return;
      if (typeof RTCPeerConnection === 'undefined') return;
      const entry = createPeer(peerId);
      try {
        // Fixed m-line order: voice, camera, screen video, screen audio.
        pcAddTransceiver(entry, 'audio');
        pcAddTransceiver(entry, 'video');
        pcAddTransceiver(entry, 'video');
        pcAddTransceiver(entry, 'audio');
        entry.senders = entry.pc.getTransceivers().map((transceiver) => transceiver.sender);
        attachLocalTracks(entry);
        const offer = await entry.pc.createOffer();
        if (entry.closed) return;
        await entry.pc.setLocalDescription(offer);
        if (entry.closed || !entry.pc.localDescription) return;
        sendSignal(peerId, { type: 'offer', sdp: entry.pc.localDescription.sdp });
      } catch {
        if (peersRef.current.get(peerId) === entry) closePeer(peerId);
      }
    },
    [attachLocalTracks, closePeer, createPeer, sendSignal],
  );

  const handleOffer = useCallback(
    async (peerId: string, sdp: string) => {
      if (typeof RTCPeerConnection === 'undefined') return;
      const existing = peersRef.current.get(peerId);
      if (existing) closePeer(peerId);
      const entry = createPeer(peerId);
      try {
        await entry.pc.setRemoteDescription({ type: 'offer', sdp });
        if (entry.closed) return;
        entry.remoteDescriptionSet = true;
        // The remote answer may not include an msid for transceivers that were
        // silent at negotiation time, so bind the receiver tracks explicitly.
        syncRemoteTracks(peerId, entry);
        entry.senders = entry.pc.getTransceivers().map((transceiver) => transceiver.sender);
        attachLocalTracks(entry);
        const answer = await entry.pc.createAnswer();
        if (entry.closed) return;
        await entry.pc.setLocalDescription(answer);
        if (entry.closed || !entry.pc.localDescription) return;
        sendSignal(peerId, { type: 'answer', sdp: entry.pc.localDescription.sdp });
        await flushCandidates(entry);
      } catch {
        if (peersRef.current.get(peerId) === entry) closePeer(peerId);
      }
    },
    [attachLocalTracks, closePeer, createPeer, flushCandidates, sendSignal, syncRemoteTracks],
  );

  const handleAnswer = useCallback(
    async (peerId: string, sdp: string) => {
      const entry = peersRef.current.get(peerId);
      if (!entry || entry.closed) return;
      try {
        await entry.pc.setRemoteDescription({ type: 'answer', sdp });
        entry.remoteDescriptionSet = true;
        // Bind every receiver track even when the answerer was silent when the
        // connection was negotiated (replaceTrack later needs no renegotiation).
        syncRemoteTracks(peerId, entry);
        await flushCandidates(entry);
      } catch {
        if (peersRef.current.get(peerId) === entry) closePeer(peerId);
      }
    },
    [closePeer, flushCandidates, syncRemoteTracks],
  );

  const handleIce = useCallback(
    async (peerId: string, candidate: RTCIceCandidateInit | null) => {
      if (!candidate) return;
      const entry = peersRef.current.get(peerId);
      if (!entry) {
        const queued = pendingSignalsRef.current.get(peerId) ?? [];
        queued.push(candidate);
        pendingSignalsRef.current.set(peerId, queued.slice(-100));
        return;
      }
      if (!entry.remoteDescriptionSet) {
        entry.pendingCandidates.push(candidate);
        return;
      }
      try {
        await entry.pc.addIceCandidate(candidate);
      } catch {
        // Ignore late candidates from a replaced negotiation.
      }
    },
    [],
  );

  // Signaling listener: one per socket/room.
  useEffect(() => {
    function onSignal(payload: { roomId: string; fromId: string; signal: RtcSignal }) {
      if (!joinedRef.current) return;
      if (payload.roomId !== roomIdRef.current) return;
      if (payload.fromId === guestIdRef.current) return;
      if (!membersRef.current.some((member) => member.userId === payload.fromId)) return;
      if (payload.signal.type === 'offer') {
        void handleOffer(payload.fromId, payload.signal.sdp);
      } else if (payload.signal.type === 'answer') {
        void handleAnswer(payload.fromId, payload.signal.sdp);
      } else {
        void handleIce(payload.fromId, payload.signal.candidate);
      }
    }
    socket.on('rtc:signal', onSignal);
    return () => {
      socket.off('rtc:signal', onSignal);
    };
  }, [socket, handleAnswer, handleIce, handleOffer]);

  // Establish or tear down peer connections as members/media come and go.
  useEffect(() => {
    if (!joined || !connected) return;
    const memberIds = new Set(members.map((member) => member.userId));
    for (const peerId of [...peersRef.current.keys()]) {
      if (!memberIds.has(peerId)) closePeer(peerId);
    }

    const localActive = local.voice || local.camera || local.screen;
    for (const member of members) {
      const peerId = member.userId;
      if (peerId === guestId) continue;
      const remoteState = mediaStates.find((state) => state.userId === peerId);
      const remoteActive = Boolean(remoteState?.voice || remoteState?.camera || remoteState?.screen);
      const shouldConnect = localActive || remoteActive;

      if (!shouldConnect) {
        if (peersRef.current.has(peerId)) closePeer(peerId);
        continue;
      }

      // Deterministic initiator: the lexicographically smaller guest id offers.
      // The other side waits for the offer, which avoids glare entirely.
      if (guestId < peerId && !peersRef.current.has(peerId)) {
        void initiateOffer(peerId);
      }
    }

    // Watchdog: if an offer was lost or a connection stalled, the initiator
    // retries with a fresh negotiation. Both sides still tear down on leave.
    const retryTimer = window.setInterval(() => {
      const localActiveNow =
        localFlagsRef.current.voice || localFlagsRef.current.camera || localFlagsRef.current.screen;
      for (const member of members) {
        const peerId = member.userId;
        if (peerId === guestId || guestId >= peerId) continue;
        const remoteState = mediaStates.find((state) => state.userId === peerId);
        const remoteActiveNow = Boolean(
          remoteState?.voice || remoteState?.camera || remoteState?.screen,
        );
        if (!localActiveNow && !remoteActiveNow) continue;
        const entry = peersRef.current.get(peerId);
        if (!entry) {
          void initiateOffer(peerId);
          continue;
        }
        const state = entry.pc.connectionState;
        const stale = Date.now() - entry.createdAt > 8_000;
        if (state === 'failed' || state === 'closed' || (stale && state !== 'connected')) {
          closePeer(peerId);
          void initiateOffer(peerId);
        }
      }
    }, 4_000);

    return () => window.clearInterval(retryTimer);
  }, [joined, connected, members, mediaStates, local, guestId, closePeer, initiateOffer]);

  // If a host revokes permission (or mutes everyone), stop the local track now.
  useEffect(() => {
    for (const kind of ['voice', 'camera', 'screen'] as const) {
      if (localFlagsRef.current[kind] && !permissions[kind]) {
        stopKindLocal(kind, false);
      }
    }
  }, [permissions.voice, permissions.camera, permissions.screen, stopKindLocal]);

  // Track server-confirmed state so a host mute/revocation reaches this tab.
  useEffect(() => {
    const serverSelf = mediaStates.find((state) => state.userId === guestId);
    const nextFlags: LocalMediaFlags = {
      voice: Boolean(serverSelf?.voice),
      camera: Boolean(serverSelf?.camera),
      screen: Boolean(serverSelf?.screen),
    };
    const previous = previousServerSelfRef.current;
    for (const kind of ['voice', 'camera', 'screen'] as const) {
      // A flag we had confirmed was cleared by the server (mute all / policy).
      if (previous[kind] && !nextFlags[kind] && localFlagsRef.current[kind]) {
        stopKindLocal(kind, false);
      }
    }
    previousServerSelfRef.current = nextFlags;
  }, [mediaStates, guestId, stopKindLocal]);

  // Stop everything if the viewer leaves/disconnects and on unmount.
  useEffect(() => {
    if (!joined || !connected) cleanupAll();
  }, [joined, connected, cleanupAll]);

  useEffect(
    () => () => {
      cleanupAll();
    },
    [roomId, guestId, cleanupAll],
  );

  const publish = useCallback(
    (kind: MediaKind, flags: LocalMediaFlags) => {
      emitMediaState(flags, (message) => {
        // If the server rejects it, stop the track instead of pretending it works.
        if (localFlagsRef.current[kind]) stopKindLocal(kind, false);
        notifyRef.current('error', message);
      });
    },
    [emitMediaState, stopKindLocal],
  );

  const acquire = useCallback(
    async (kind: MediaKind) => {
      if (localFlagsRef.current[kind]) return;
      if (!permissionsRef.current[kind]) {
        notifyRef.current('error', `You do not have permission to use ${kind === 'screen' ? 'screen share' : kind} here.`);
        return;
      }
      if (kind === 'screen' && typeof navigator.mediaDevices?.getDisplayMedia !== 'function') {
        notifyRef.current(
          'error',
          'Screen sharing is not available in this browser. Try desktop Chrome or Edge.',
        );
        return;
      }
      if (kind !== 'screen' && typeof navigator.mediaDevices?.getUserMedia !== 'function') {
        notifyRef.current('error', 'This browser does not support microphone or camera access.');
        return;
      }

      setBusy(kind);
      try {
        let stream: MediaStream;
        if (kind === 'voice') {
          stream = await navigator.mediaDevices.getUserMedia({
            audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
            video: false,
          });
        } else if (kind === 'camera') {
          stream = await navigator.mediaDevices.getUserMedia({
            audio: false,
            video: { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: 'user' },
          });
        } else {
          stream = await navigator.mediaDevices.getDisplayMedia({
            video: { frameRate: { ideal: 30 } },
            audio: true,
          });
        }

        // The viewer may have left, disconnected, or lost permission while the
        // browser permission prompt was open.
        if (!joinedRef.current || !connectedRef.current || !permissionsRef.current[kind]) {
          stopStream(stream);
          return;
        }

        const tracks = kind === 'screen' ? stream.getVideoTracks() : stream.getTracks();
        if (tracks.length === 0) {
          stopStream(stream);
          notifyRef.current('error', mediaErrorMessage(null, kind));
          return;
        }
        const primary = tracks[0]!;
        primary.addEventListener('ended', () => {
          if (localFlagsRef.current[kind]) stopKindLocal(kind, true);
        });

        localStreamsRef.current = { ...localStreamsRef.current, [kind]: stream };
        localFlagsRef.current = { ...localFlagsRef.current, [kind]: true };
        setLocalStreams(localStreamsRef.current);
        setLocal(localFlagsRef.current);
        attachLocalTracksToAll();
        publish(kind, localFlagsRef.current);
      } catch (error) {
        notifyRef.current('error', mediaErrorMessage(error, kind));
      } finally {
        setBusy(null);
      }
    },
    [attachLocalTracksToAll, publish, stopKindLocal],
  );

  const toggleVoice = useCallback(async () => {
    if (localFlagsRef.current.voice) stopKindLocal('voice', true);
    else await acquire('voice');
  }, [acquire, stopKindLocal]);

  const toggleCamera = useCallback(async () => {
    if (localFlagsRef.current.camera) stopKindLocal('camera', true);
    else await acquire('camera');
  }, [acquire, stopKindLocal]);

  const toggleScreen = useCallback(async () => {
    if (localFlagsRef.current.screen) stopKindLocal('screen', true);
    else await acquire('screen');
  }, [acquire, stopKindLocal]);

  const retryAudio = useCallback(async () => {
    const elements = [...mediaElsRef.current.values()].filter(
      (element) => Boolean(element.srcObject) && !element.muted,
    );
    const results = await Promise.all(
      elements.map((element) => {
        try {
          const attempt = element.play?.();
          if (attempt && typeof attempt.then === 'function') {
            return attempt.then(
              () => true,
              () => false,
            );
          }
          return Promise.resolve(!element.paused);
        } catch {
          return Promise.resolve(false);
        }
      }),
    );
    const blocked = results.some((ok) => !ok);
    setAudioBlocked(blocked);
    return !blocked;
  }, []);

  const registerMedia = useCallback(
    (id: string, element: HTMLMediaElement | null) => {
      if (!element) {
        mediaElsRef.current.delete(id);
        if (mediaElsRef.current.size === 0) setAudioBlocked(false);
        return;
      }
      mediaElsRef.current.set(id, element);
      if (element.muted || !element.srcObject) return;
      void retryAudio();
    },
    [retryAudio],
  );

  const resumeAudio = useCallback(() => {
    void retryAudio();
  }, [retryAudio]);

  // Browsers may block the first remote audio until the viewer interacts with
  // the page. Retry on any gesture so the alert clears once sound is allowed.
  useEffect(() => {
    if (!audioBlocked) return;
    function unlock() {
      void retryAudio();
    }
    window.addEventListener('pointerdown', unlock, true);
    window.addEventListener('keydown', unlock, true);
    return () => {
      window.removeEventListener('pointerdown', unlock, true);
      window.removeEventListener('keydown', unlock, true);
    };
  }, [audioBlocked, retryAudio]);

  const stopAll = useCallback(() => {
    cleanupAll();
    emitMediaState(EMPTY_FLAGS);
  }, [cleanupAll, emitMediaState]);

  // Derived view of who is sending what (from the server's authoritative flags).
  const activeFlags = useMemo(() => {
    const map: Record<string, LocalMediaFlags> = {};
    for (const state of mediaStates) {
      map[state.userId] = {
        voice: state.voice,
        camera: state.camera,
        screen: state.screen,
      };
    }
    return map;
  }, [mediaStates]);

  const localStreamsForRemote = useMemo(
    () => ({
      ...remote,
      [guestId]: {
        voice: localStreams.voice,
        camera: localStreams.camera,
        screen: localStreams.screen,
      },
    }),
    [remote, guestId, localStreams],
  );

  return {
    local,
    localStreams: localStreamsForRemote,
    remote,
    activeFlags,
    permissions,
    busy,
    audioBlocked,
    registerMedia,
    resumeAudio,
    toggleVoice,
    toggleCamera,
    toggleScreen,
    stopAll,
    hasScreenAudio: (userId: string) => {
      const stream = userId === guestId ? localStreams.screen : remote[userId]?.screen;
      return streamHasAudio(stream ?? null);
    },
  };
}

/** addTransceiver wrapper that keeps TypeScript's DOM types happy in tests. */
function pcAddTransceiver(entry: PeerEntry, kind: 'audio' | 'video') {
  entry.pc.addTransceiver(kind, { direction: 'sendrecv' });
}
