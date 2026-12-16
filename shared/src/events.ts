import type {
  ChatMessage,
  QueueItem,
  RoomMember,
  RoomState,
  PlaybackState,
  Reaction,
  SkipVoteState,
} from './types.js';

export type ClientToServerEvents = {
  'room:join': (payload: { roomId: string; guestId: string; nickname: string }, ack?: (state: RoomState | null) => void) => void;
  'room:leave': (payload: { roomId: string }) => void;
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
  'report:create': (payload: { targetType: string; targetId: string; reason: string }) => void;
  'time:ping': (payload: { t0: number }, ack?: (res: { t0: number; serverNow: number }) => void) => void;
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
};
