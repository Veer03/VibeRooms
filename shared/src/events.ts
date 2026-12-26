import type {
  BannedUser,
  ChatMessage,
  ExtensionHelloResult,
  LocalFileControl,
  LocalFileState,
  MediaState,
  NetflixCodeResult,
  NetflixPairResult,
  NetflixResumeResult,
  NetflixSyncAction,
  NetflixSyncPayload,
  QueueItem,
  RoomMember,
  RoomState,
  PlaybackState,
  Reaction,
  Report,
  ReportTarget,
  RoomSettings,
  RtcSignal,
  SkipVoteState,
} from './types.js';

export type ClientToServerEvents = {
  'room:join': (
    payload: { roomId: string; guestId: string; guestSecret: string; nickname: string },
    ack?: (state: RoomState | null) => void,
  ) => void;
  'room:leave': (payload: { roomId: string }) => void;
  'room:delete': (
    payload: { roomId: string },
    ack?: (result: { ok: boolean; error?: string }) => void,
  ) => void;
  'chat:send': (payload: { roomId: string; body: string }, ack?: (result: { ok: boolean; error?: string }) => void) => void;
  'queue:add': (
    payload: { roomId: string; link: string },
    ack?: (result: { ok: boolean; error?: string }) => void,
  ) => void;
  'queue:addQuery': (
    payload: { roomId: string; query: string },
    ack?: (result: { ok: boolean; error?: string }) => void,
  ) => void;
  'queue:vote': (
    payload: { roomId: string; queueItemId: string; value: 1 | -1 },
    ack?: (result: { ok: boolean; error?: string; score?: number }) => void,
  ) => void;
  'queue:remove': (
    payload: { roomId: string; queueItemId: string },
    ack?: (result: { ok: boolean; error?: string }) => void,
  ) => void;
  'playback:skipVote': (
    payload: { roomId: string },
    ack?: (result: { ok: boolean; error?: string } & Partial<SkipVoteState>) => void,
  ) => void;
  'playback:pause': (
    payload: { roomId: string },
    ack?: (result: { ok: boolean; error?: string }) => void,
  ) => void;
  'playback:resume': (
    payload: { roomId: string },
    ack?: (result: { ok: boolean; error?: string }) => void,
  ) => void;
  'playback:broken': (payload: { roomId: string; songId: string; code: number }) => void;
  'reaction:send': (payload: { roomId: string; emoji: string }) => void;
  'report:create': (
    payload: {
      roomId: string;
      targetType: ReportTarget;
      targetId: string;
      reason: string;
    },
    ack?: (result: { ok: boolean; error?: string }) => void,
  ) => void;
  'mod:kick': (
    payload: { roomId: string; userId: string },
    ack?: (result: { ok: boolean; error?: string }) => void,
  ) => void;
  'mod:ban': (
    payload: { roomId: string; userId: string },
    ack?: (result: { ok: boolean; error?: string }) => void,
  ) => void;
  'mod:unban': (
    payload: { roomId: string; userId: string },
    ack?: (result: { ok: boolean; error?: string }) => void,
  ) => void;
  'mod:role': (
    payload: { roomId: string; userId: string; role: 'mod' | 'member' },
    ack?: (result: { ok: boolean; error?: string }) => void,
  ) => void;
  'mod:transferHost': (
    payload: { roomId: string; userId: string },
    ack?: (result: { ok: boolean; error?: string }) => void,
  ) => void;
  'mod:inbox': (
    payload: { roomId: string },
    ack?: (result: { ok: boolean; error?: string; reports?: Report[]; bans?: BannedUser[] }) => void,
  ) => void;
  'chat:delete': (
    payload: { roomId: string; messageId: string },
    ack?: (result: { ok: boolean; error?: string }) => void,
  ) => void;
  'report:dismiss': (
    payload: { roomId: string; reportId: string },
    ack?: (result: { ok: boolean; error?: string }) => void,
  ) => void;
  'room:settings': (
    payload: { roomId: string; settings: Partial<RoomSettings> },
    ack?: (result: { ok: boolean; error?: string }) => void,
  ) => void;
  /** Publish this member's current mic/camera/screen/file state (permission-checked). */
  'media:state': (
    payload: { roomId: string; voice: boolean; camera: boolean; screen: boolean; file?: boolean },
    ack?: (result: { ok: boolean; error?: string; media?: MediaState[] }) => void,
  ) => void;
  /** Host/mod: start sharing a video picked from this device. The file itself is never uploaded. */
  'file:start': (
    payload: { roomId: string; title: string; durationMs: number },
    ack?: (result: { ok: boolean; error?: string; file?: LocalFileState }) => void,
  ) => void;
  /** File owner: report the real playback position/status of the local video. */
  'file:sync': (
    payload: { roomId: string; positionMs: number; status: 'playing' | 'paused' },
    ack?: (result: { ok: boolean; error?: string }) => void,
  ) => void;
  /** Host/mod: play, pause, seek, or stop the active local file. */
  'file:control': (
    payload: { roomId: string; control: LocalFileControl },
    ack?: (result: { ok: boolean; error?: string }) => void,
  ) => void;
  /** Host/mod: stop the active local file for everyone. */
  'file:stop': (
    payload: { roomId: string },
    ack?: (result: { ok: boolean; error?: string }) => void,
  ) => void;
  /** Host-only: drop every microphone in the room without changing the policy. */
  'media:muteAll': (
    payload: { roomId: string },
    ack?: (result: { ok: boolean; error?: string }) => void,
  ) => void;
  /** Relay an offer/answer/ICE candidate to one other member of the same room. */
  'rtc:signal': (
    payload: { roomId: string; targetId: string; signal: RtcSignal },
    ack?: (result: { ok: boolean; error?: string }) => void,
  ) => void;
  /** Private-room member: create a one-time pairing code for the Netflix extension. */
  'netflix:code': (
    payload: { roomId: string },
    ack?: (result: NetflixCodeResult) => void,
  ) => void;
  /** Extension: redeem a pairing code and join as the same guest identity. */
  'netflix:pair': (
    payload: { code: string },
    ack?: (result: NetflixPairResult) => void,
  ) => void;
  /** Extension: reconnect with a stored session token after a disconnect. */
  'netflix:resume': (
    payload: { token: string },
    ack?: (result: NetflixResumeResult) => void,
  ) => void;
  /** Extension: end the stored session and leave the room socket. */
  'netflix:unpair': (
    payload: { token: string },
    ack?: (result: { ok: boolean; error?: string }) => void,
  ) => void;
  /** Extension: relay a Netflix play/pause/seek update to the rest of a private room. */
  'netflix:sync': (
    payload: {
      roomId: string;
      action: NetflixSyncAction;
      positionMs: number;
      playing: boolean;
    },
    ack?: (result: { ok: boolean; error?: string }) => void,
  ) => void;
  'time:ping': (payload: { t0: number }, ack?: (res: { t0: number; serverNow: number }) => void) => void;
  /** Extension: report its running version and learn the latest published version. */
  'extension:hello': (
    payload: { version: string },
    ack?: (result: ExtensionHelloResult) => void,
  ) => void;
};

export type ServerToClientEvents = {
  'room:state': (state: RoomState) => void;
  'room:members': (members: RoomMember[]) => void;
  'chat:message': (message: ChatMessage) => void;
  'queue:update': (queue: QueueItem[]) => void;
  'playback:update': (playback: PlaybackState) => void;
  'notice': (payload: { roomId?: string; text: string }) => void;
  'time:pong': (payload: { t0: number; serverNow: number }) => void;
  'playback:skipState': (payload: { roomId: string } & SkipVoteState) => void;
  'reaction': (payload: Reaction) => void;
  'room:settingsUpdated': (payload: { roomId: string; settings: RoomSettings }) => void;
  /** Current voice/camera/screen flags for everyone in the room. */
  'media:state': (payload: { roomId: string; media: MediaState[] }) => void;
  /** Active P2P local video state, or null when the stage is back to normal. */
  'file:state': (payload: { roomId: string; file: LocalFileState | null }) => void;
  /** A host/mod asked the file owner's player to play, pause, seek, or stop. */
  'file:control': (payload: { roomId: string; control: LocalFileControl }) => void;
  /** A WebRTC offer, answer, or ICE candidate from another room member. */
  'rtc:signal': (payload: { roomId: string; fromId: string; signal: RtcSignal }) => void;
  'room:kicked': (payload: { roomId: string; userId: string; reason: 'kicked' | 'banned' }) => void;
  'room:deleted': (payload: { roomId: string }) => void;
  'chat:delete': (payload: { roomId: string; messageId: string }) => void;
  /** A moderation-related change happened; mods should refresh their inbox. */
  'mod:changed': (payload: { roomId: string }) => void;
  /** A paired Netflix Sync client changed playback in a private room. */
  'netflix:state': (payload: NetflixSyncPayload) => void;
};
