export type RoomKind = 'listen' | 'watch' | 'mix';

export type MusicSourceId = 'youtube' | 'audius' | 'jamendo';

export type Playable = {
  source: MusicSourceId;
  sourceId: string;
  durationMs: number;
  embeddable: boolean;
  /** Direct audio stream for non-YouTube sources (e.g. Audius, Jamendo). */
  streamUrl?: string;
  /** Artwork/preview image for music-mode visuals (optional). */
  thumbnailUrl?: string | null;
};

export type RoomRole = 'host' | 'mod' | 'member';

/** Who may open a microphone. Voice works in every room, but only when allowed. */
export type VoiceAccess = 'off' | 'host' | 'everyone';
/** Cameras are private-room only. */
export type CameraAccess = 'off' | 'everyone';
/** Screen share is private-room only. */
export type ScreenShareAccess = 'off' | 'host' | 'everyone';

export type RoomSettings = {
  whoCanAdd: 'everyone' | 'members' | 'host';
  slowModeSeconds: number;
  matureFilter: boolean;
  /** How many songs one person may have waiting in the queue at once. */
  maxSongsPerUser: number;
  /** Fraction of listeners that must vote to skip the current song (0–1). */
  skipThreshold: number;
  /** Voice policy for this room. Defaults to off; host can open it up. */
  voiceAccess: VoiceAccess;
  /** Camera policy. Always off in public rooms. */
  cameraAccess: CameraAccess;
  /** Screen-share policy. Always off in public rooms. */
  screenShareAccess: ScreenShareAccess;
};

/** What the signed-in member is currently sending. Ephemeral — never persisted. */
export type MediaState = {
  userId: string;
  voice: boolean;
  camera: boolean;
  screen: boolean;
  /** True while this member is sharing a local video file over WebRTC. */
  file?: boolean;
  updatedAt: number;
};

export type MediaPermissions = {
  voice: boolean;
  camera: boolean;
  screen: boolean;
  /** Hosts and mods can share a local video in any room. */
  file?: boolean;
};

/** P2P local-file playing state. Ephemeral — the file never leaves the host's device. */
export type LocalFileStatus = 'playing' | 'paused';

export type LocalFileState = {
  ownerId: string;
  ownerNickname: string;
  title: string;
  durationMs: number;
  status: LocalFileStatus;
  /** Playback position at `updatedAt` (server clock, ms). */
  positionMs: number;
  updatedAt: number;
  /** Remote viewers allowed on the P2P stream. */
  maxViewers: number;
};

export type LocalFileControl =
  | { type: 'play' }
  | { type: 'pause' }
  | { type: 'seek'; positionMs: number }
  | { type: 'stop' };

/** Host-side stream quality cap. "auto" lets WebRTC adapt up to 1080p. */
export type LocalFileQuality = 'auto' | '1080p' | '720p' | '480p';

export type RtcIceCandidate = {
  candidate: string;
  sdpMid?: string | null;
  sdpMLineIndex?: number | null;
  usernameFragment?: string | null;
};

/** WebRTC signaling relayed peer-to-peer through the room socket channel. */
export type RtcSignal =
  | { type: 'offer'; sdp: string }
  | { type: 'answer'; sdp: string }
  | { type: 'ice'; candidate: RtcIceCandidate | null };

export type NowPlayingSummary = {
  title: string;
  artist: string;
  source: MusicSourceId;
  thumbnailUrl: string | null;
};

export type PublicRoom = {
  id: string;
  name: string;
  slug: string | null;
  kind: RoomKind;
  genre: string | null;
  language: string | null;
  isPublic: boolean;
  maxMembers: number;
  createdAt: string;
  listenerCount: number;
  /** Lightweight "what's playing" info so discovery cards can show artwork. */
  nowPlaying?: NowPlayingSummary | null;
};

export type ChatMessage = {
  id: string;
  roomId: string;
  userId: string;
  nickname: string;
  body: string;
  replyTo?: string | null;
  createdAt: number;
  system?: boolean;
};

export type RoomMember = {
  userId: string;
  nickname: string;
  role: RoomRole;
  joinedAt: number;
};

export type Song = {
  id: string;
  artist: string;
  title: string;
  mbid: string | null;
  language: string | null;
  genres: string[];
  blocked: boolean;
};

export type QueueItem = {
  id: string;
  roomId: string;
  song: Song;
  source: Playable;
  addedBy: string;
  addedByNickname: string;
  isAuto: boolean;
  score: number;
  createdAt: number;
};

export type PlaybackState = {
  status: 'idle' | 'playing' | 'paused';
  song: Song | null;
  source: Playable | null;
  startedAtServerMs: number | null;
  pausedPositionMs: number | null;
  addedByNickname?: string | null;
};

export type RoomState = {
  room: PublicRoom;
  members: RoomMember[];
  queue: QueueItem[];
  messages: ChatMessage[];
  playback: PlaybackState;
  settings: RoomSettings;
  /** Ephemeral voice/camera/screen flags for members currently on media. */
  media?: MediaState[];
  /** Active P2P local video, if the host/mod is sharing one from their device. */
  localFile?: LocalFileState | null;
  serverNow: number;
};

export type ReportTarget = 'message' | 'user' | 'song' | 'room';

export type Report = {
  id: string;
  roomId: string;
  reporterId: string;
  reporterNickname: string;
  targetType: ReportTarget;
  targetId: string;
  reason: string;
  createdAt: number;
};

export type SkipVoteState = {
  votes: number;
  needed: number;
};

export type BannedUser = {
  userId: string;
  nickname: string;
  bannedAt: number;
};

export type Reaction = {
  roomId: string;
  userId: string;
  nickname: string;
  emoji: string;
  at: number;
};

/** Playback actions relayed between paired Netflix Sync extension clients. */
export type NetflixSyncAction = 'play' | 'pause' | 'seek' | 'sync';

/** One playback sync update for a private room's Netflix party. */
export type NetflixSyncPayload = {
  roomId: string;
  fromId: string;
  fromNickname: string;
  action: NetflixSyncAction;
  /** Playback position at `at` (milliseconds). */
  positionMs: number;
  playing: boolean;
  /** Server clock time when the relay happened (ms). */
  at: number;
};

export type NetflixCodeResult = {
  ok: boolean;
  error?: string;
  code?: string;
  expiresAt?: number;
  roomId?: string;
  roomName?: string;
};

export type NetflixPairResult = {
  ok: boolean;
  error?: string;
  token?: string;
  roomId?: string;
  roomName?: string;
  guestId?: string;
  nickname?: string;
  state?: RoomState;
  sync?: NetflixSyncPayload | null;
};

/** Ack for `extension:hello`: the newest published extension version and ZIP link. */
export type ExtensionHelloResult = {
  ok: boolean;
  latestVersion?: string;
  downloadUrl?: string;
};

export type NetflixResumeResult = {
  ok: boolean;
  error?: string;
  roomId?: string;
  roomName?: string;
  guestId?: string;
  nickname?: string;
  state?: RoomState;
  sync?: NetflixSyncPayload | null;
};
