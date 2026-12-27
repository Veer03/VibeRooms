import { z } from 'zod';
import type { Socket } from 'socket.io';
import { EXTENSION_VERSION, EXTENSION_ZIP_FILENAME } from '@viberooms/shared';
import type { LocalFileControl, QueueItem, RtcSignal } from '@viberooms/shared';
import { config, parseClientOrigins } from '../config.js';
import type { VibeSocketServer } from './index.js';
import type { RoomRegistry } from '../rooms/RoomRegistry.js';
import { HOST_HANDOFF_GRACE_MS, QUEUE_ADD_RATE_LIMIT, type RoomEngine } from '../engine/RoomEngine.js';
import { MAX_QUEUE_LENGTH } from '../engine/QueueEngine.js';
import type { ResolvedSong } from '../sources/youtube.js';
import { YouTubeError } from '../sources/youtube.js';
import { AudiusError } from '../sources/audius.js';
import { JamendoError } from '../sources/jamendo.js';
import {
  resolveSongFromLinkWithFallback,
  resolveSongFromQueryWithFallback,
} from '../sources/musicResolver.js';
import { hashGuestSecret } from '../auth/guestCredential.js';
import { NetflixPairingStore } from './netflixPairing.js';

const extensionHelloSchema = z.object({
  version: z.string().trim().min(1).max(40),
});

/** First http(s) site origin from CLIENT_ORIGIN, where the latest ZIP is served. */
export function extensionDownloadUrl(clientOrigin: string): string | undefined {
  const origin = parseClientOrigins(clientOrigin).find((item) => /^https?:\/\//i.test(item));
  return origin ? `${origin}/${EXTENSION_ZIP_FILENAME}` : undefined;
}

const joinSchema = z.object({
  roomId: z.string().trim().min(1).max(80),
  guestId: z.string().trim().min(1).max(80),
  guestSecret: z.string().trim().min(8).max(200),
  nickname: z.string().trim().min(1).max(40),
});

const chatSchema = z.object({
  roomId: z.string().trim().min(1).max(80),
  body: z.string().trim().min(1).max(500),
});

const addSongSchema = z.object({
  roomId: z.string().trim().min(1).max(80),
  link: z.string().trim().min(1).max(500),
});

const addQuerySchema = z.object({
  roomId: z.string().trim().min(1).max(80),
  query: z.string().trim().min(1).max(200),
});

const voteSchema = z.object({
  roomId: z.string().trim().min(1).max(80),
  queueItemId: z.string().trim().min(1).max(80),
  value: z.union([z.literal(1), z.literal(-1)]),
});

const removeSchema = z.object({
  roomId: z.string().trim().min(1).max(80),
  queueItemId: z.string().trim().min(1).max(80),
});

const roomActionSchema = z.object({
  roomId: z.string().trim().min(1).max(80),
});

const reactionSchema = z.object({
  roomId: z.string().trim().min(1).max(80),
  emoji: z.string().trim().min(1).max(8),
});

const modSchema = z.object({
  roomId: z.string().trim().min(1).max(80),
  userId: z.string().trim().min(1).max(80),
});

const settingsSchema = z.object({
  roomId: z.string().trim().min(1).max(80),
  settings: z.object({
    whoCanAdd: z.enum(['everyone', 'members', 'host']).optional(),
    slowModeSeconds: z.number().optional(),
    matureFilter: z.boolean().optional(),
    maxSongsPerUser: z.number().optional(),
    skipThreshold: z.number().optional(),
    voiceAccess: z.enum(['off', 'host', 'everyone']).optional(),
    cameraAccess: z.enum(['off', 'everyone']).optional(),
    screenShareAccess: z.enum(['off', 'host', 'everyone']).optional(),
  }),
});

const mediaStateSchema = z.object({
  roomId: z.string().trim().min(1).max(80),
  voice: z.boolean(),
  camera: z.boolean(),
  screen: z.boolean(),
  file: z.boolean().optional(),
});

const fileStartSchema = z.object({
  roomId: z.string().trim().min(1).max(80),
  title: z.string().trim().min(1).max(200),
  durationMs: z.number().finite().min(0).max(86_400_000),
});

const fileSyncSchema = z.object({
  roomId: z.string().trim().min(1).max(80),
  positionMs: z.number().finite().min(0).max(86_400_000),
  status: z.enum(['playing', 'paused']),
});

const fileControlSchema = z.object({
  roomId: z.string().trim().min(1).max(80),
  control: z.discriminatedUnion('type', [
    z.object({ type: z.literal('play') }),
    z.object({ type: z.literal('pause') }),
    z.object({ type: z.literal('seek'), positionMs: z.number().finite().min(0).max(86_400_000) }),
    z.object({ type: z.literal('stop') }),
  ]),
});

const iceCandidateSchema = z.object({
  candidate: z.string().max(4_000),
  sdpMid: z.string().max(100).nullable().optional(),
  sdpMLineIndex: z.number().int().min(0).max(100).nullable().optional(),
  usernameFragment: z.string().max(200).nullable().optional(),
});

const rtcSignalSchema = z.object({
  roomId: z.string().trim().min(1).max(80),
  targetId: z.string().trim().min(1).max(80),
  signal: z.discriminatedUnion('type', [
    z.object({ type: z.literal('offer'), sdp: z.string().min(1).max(120_000) }),
    z.object({ type: z.literal('answer'), sdp: z.string().min(1).max(120_000) }),
    z.object({ type: z.literal('ice'), candidate: iceCandidateSchema.nullable() }),
  ]),
});

const reportSchema = z.object({
  roomId: z.string().trim().min(1).max(80),
  targetType: z.enum(['message', 'user', 'song', 'room']),
  targetId: z.string().trim().min(1).max(120),
  reason: z.string().trim().min(3).max(300),
});

const brokenSchema = z.object({
  roomId: z.string().trim().min(1).max(80),
  songId: z.string().trim().min(1).max(80),
  code: z.number().int(),
});

const chatDeleteSchema = z.object({
  roomId: z.string().trim().min(1).max(80),
  messageId: z.string().trim().min(1).max(80),
});

const roleSchema = z.object({
  roomId: z.string().trim().min(1).max(80),
  userId: z.string().trim().min(1).max(80),
  role: z.enum(['mod', 'member']),
});

const reportDismissSchema = z.object({
  roomId: z.string().trim().min(1).max(80),
  reportId: z.string().trim().min(1).max(80),
});

const netflixPairSchema = z.object({
  code: z.string().trim().min(1).max(32),
});

const netflixResumeSchema = z.object({
  token: z.string().trim().min(16).max(200),
});

const netflixUnpairSchema = z.object({
  token: z.string().trim().min(1).max(200),
});

const netflixSyncSchema = z.object({
  roomId: z.string().trim().min(1).max(80),
  action: z.enum(['play', 'pause', 'seek', 'sync']),
  positionMs: z.number().finite().min(0).max(86_400_000),
  playing: z.boolean(),
});

type RoomSocketData = {
  /** roomId -> guestId this socket joined that room as (identity is per-room). */
  joinedRooms?: Map<string, string>;
  lastReactionAt?: number;
  lastReportAt?: number;
  lastFileSyncAt?: number;
  lastNetflixSyncAt?: number;
  netflixPairAttempts?: { count: number; resetAt: number };
  addTimes?: number[];
  eventRate?: { count: number; resetAt: number };
};

/** Bound aggregate event traffic per connection, including events without their own limiter. */
const SOCKET_EVENT_LIMIT = 1_200;
const SOCKET_EVENT_WINDOW_MS = 60_000;

export function allowSocketEvent(
  data: RoomSocketData,
  now = Date.now(),
): boolean {
  const bucket = data.eventRate;
  if (!bucket || now >= bucket.resetAt) {
    data.eventRate = { count: 1, resetAt: now + SOCKET_EVENT_WINDOW_MS };
    return true;
  }
  if (bucket.count >= SOCKET_EVENT_LIMIT) return false;
  bucket.count += 1;
  return true;
}

function joinedIdentity(data: RoomSocketData, roomId: string): string | undefined {
  return data.joinedRooms?.get(roomId);
}

/** Limit provider lookups per socket before we hit YouTube/Audius/Jamendo. */
function allowAddAttempt(data: RoomSocketData, now = Date.now()): boolean {
  const recent = (data.addTimes ?? []).filter(
    (time) => now - time < QUEUE_ADD_RATE_LIMIT.windowMs,
  );
  if (recent.length >= QUEUE_ADD_RATE_LIMIT.maxAdds) {
    data.addTimes = recent;
    return false;
  }
  recent.push(now);
  data.addTimes = recent;
  return true;
}

/** Limit pairing-code guesses per socket before the 10-minute expiry does its job. */
function allowNetflixPairAttempt(data: RoomSocketData, now = Date.now()): boolean {
  const bucket = data.netflixPairAttempts;
  if (!bucket || now >= bucket.resetAt) {
    data.netflixPairAttempts = { count: 1, resetAt: now + 60_000 };
    return true;
  }
  if (bucket.count >= 10) return false;
  bucket.count += 1;
  return true;
}

export type RoomHandlerDeps = {
  resolveLink: (link: string) => Promise<ResolvedSong>;
  searchSong: (query: string) => Promise<ResolvedSong>;
};

const defaultDeps: RoomHandlerDeps = {
  resolveLink: resolveSongFromLinkWithFallback,
  searchSong: resolveSongFromQueryWithFallback,
};

export function attachRoomHandlers(
  io: VibeSocketServer,
  registry: RoomRegistry,
  deps: RoomHandlerDeps = defaultDeps,
) {
  const netflix = new NetflixPairingStore();

  io.on('connection', (socket) => {
    const data = socket.data as RoomSocketData;
    if (!data.joinedRooms) data.joinedRooms = new Map();

    socket.use(([event], next) => {
      if (!allowSocketEvent(data)) {
        socket.emit('notice', { text: 'Too many requests. Please slow down.' });
        const error = new Error('Socket event rate limit exceeded');
        (error as Error & { data?: { event?: string } }).data = { event: String(event) };
        next(error);
        return;
      }
      next();
    });

    socket.on('extension:hello', (payload, ack) => {
      const parsed = extensionHelloSchema.safeParse(payload);
      if (!parsed.success) {
        ack?.({ ok: false });
        return;
      }
      const downloadUrl = extensionDownloadUrl(config.CLIENT_ORIGIN);
      ack?.({
        ok: true,
        latestVersion: EXTENSION_VERSION,
        ...(downloadUrl ? { downloadUrl } : {}),
      });
    });

    socket.on('room:join', (payload, ack) => {
      const parsed = joinSchema.safeParse(payload);
      if (!parsed.success) {
        socket.emit('notice', { text: 'Could not join room: invalid request' });
        ack?.(null);
        return;
      }

      const engine = registry.get(parsed.data.roomId);
      if (!engine) {
        socket.emit('notice', { text: 'Room not found' });
        ack?.(null);
        return;
      }

      const previousIdentity = joinedIdentity(data, parsed.data.roomId);
      if (previousIdentity && previousIdentity !== parsed.data.guestId) {
        leaveRoom(io, registry, socket, parsed.data.roomId);
      }

      const result = engine.join({
        userId: parsed.data.guestId,
        nickname: parsed.data.nickname,
        credentialHash: hashGuestSecret(parsed.data.guestSecret),
      });
      if (!result.ok) {
        socket.emit('notice', { text: result.error });
        ack?.(null);
        return;
      }

      data.joinedRooms!.set(parsed.data.roomId, parsed.data.guestId);
      socket.join(parsed.data.roomId);

      const lastMessage = engine.getMessages().at(-1);
      if (lastMessage?.system) {
        socket.to(parsed.data.roomId).emit('chat:message', lastMessage);
      }

      io.to(parsed.data.roomId).emit('room:members', engine.getMembers());
      io.to(parsed.data.roomId).emit('media:state', {
        roomId: parsed.data.roomId,
        media: engine.getMediaStates(),
      });
      ack?.(engine.snapshot());
    });

    socket.on('room:leave', (payload) => {
      const roomId = typeof payload?.roomId === 'string' ? payload.roomId : '';
      leaveRoom(io, registry, socket, roomId);
    });

    socket.on('room:delete', async (payload, ack) => {
      const parsed = roomActionSchema.safeParse(payload);
      const engine = parsed.success ? registry.get(parsed.data.roomId) : undefined;
      const guestId = parsed.success ? joinedIdentity(data, parsed.data.roomId) : undefined;
      if (!parsed.success || !engine || !guestId) {
        ack?.({ ok: false, error: 'Could not delete this room' });
        return;
      }
      if (!engine.isHost(guestId)) {
        ack?.({ ok: false, error: 'Only the host can delete this room' });
        return;
      }

      const roomId = parsed.data.roomId;
      let deleted: boolean;
      try {
        deleted = await registry.delete(roomId);
      } catch (error) {
        console.error(`[room] could not delete room ${roomId}`, error);
        ack?.({ ok: false, error: 'Could not delete this room' });
        return;
      }
      if (!deleted) {
        ack?.({ ok: false, error: 'Room not found' });
        return;
      }
      io.to(roomId).emit('room:deleted', { roomId });
      netflix.clearRoom(roomId);
      clearRoom(io, roomId);
      ack?.({ ok: true });
    });

    socket.on('chat:send', (payload, ack) => {
      const parsed = chatSchema.safeParse(payload);
      if (!parsed.success) {
        ack?.({ ok: false, error: 'Invalid message' });
        return;
      }

      const engine = registry.get(parsed.data.roomId);
      if (!engine) {
        ack?.({ ok: false, error: 'Room not found' });
        return;
      }

      const guestId = parsed.success ? joinedIdentity(data, parsed.data.roomId) : undefined;
      if (!guestId) {
        ack?.({ ok: false, error: 'Join the room before chatting' });
        return;
      }

      const result = engine.addMessage({ userId: guestId, body: parsed.data.body });
      if (!result.ok) {
        ack?.({ ok: false, error: result.error });
        return;
      }

      io.to(parsed.data.roomId).emit('chat:message', result.value);
      ack?.({ ok: true });
    });

    socket.on('queue:add', async (payload, ack) => {
      const parsed = addSongSchema.safeParse(payload);
      if (!parsed.success) {
        ack?.({ ok: false, error: 'Paste a valid YouTube link' });
        return;
      }
      if (!allowAddAttempt(data)) {
        ack?.({ ok: false, error: 'You are adding songs too fast' });
        return;
      }
      await resolveAndQueue(io, registry, data, deps.resolveLink, parsed.data.link, parsed.data.roomId, ack);
    });

    socket.on('queue:addQuery', async (payload, ack) => {
      const parsed = addQuerySchema.safeParse(payload);
      if (!parsed.success) {
        ack?.({ ok: false, error: 'Pick a song to add' });
        return;
      }
      if (!allowAddAttempt(data)) {
        ack?.({ ok: false, error: 'You are adding songs too fast' });
        return;
      }
      await resolveAndQueue(io, registry, data, deps.searchSong, parsed.data.query, parsed.data.roomId, ack);
    });

    socket.on('queue:vote', (payload, ack) => {
      const parsed = voteSchema.safeParse(payload);
      const engine = parsed.success ? registry.get(parsed.data.roomId) : undefined;
      const guestId = parsed.success ? joinedIdentity(data, parsed.data.roomId) : undefined;
      if (!parsed.success || !engine || !guestId) {
        ack?.({ ok: false, error: 'Could not vote' });
        return;
      }

      const result = engine.vote({
        queueItemId: parsed.data.queueItemId,
        userId: guestId,
        value: parsed.data.value,
      });
      if (!result.ok) {
        ack?.({ ok: false, error: result.error });
        return;
      }
      broadcastQueue(io, parsed.data.roomId, engine.getQueue());
      ack?.({ ok: true, score: result.value.score });
    });

    socket.on('queue:remove', (payload, ack) => {
      const parsed = removeSchema.safeParse(payload);
      const engine = parsed.success ? registry.get(parsed.data.roomId) : undefined;
      const guestId = parsed.success ? joinedIdentity(data, parsed.data.roomId) : undefined;
      if (!parsed.success || !engine || !guestId) {
        ack?.({ ok: false, error: 'Could not remove that song' });
        return;
      }

      const result = engine.removeFromQueue(parsed.data.queueItemId, guestId);
      if (!result.ok) {
        ack?.({ ok: false, error: result.error });
        return;
      }
      broadcastQueue(io, parsed.data.roomId, engine.getQueue());
      ack?.({ ok: true });
    });

    socket.on('playback:skipVote', (payload, ack) => {
      const parsed = roomActionSchema.safeParse(payload);
      const engine = parsed.success ? registry.get(parsed.data.roomId) : undefined;
      const guestId = parsed.success ? joinedIdentity(data, parsed.data.roomId) : undefined;
      if (!parsed.success || !engine || !guestId) {
        ack?.({ ok: false, error: 'Could not vote to skip' });
        return;
      }

      const result = engine.castSkipVote(guestId);
      if (!result.ok) {
        ack?.({ ok: false, error: result.error });
        return;
      }

      const skipped = result.value.votes >= result.value.needed;
      io.to(parsed.data.roomId).emit('playback:skipState', { roomId: parsed.data.roomId, ...result.value });
      if (skipped) {
        broadcastQueue(io, parsed.data.roomId, engine.getQueue());
        io.to(parsed.data.roomId).emit('playback:update', engine.getPlayback());
        io.to(parsed.data.roomId).emit('notice', { text: 'The room voted to skip this song' });
      }
      ack?.({ ok: true, ...result.value });
    });

    socket.on('playback:pause', (payload, ack) => {
      const parsed = roomActionSchema.safeParse(payload);
      const engine = parsed.success ? registry.get(parsed.data.roomId) : undefined;
      const guestId = parsed.success ? joinedIdentity(data, parsed.data.roomId) : undefined;
      if (!parsed.success || !engine || !guestId) {
        ack?.({ ok: false, error: 'Could not pause' });
        return;
      }
      const result = engine.pause(guestId);
      if (!result.ok) {
        ack?.({ ok: false, error: result.error });
        return;
      }
      io.to(parsed.data.roomId).emit('playback:update', result.value);
      ack?.({ ok: true });
    });

    socket.on('playback:resume', (payload, ack) => {
      const parsed = roomActionSchema.safeParse(payload);
      const engine = parsed.success ? registry.get(parsed.data.roomId) : undefined;
      const guestId = parsed.success ? joinedIdentity(data, parsed.data.roomId) : undefined;
      if (!parsed.success || !engine || !guestId) {
        ack?.({ ok: false, error: 'Could not resume' });
        return;
      }
      const result = engine.resume(guestId);
      if (!result.ok) {
        ack?.({ ok: false, error: result.error });
        return;
      }
      io.to(parsed.data.roomId).emit('playback:update', result.value);
      ack?.({ ok: true });
    });

    socket.on('reaction:send', (payload) => {
      const parsed = reactionSchema.safeParse(payload);
      const engine = parsed.success ? registry.get(parsed.data.roomId) : undefined;
      const guestId = parsed.success ? joinedIdentity(data, parsed.data.roomId) : undefined;
      if (!parsed.success || !engine || !guestId) return;
      const now = Date.now();
      if (now - (data.lastReactionAt ?? 0) < 1_200) return;
      const member = engine.getMembers().find((m) => m.userId === guestId);
      if (!member) return;
      data.lastReactionAt = now;
      io.to(parsed.data.roomId).emit('reaction', {
        roomId: parsed.data.roomId,
        userId: guestId,
        nickname: member.nickname,
        emoji: parsed.data.emoji,
        at: now,
      });
    });

    socket.on('mod:kick', moderate('kick'));
    socket.on('mod:ban', moderate('ban'));

    socket.on('mod:unban', (payload, ack) => {
      const parsed = modSchema.safeParse(payload);
      const engine = parsed.success ? registry.get(parsed.data.roomId) : undefined;
      const guestId = parsed.success ? joinedIdentity(data, parsed.data.roomId) : undefined;
      if (!parsed.success || !engine || !guestId) {
        ack?.({ ok: false, error: 'Could not unban that person' });
        return;
      }
      const result = engine.unbanMember(parsed.data.userId, guestId);
      if (!result.ok) {
        ack?.({ ok: false, error: result.error });
        return;
      }
      io.to(parsed.data.roomId).emit('mod:changed', { roomId: parsed.data.roomId });
      io.to(parsed.data.roomId).emit('notice', {
        text: `${result.value.nickname} was unbanned`,
      });
      ack?.({ ok: true });
    });

    socket.on('mod:role', (payload, ack) => {
      const parsed = roleSchema.safeParse(payload);
      const engine = parsed.success ? registry.get(parsed.data.roomId) : undefined;
      const guestId = parsed.success ? joinedIdentity(data, parsed.data.roomId) : undefined;
      if (!parsed.success || !engine || !guestId) {
        ack?.({ ok: false, error: 'Could not change that role' });
        return;
      }
      const result = engine.setMemberRole(parsed.data.userId, guestId, parsed.data.role);
      if (!result.ok) {
        ack?.({ ok: false, error: result.error });
        return;
      }
      const roomId = parsed.data.roomId;
      io.to(roomId).emit('room:members', engine.getMembers());
      io.to(roomId).emit('mod:changed', { roomId });
      io.to(roomId).emit('media:state', { roomId, media: engine.getMediaStates() });
      io.to(roomId).emit('file:state', { roomId, file: engine.getLocalFile() });
      io.to(roomId).emit('notice', {
        text:
          parsed.data.role === 'mod'
            ? `${result.value.nickname} is now a moderator`
            : `${result.value.nickname} is no longer a moderator`,
      });
      ack?.({ ok: true });
    });

    socket.on('mod:transferHost', (payload, ack) => {
      const parsed = modSchema.safeParse(payload);
      const engine = parsed.success ? registry.get(parsed.data.roomId) : undefined;
      const guestId = parsed.success ? joinedIdentity(data, parsed.data.roomId) : undefined;
      if (!parsed.success || !engine || !guestId) {
        ack?.({ ok: false, error: 'Could not transfer host' });
        return;
      }
      const result = engine.transferHost(parsed.data.userId, guestId);
      if (!result.ok) {
        ack?.({ ok: false, error: result.error });
        return;
      }
      const roomId = parsed.data.roomId;
      io.to(roomId).emit('room:members', engine.getMembers());
      io.to(roomId).emit('mod:changed', { roomId });
      io.to(roomId).emit('media:state', { roomId, media: engine.getMediaStates() });
      io.to(roomId).emit('file:state', { roomId, file: engine.getLocalFile() });
      io.to(roomId).emit('notice', { text: `${result.value.nickname} is now the host` });
      ack?.({ ok: true });
    });

    socket.on('mod:inbox', (payload, ack) => {
      const parsed = roomActionSchema.safeParse(payload);
      const engine = parsed.success ? registry.get(parsed.data.roomId) : undefined;
      const guestId = parsed.success ? joinedIdentity(data, parsed.data.roomId) : undefined;
      if (!parsed.success || !engine || !guestId || !engine.isMod(guestId)) {
        ack?.({ ok: false, error: 'Only hosts and mods can view reports' });
        return;
      }
      ack?.({ ok: true, reports: engine.getReports(), bans: engine.getBans() });
    });

    socket.on('chat:delete', (payload, ack) => {
      const parsed = chatDeleteSchema.safeParse(payload);
      const engine = parsed.success ? registry.get(parsed.data.roomId) : undefined;
      const guestId = parsed.success ? joinedIdentity(data, parsed.data.roomId) : undefined;
      if (!parsed.success || !engine || !guestId) {
        ack?.({ ok: false, error: 'Could not delete that message' });
        return;
      }
      const result = engine.deleteMessage(parsed.data.messageId, guestId);
      if (!result.ok) {
        ack?.({ ok: false, error: result.error });
        return;
      }
      io.to(parsed.data.roomId).emit('chat:delete', {
        roomId: parsed.data.roomId,
        messageId: parsed.data.messageId,
      });
      ack?.({ ok: true });
    });

    socket.on('report:dismiss', (payload, ack) => {
      const parsed = reportDismissSchema.safeParse(payload);
      const engine = parsed.success ? registry.get(parsed.data.roomId) : undefined;
      const guestId = parsed.success ? joinedIdentity(data, parsed.data.roomId) : undefined;
      if (!parsed.success || !engine || !guestId) {
        ack?.({ ok: false, error: 'Could not dismiss that report' });
        return;
      }
      const result = engine.dismissReport(parsed.data.reportId, guestId);
      if (!result.ok) {
        ack?.({ ok: false, error: result.error });
        return;
      }
      io.to(parsed.data.roomId).emit('mod:changed', { roomId: parsed.data.roomId });
      ack?.({ ok: true });
    });

    function moderate(action: 'kick' | 'ban') {
      return (payload: unknown, ack?: (result: { ok: boolean; error?: string }) => void) => {
        const parsed = modSchema.safeParse(payload);
        const engine = parsed.success ? registry.get(parsed.data.roomId) : undefined;
        const guestId = parsed.success ? joinedIdentity(data, parsed.data.roomId) : undefined;
        if (!parsed.success || !engine || !guestId) {
          ack?.({ ok: false, error: 'Could not update that person' });
          return;
        }

        const result =
          action === 'kick'
            ? engine.kickMember(parsed.data.userId, guestId)
            : engine.banMember(parsed.data.userId, guestId);
        if (!result.ok) {
          ack?.({ ok: false, error: result.error });
          return;
        }

        const roomId = parsed.data.roomId;
        const targetId = parsed.data.userId;
        const reason = action === 'kick' ? 'kicked' : 'banned';
        // A kicked/banned guest's paired extension must not silently reconnect.
        netflix.removeGuest(roomId, targetId);
        io.to(roomId).emit('room:kicked', { roomId, userId: targetId, reason });
        forceLeave(io, registry, roomId, targetId);
        io.to(roomId).emit('room:members', engine.getMembers());
        io.to(roomId).emit('mod:changed', { roomId });
        io.to(roomId).emit('media:state', { roomId, media: engine.getMediaStates() });
        io.to(roomId).emit('file:state', { roomId, file: engine.getLocalFile() });
        io.to(roomId).emit('notice', {
          text: `${result.value.nickname} was ${reason === 'banned' ? 'banned' : 'removed'}`,
        });
        ack?.({ ok: true });
      };
    }

    socket.on('room:settings', (payload, ack) => {
      const parsed = settingsSchema.safeParse(payload);
      const engine = parsed.success ? registry.get(parsed.data.roomId) : undefined;
      const guestId = parsed.success ? joinedIdentity(data, parsed.data.roomId) : undefined;
      if (!parsed.success || !engine || !guestId) {
        ack?.({ ok: false, error: 'Could not update settings' });
        return;
      }
      const result = engine.updateSettings(guestId, parsed.data.settings);
      if (!result.ok) {
        ack?.({ ok: false, error: result.error });
        return;
      }
      io.to(parsed.data.roomId).emit('room:settingsUpdated', {
        roomId: parsed.data.roomId,
        settings: result.value,
      });
      // Changing a policy may have revoked microphones, cameras, or shares.
      io.to(parsed.data.roomId).emit('media:state', {
        roomId: parsed.data.roomId,
        media: engine.getMediaStates(),
      });
      ack?.({ ok: true });
    });

    socket.on('media:state', (payload, ack) => {
      const parsed = mediaStateSchema.safeParse(payload);
      const engine = parsed.success ? registry.get(parsed.data.roomId) : undefined;
      const guestId = parsed.success ? joinedIdentity(data, parsed.data.roomId) : undefined;
      if (!parsed.success || !engine || !guestId) {
        ack?.({ ok: false, error: 'Could not update your media' });
        return;
      }
      const result = engine.setMediaState(guestId, {
        voice: parsed.data.voice,
        camera: parsed.data.camera,
        screen: parsed.data.screen,
        file: parsed.data.file ?? false,
      });
      if (!result.ok) {
        ack?.({ ok: false, error: result.error });
        return;
      }
      const media = engine.getMediaStates();
      io.to(parsed.data.roomId).emit('media:state', { roomId: parsed.data.roomId, media });
      ack?.({ ok: true, media });
    });

    socket.on('media:muteAll', (payload, ack) => {
      const parsed = roomActionSchema.safeParse(payload);
      const engine = parsed.success ? registry.get(parsed.data.roomId) : undefined;
      const guestId = parsed.success ? joinedIdentity(data, parsed.data.roomId) : undefined;
      if (!parsed.success || !engine || !guestId) {
        ack?.({ ok: false, error: 'Could not mute everyone' });
        return;
      }
      const result = engine.muteAllMics(guestId);
      if (!result.ok) {
        ack?.({ ok: false, error: result.error });
        return;
      }
      const roomId = parsed.data.roomId;
      io.to(roomId).emit('media:state', { roomId, media: result.value });
      io.to(roomId).emit('notice', { roomId, text: 'The host muted everyone’s mic' });
      ack?.({ ok: true });
    });

    socket.on('file:start', (payload, ack) => {
      const parsed = fileStartSchema.safeParse(payload);
      const engine = parsed.success ? registry.get(parsed.data.roomId) : undefined;
      const guestId = parsed.success ? joinedIdentity(data, parsed.data.roomId) : undefined;
      if (!parsed.success || !engine || !guestId) {
        ack?.({ ok: false, error: 'Could not start that local video' });
        return;
      }
      const result = engine.startLocalFile(guestId, {
        title: parsed.data.title,
        durationMs: parsed.data.durationMs,
      });
      if (!result.ok) {
        ack?.({ ok: false, error: result.error });
        return;
      }
      const roomId = parsed.data.roomId;
      io.to(roomId).emit('file:state', { roomId, file: result.value });
      io.to(roomId).emit('media:state', { roomId, media: engine.getMediaStates() });
      io.to(roomId).emit('playback:update', engine.getPlayback());
      ack?.({ ok: true, file: result.value });
    });

    socket.on('file:sync', (payload, ack) => {
      const parsed = fileSyncSchema.safeParse(payload);
      const engine = parsed.success ? registry.get(parsed.data.roomId) : undefined;
      const guestId = parsed.success ? joinedIdentity(data, parsed.data.roomId) : undefined;
      if (!parsed.success || !engine || !guestId) {
        ack?.({ ok: false, error: 'Could not sync the local video' });
        return;
      }
      const now = Date.now();
      // Periodic syncs can arrive close together after a quick pause/seek;
      // drop bursts without treating them as an error for the player.
      if (now - (data.lastFileSyncAt ?? 0) < 120) {
        ack?.({ ok: true });
        return;
      }
      const result = engine.syncLocalFile(
        guestId,
        { positionMs: parsed.data.positionMs, status: parsed.data.status },
        now,
      );
      if (!result.ok) {
        ack?.({ ok: false, error: result.error });
        return;
      }
      data.lastFileSyncAt = now;
      const roomId = parsed.data.roomId;
      io.to(roomId).emit('file:state', { roomId, file: result.value });
      ack?.({ ok: true });
    });

    socket.on('file:control', (payload, ack) => {
      const parsed = fileControlSchema.safeParse(payload);
      const engine = parsed.success ? registry.get(parsed.data.roomId) : undefined;
      const guestId = parsed.success ? joinedIdentity(data, parsed.data.roomId) : undefined;
      if (!parsed.success || !engine || !guestId) {
        ack?.({ ok: false, error: 'Could not control the local video' });
        return;
      }
      const ownerId = engine.getLocalFile()?.ownerId;
      const result = engine.controlLocalFile(guestId, parsed.data.control);
      if (!result.ok) {
        ack?.({ ok: false, error: result.error });
        return;
      }
      const roomId = parsed.data.roomId;
      io.to(roomId).emit('file:state', { roomId, file: result.value.file });
      if (parsed.data.control.type === 'stop') {
        io.to(roomId).emit('media:state', { roomId, media: engine.getMediaStates() });
      } else if (ownerId && ownerId !== guestId) {
        emitFileControlToOwner(io, roomId, ownerId, result.value.control);
      }
      ack?.({ ok: true });
    });

    socket.on('file:stop', (payload, ack) => {
      const parsed = roomActionSchema.safeParse(payload);
      const engine = parsed.success ? registry.get(parsed.data.roomId) : undefined;
      const guestId = parsed.success ? joinedIdentity(data, parsed.data.roomId) : undefined;
      if (!parsed.success || !engine || !guestId) {
        ack?.({ ok: false, error: 'Could not stop the local video' });
        return;
      }
      const result = engine.controlLocalFile(guestId, { type: 'stop' });
      if (!result.ok) {
        ack?.({ ok: false, error: result.error });
        return;
      }
      const roomId = parsed.data.roomId;
      io.to(roomId).emit('file:state', { roomId, file: null });
      io.to(roomId).emit('media:state', { roomId, media: engine.getMediaStates() });
      ack?.({ ok: true });
    });

    socket.on('rtc:signal', (payload, ack) => {
      const parsed = rtcSignalSchema.safeParse(payload);
      const engine = parsed.success ? registry.get(parsed.data.roomId) : undefined;
      const guestId = parsed.success ? joinedIdentity(data, parsed.data.roomId) : undefined;
      if (!parsed.success || !engine || !guestId) {
        ack?.({ ok: false, error: 'Could not send that media signal' });
        return;
      }
      if (parsed.data.targetId === guestId) {
        ack?.({ ok: false, error: 'Cannot signal yourself' });
        return;
      }
      if (!engine.getMembers().some((member) => member.userId === parsed.data.targetId)) {
        ack?.({ ok: false, error: 'That person is no longer in the room' });
        return;
      }
      relaySignal(io, parsed.data.roomId, guestId, parsed.data.targetId, parsed.data.signal);
      ack?.({ ok: true });
    });

    socket.on('netflix:code', (payload, ack) => {
      const parsed = roomActionSchema.safeParse(payload);
      const engine = parsed.success ? registry.get(parsed.data.roomId) : undefined;
      const guestId = parsed.success ? joinedIdentity(data, parsed.data.roomId) : undefined;
      if (!parsed.success || !engine || !guestId) {
        ack?.({ ok: false, error: 'Join the room before starting Watch night' });
        return;
      }
      const member = engine.getMembers().find((entry) => entry.userId === guestId);
      if (!member) {
        ack?.({ ok: false, error: 'Join the room before starting Watch night' });
        return;
      }
      if (engine.getConfig().isPublic) {
        ack?.({ ok: false, error: 'VibeRooms Sync only works in private rooms' });
        return;
      }
      const created = netflix.createCode({
        roomId: parsed.data.roomId,
        guestId,
        nickname: member.nickname,
        credentialHash: engine.getCredentialHash(guestId),
      });
      ack?.({
        ok: true,
        code: created.code,
        expiresAt: created.expiresAt,
        roomId: parsed.data.roomId,
        roomName: engine.getConfig().name,
      });
    });

    socket.on('netflix:pair', (payload, ack) => {
      if (!allowNetflixPairAttempt(data)) {
        ack?.({ ok: false, error: 'Too many pairing attempts. Wait a minute and try again.' });
        return;
      }
      const parsed = netflixPairSchema.safeParse(payload);
      const record = parsed.success ? netflix.redeemCode(parsed.data.code) : null;
      if (!parsed.success || !record) {
        ack?.({ ok: false, error: 'That pairing code is invalid or has expired' });
        return;
      }
      const engine = registry.get(record.roomId);
      if (!engine) {
        ack?.({ ok: false, error: 'That room has closed' });
        return;
      }
      if (engine.getConfig().isPublic) {
        ack?.({ ok: false, error: 'VibeRooms Sync only works in private rooms' });
        return;
      }
      const joined = joinPairedClient(
        io,
        registry,
        socket,
        engine,
        record.roomId,
        record.guestId,
        record.nickname,
        record.credentialHash,
      );
      if (!joined.ok) {
        ack?.({ ok: false, error: joined.error });
        return;
      }
      const session = netflix.createSession({
        roomId: record.roomId,
        guestId: joined.member.userId,
        nickname: joined.member.nickname,
        credentialHash:
          record.credentialHash ?? engine.getCredentialHash(joined.member.userId),
      });
      ack?.({
        ok: true,
        token: session.token,
        roomId: record.roomId,
        roomName: engine.getConfig().name,
        guestId: joined.member.userId,
        nickname: joined.member.nickname,
        state: joined.snapshot,
        sync: netflix.getLatestSync(record.roomId),
      });
    });

    socket.on('netflix:resume', (payload, ack) => {
      const parsed = netflixResumeSchema.safeParse(payload);
      if (!parsed.success) {
        ack?.({ ok: false, error: 'This pairing has expired. Get a fresh code from the private room' });
        return;
      }
      const session = netflix.getSession(parsed.data.token);
      if (!session) {
        ack?.({ ok: false, error: 'This pairing has expired. Get a fresh code from the private room' });
        return;
      }
      const engine = registry.get(session.roomId);
      if (!engine) {
        netflix.deleteSession(session.token);
        ack?.({ ok: false, error: 'That room has closed' });
        return;
      }
      if (engine.getConfig().isPublic) {
        netflix.deleteSession(session.token);
        ack?.({ ok: false, error: 'VibeRooms Sync only works in private rooms' });
        return;
      }
      const joined = joinPairedClient(
        io,
        registry,
        socket,
        engine,
        session.roomId,
        session.guestId,
        session.nickname,
        session.credentialHash,
      );
      if (!joined.ok) {
        netflix.deleteSession(session.token);
        ack?.({ ok: false, error: joined.error });
        return;
      }
      session.nickname = joined.member.nickname;
      ack?.({
        ok: true,
        roomId: session.roomId,
        roomName: engine.getConfig().name,
        guestId: joined.member.userId,
        nickname: joined.member.nickname,
        state: joined.snapshot,
        sync: netflix.getLatestSync(session.roomId),
      });
    });

    socket.on('netflix:unpair', (payload, ack) => {
      const parsed = netflixUnpairSchema.safeParse(payload);
      if (!parsed.success) {
        ack?.({ ok: false, error: 'Could not disconnect VibeRooms Sync' });
        return;
      }
      const session = netflix.getSession(parsed.data.token);
      netflix.deleteSession(parsed.data.token);
      if (session && joinedIdentity(data, session.roomId) === session.guestId) {
        leaveRoom(io, registry, socket, session.roomId);
      }
      ack?.({ ok: true });
    });

    socket.on('netflix:sync', (payload, ack) => {
      const parsed = netflixSyncSchema.safeParse(payload);
      const engine = parsed.success ? registry.get(parsed.data.roomId) : undefined;
      const guestId = parsed.success ? joinedIdentity(data, parsed.data.roomId) : undefined;
      const member =
        engine && guestId ? engine.getMembers().find((entry) => entry.userId === guestId) : undefined;
      if (!parsed.success || !engine || !guestId || !member) {
        ack?.({ ok: false, error: 'Could not sync Netflix playback' });
        return;
      }
      if (engine.getConfig().isPublic) {
        ack?.({ ok: false, error: 'VibeRooms Sync only works in private rooms' });
        return;
      }
      const now = Date.now();
      // Native play/pause/seek events can arrive in a burst; keep one relay
      // per 200ms without surfacing the dropped update as an error.
      if (now - (data.lastNetflixSyncAt ?? 0) < 200) {
        ack?.({ ok: true });
        return;
      }
      data.lastNetflixSyncAt = now;
      const sync = {
        roomId: parsed.data.roomId,
        fromId: guestId,
        fromNickname: member.nickname,
        action: parsed.data.action,
        positionMs: Math.max(0, Math.round(parsed.data.positionMs)),
        playing: parsed.data.playing,
        at: now,
      };
      netflix.setLatestSync(sync);
      socket.to(parsed.data.roomId).emit('netflix:state', sync);
      ack?.({ ok: true });
    });

    socket.on('report:create', (payload, ack) => {
      const parsed = reportSchema.safeParse(payload);
      const engine = parsed.success ? registry.get(parsed.data.roomId) : undefined;
      const guestId = parsed.success ? joinedIdentity(data, parsed.data.roomId) : undefined;
      if (!parsed.success || !engine || !guestId) {
        ack?.({ ok: false, error: 'Could not send that report' });
        return;
      }
      const now = Date.now();
      if (now - (data.lastReportAt ?? 0) < 10_000) {
        ack?.({ ok: false, error: 'Please wait before reporting again' });
        return;
      }
      const result = engine.addReport({
        reporterId: guestId,
        targetType: parsed.data.targetType,
        targetId: parsed.data.targetId,
        reason: parsed.data.reason,
        now,
      });
      if (!result.ok) {
        ack?.({ ok: false, error: result.error });
        return;
      }
      data.lastReportAt = now;
      console.warn(
        `[report] room ${parsed.data.roomId} ${parsed.data.targetType} ${parsed.data.targetId}: ${parsed.data.reason}`,
      );
      notifyMods(io, engine, `New report from ${result.value.reporterNickname}: ${result.value.reason}`);
      io.to(parsed.data.roomId).emit('mod:changed', { roomId: parsed.data.roomId });
      ack?.({ ok: true });
    });

    socket.on('playback:broken', (payload) => {
      const parsed = brokenSchema.safeParse(payload);
      if (!parsed.success) return;
      const engine = registry.get(parsed.data.roomId);
      if (!engine) return;
      const guestId = joinedIdentity(data, parsed.data.roomId);
      if (!guestId || !engine.getMembers().some((member) => member.userId === guestId)) return;

      console.warn(`[playback] broken video ${parsed.data.songId} code ${parsed.data.code}`);
      if (engine.reportBroken(parsed.data.songId)) {
        broadcastQueue(io, parsed.data.roomId, engine.getQueue());
        io.to(parsed.data.roomId).emit('playback:update', engine.getPlayback());
        io.to(parsed.data.roomId).emit('notice', { text: 'That video could not play. Skipping…' });
      }
    });

    socket.on('disconnect', () => {
      for (const roomId of [...(data.joinedRooms?.keys() ?? [])]) {
        leaveRoom(io, registry, socket, roomId);
      }
      data.joinedRooms?.clear();
    });
  });
}

/** True when another socket is still joined to this room as the same guest. */
function hasOtherRoomSocket(
  io: VibeSocketServer,
  roomId: string,
  guestId: string,
  excludeSocketId: string,
): boolean {
  for (const target of io.sockets.sockets.values()) {
    if (target.id === excludeSocketId) continue;
    const targetData = target.data as RoomSocketData;
    if (joinedIdentity(targetData, roomId) !== guestId) continue;
    if (target.rooms.has(roomId)) return true;
  }
  return false;
}

function broadcastRoomMeta(
  io: VibeSocketServer,
  roomId: string,
  engine: RoomEngine,
) {
  io.to(roomId).emit('room:members', engine.getMembers());
  io.to(roomId).emit('media:state', { roomId, media: engine.getMediaStates() });
  io.to(roomId).emit('file:state', { roomId, file: engine.getLocalFile() });
}

async function resolveAndQueue(
  io: VibeSocketServer,
  registry: RoomRegistry,
  data: RoomSocketData,
  resolve: (value: string) => Promise<ResolvedSong>,
  value: string,
  roomId: string,
  ack?: (result: { ok: boolean; error?: string }) => void,
) {
  const engine = registry.get(roomId);
  const guestId = joinedIdentity(data, roomId);
  if (!engine) {
    ack?.({ ok: false, error: 'Room not found' });
    return;
  }
  if (!guestId) {
    ack?.({ ok: false, error: 'Join the room before adding songs' });
    return;
  }
  const member = engine.getMembers().find((m) => m.userId === guestId);
  if (!member) {
    ack?.({ ok: false, error: 'Join the room before adding songs' });
    return;
  }
  // Cheap checks before calling an external provider, so a full queue or a
  // blocked listener cannot burn YouTube/Audius quota.
  const settings = engine.getSettings();
  if (settings.whoCanAdd === 'host' && member.role !== 'host') {
    ack?.({ ok: false, error: 'Only the host can add songs right now' });
    return;
  }
  if (engine.getQueue().length >= MAX_QUEUE_LENGTH) {
    ack?.({ ok: false, error: 'The queue is full' });
    return;
  }
  const mine = engine.getQueue().filter((item) => item.addedBy === guestId).length;
  if (mine >= settings.maxSongsPerUser) {
    ack?.({
      ok: false,
      error: `You can only have ${settings.maxSongsPerUser} songs in the queue at once`,
    });
    return;
  }

  try {
    const resolved = await resolve(value);
    if (registry.get(roomId) !== engine) {
      ack?.({ ok: false, error: 'This room was closed' });
      return;
    }
    const added = engine.addSongToQueue({
      song: resolved.song,
      source: resolved.source,
      addedBy: guestId,
      addedByNickname: member.nickname,
    });
    if (!added.ok) {
      ack?.({ ok: false, error: added.error });
      return;
    }

    broadcastQueue(io, roomId, engine.getQueue());
    io.to(roomId).emit('playback:update', engine.getPlayback());
    io.to(roomId).emit('notice', { text: `${member.nickname} added ${resolved.song.title}` });
    ack?.({ ok: true });
  } catch (error) {
    const known =
      error instanceof YouTubeError || error instanceof AudiusError || error instanceof JamendoError;
    ack?.({ ok: false, error: known ? error.message : 'Could not add that song' });
  }
}

/** Remove every socket belonging to a guest from a room (after kick/ban). */
function forceLeave(io: VibeSocketServer, _registry: RoomRegistry, roomId: string, userId: string) {
  for (const target of io.sockets.sockets.values()) {
    const targetData = target.data as RoomSocketData;
    if (joinedIdentity(targetData, roomId) !== userId) continue;
    if (target.rooms.has(roomId)) target.leave(roomId);
    targetData.joinedRooms?.delete(roomId);
  }
}

/** Detach every socket from a room after it has been deleted. */
function clearRoom(io: VibeSocketServer, roomId: string) {
  for (const target of io.sockets.sockets.values()) {
    if (target.rooms.has(roomId)) target.leave(roomId);
    const targetData = target.data as RoomSocketData;
    targetData.joinedRooms?.delete(roomId);
  }
}

/** Keep more than one socket (e.g. VibeRooms tab + Netflix extension) on the same guest in a room. */
function joinPairedClient(
  io: VibeSocketServer,
  registry: RoomRegistry,
  socket: Socket,
  engine: RoomEngine,
  roomId: string,
  guestId: string,
  nickname: string,
  credentialHash?: string,
): { ok: true; member: ReturnType<RoomEngine['getMembers']>[number]; snapshot: ReturnType<RoomEngine['snapshot']> } | { ok: false; error: string } {
  const data = socket.data as RoomSocketData;
  const previousIdentity = joinedIdentity(data, roomId);
  if (previousIdentity && previousIdentity !== guestId) {
    leaveRoom(io, registry, socket, roomId);
  }
  const wasMember = engine.getMembers().some((member) => member.userId === guestId);
  const result = engine.joinPaired({ userId: guestId, nickname, credentialHash });
  if (!result.ok) return { ok: false, error: result.error };

  if (!data.joinedRooms) data.joinedRooms = new Map();
  data.joinedRooms.set(roomId, guestId);
  socket.join(roomId);

  if (!wasMember) {
    const lastMessage = engine.getMessages().at(-1);
    if (lastMessage?.system) socket.to(roomId).emit('chat:message', lastMessage);
    io.to(roomId).emit('room:members', engine.getMembers());
    io.to(roomId).emit('media:state', { roomId, media: engine.getMediaStates() });
    io.to(roomId).emit('file:state', { roomId, file: engine.getLocalFile() });
  }
  return { ok: true, member: result.value, snapshot: engine.snapshot() };
}

/** Forward a play/pause/seek request to every active socket of the file owner. */
function emitFileControlToOwner(
  io: VibeSocketServer,
  roomId: string,
  ownerId: string,
  control: LocalFileControl,
) {
  for (const target of io.sockets.sockets.values()) {
    const targetData = target.data as RoomSocketData;
    if (joinedIdentity(targetData, roomId) !== ownerId) continue;
    if (!target.rooms.has(roomId)) continue;
    target.emit('file:control', { roomId, control });
  }
}

/** Relay a WebRTC signal to every socket of one room member. */
function relaySignal(
  io: VibeSocketServer,
  roomId: string,
  fromId: string,
  targetId: string,
  signal: RtcSignal,
) {
  for (const target of io.sockets.sockets.values()) {
    const targetData = target.data as RoomSocketData;
    if (joinedIdentity(targetData, roomId) !== targetId) continue;
    if (!target.rooms.has(roomId)) continue;
    target.emit('rtc:signal', { roomId, fromId, signal });
  }
}

/** Send a moderation notice to hosts/mods only (or the room if it has nobody in charge). */
function notifyMods(io: VibeSocketServer, engine: RoomEngine, text: string) {
  const hostId = engine.getConfig().hostId;
  if (!hostId) {
    io.to(engine.id).emit('notice', { roomId: engine.id, text });
    return;
  }
  let delivered = false;
  for (const target of io.sockets.sockets.values()) {
    const targetData = target.data as RoomSocketData;
    const targetGuestId = joinedIdentity(targetData, engine.id);
    if (targetGuestId && engine.isMod(targetGuestId) && target.rooms.has(engine.id)) {
      delivered = true;
      target.emit('notice', { roomId: engine.id, text });
    }
  }
  if (!delivered) io.to(engine.id).emit('notice', { roomId: engine.id, text });
}

function broadcastQueue(io: VibeSocketServer, roomId: string, queue: QueueItem[]) {
  io.to(roomId).emit('queue:update', queue);
}

function leaveRoom(
  io: VibeSocketServer,
  registry: RoomRegistry,
  socket: Socket,
  roomId: string,
) {
  if (!roomId) return;
  const data = socket.data as RoomSocketData;
  const guestId = joinedIdentity(data, roomId);
  const engine = registry.get(roomId);
  if (!guestId) {
    socket.leave(roomId);
    return;
  }
  data.joinedRooms?.delete(roomId);
  socket.leave(roomId);
  if (!engine) {
    return;
  }
  // A guest can have both the VibeRooms tab and the paired extension socket.
  // Removing one socket must not kick the member while the other is still here.
  if (hasOtherRoomSocket(io, roomId, guestId, socket.id)) return;

  const wasHost = engine.getConfig().hostId === guestId;
  engine.leave(guestId);

  const lastMessage = engine.getMessages().at(-1);
  if (lastMessage?.system) {
    io.to(roomId).emit('chat:message', lastMessage);
  }
  broadcastRoomMeta(io, roomId, engine);
  if (wasHost && !engine.isEmpty()) {
    const seconds = Math.round(HOST_HANDOFF_GRACE_MS / 1000);
    io.to(roomId).emit('notice', {
      roomId,
      text: `Host left. A new host will be picked in ${seconds}s unless they return.`,
    });
  }
}
