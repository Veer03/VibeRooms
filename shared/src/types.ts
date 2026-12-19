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

export type RoomSettings = {
  whoCanAdd: 'everyone' | 'members' | 'host';
  slowModeSeconds: number;
  matureFilter: boolean;
  /** How many songs one person may have waiting in the queue at once. */
  maxSongsPerUser: number;
  /** Fraction of listeners that must vote to skip the current song (0–1). */
  skipThreshold: number;
};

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
