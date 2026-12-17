import { z } from 'zod';
import type { Socket } from 'socket.io';
import type { QueueItem } from '@viberooms/shared';
import type { VibeSocketServer } from './index.js';
import type { RoomRegistry } from '../rooms/RoomRegistry.js';
import { HOST_HANDOFF_GRACE_MS, type RoomEngine } from '../engine/RoomEngine.js';
import type { ResolvedSong } from '../sources/youtube.js';
import {
  resolveSongFromLinkWithFallback,
  resolveSongFromQueryWithFallback,
} from '../sources/musicResolver.js';

const joinSchema = z.object({
  roomId: z.string().trim().min(1).max(80),
  guestId: z.string().trim().min(1).max(80),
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
  }),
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

type RoomSocketData = {
  joinedRooms?: Set<string>;
  guestId?: string;
  lastReactionAt?: number;
  lastReportAt?: number;
};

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
  io.on('connection', (socket) => {
    const data = socket.data as RoomSocketData;
    if (!data.joinedRooms) data.joinedRooms = new Set();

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

      const result = engine.join({ userId: parsed.data.guestId, nickname: parsed.data.nickname });
      if (!result.ok) {
        socket.emit('notice', { text: result.error });
        ack?.(null);
        return;
      }

      data.guestId = parsed.data.guestId;
      data.joinedRooms!.add(parsed.data.roomId);
      socket.join(parsed.data.roomId);

      const lastMessage = engine.getMessages().at(-1);
      if (lastMessage?.system) {
        socket.to(parsed.data.roomId).emit('chat:message', lastMessage);
      }

      io.to(parsed.data.roomId).emit('room:members', engine.getMembers());
      ack?.(engine.snapshot());
    });

    socket.on('room:leave', (payload) => {
      const roomId = typeof payload?.roomId === 'string' ? payload.roomId : '';
      leaveRoom(io, registry, socket, roomId);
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

      const guestId = data.guestId;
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
      await resolveAndQueue(io, registry, data, deps.resolveLink, parsed.data.link, parsed.data.roomId, ack);
    });

    socket.on('queue:addQuery', async (payload, ack) => {
      const parsed = addQuerySchema.safeParse(payload);
      if (!parsed.success) {
        ack?.({ ok: false, error: 'Pick a song to add' });
        return;
      }
      await resolveAndQueue(io, registry, data, deps.searchSong, parsed.data.query, parsed.data.roomId, ack);
    });

    socket.on('queue:vote', (payload, ack) => {
      const parsed = voteSchema.safeParse(payload);
      const engine = parsed.success ? registry.get(parsed.data.roomId) : undefined;
      const guestId = data.guestId;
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
      const guestId = data.guestId;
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
      const guestId = data.guestId;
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
      const guestId = data.guestId;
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
      const guestId = data.guestId;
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
      const guestId = data.guestId;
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
      const guestId = data.guestId;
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
      const guestId = data.guestId;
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
      const guestId = data.guestId;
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
      io.to(roomId).emit('notice', { text: `${result.value.nickname} is now the host` });
      ack?.({ ok: true });
    });

    socket.on('mod:inbox', (payload, ack) => {
      const parsed = roomActionSchema.safeParse(payload);
      const engine = parsed.success ? registry.get(parsed.data.roomId) : undefined;
      const guestId = data.guestId;
      if (!parsed.success || !engine || !guestId || !engine.isMod(guestId)) {
        ack?.({ ok: false, error: 'Only hosts and mods can view reports' });
        return;
      }
      ack?.({ ok: true, reports: engine.getReports(), bans: engine.getBans() });
    });

    socket.on('chat:delete', (payload, ack) => {
      const parsed = chatDeleteSchema.safeParse(payload);
      const engine = parsed.success ? registry.get(parsed.data.roomId) : undefined;
      const guestId = data.guestId;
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
      const guestId = data.guestId;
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
        const guestId = data.guestId;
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
        io.to(roomId).emit('room:kicked', { roomId, userId: targetId, reason });
        forceLeave(io, registry, roomId, targetId);
        io.to(roomId).emit('room:members', engine.getMembers());
        io.to(roomId).emit('mod:changed', { roomId });
        io.to(roomId).emit('notice', {
          text: `${result.value.nickname} was ${reason === 'banned' ? 'banned' : 'removed'}`,
        });
        ack?.({ ok: true });
      };
    }

    socket.on('room:settings', (payload, ack) => {
      const parsed = settingsSchema.safeParse(payload);
      const engine = parsed.success ? registry.get(parsed.data.roomId) : undefined;
      const guestId = data.guestId;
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
      ack?.({ ok: true });
    });

    socket.on('report:create', (payload, ack) => {
      const parsed = reportSchema.safeParse(payload);
      const engine = parsed.success ? registry.get(parsed.data.roomId) : undefined;
      const guestId = data.guestId;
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

      console.warn(`[playback] broken video ${parsed.data.songId} code ${parsed.data.code}`);
      if (engine.reportBroken(parsed.data.songId)) {
        broadcastQueue(io, parsed.data.roomId, engine.getQueue());
        io.to(parsed.data.roomId).emit('playback:update', engine.getPlayback());
        io.to(parsed.data.roomId).emit('notice', { text: 'That video could not play. Skipping…' });
      }
    });

    socket.on('disconnect', () => {
      for (const roomId of data.joinedRooms ?? []) {
        leaveRoom(io, registry, socket, roomId);
      }
      data.joinedRooms?.clear();
    });
  });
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
  const guestId = data.guestId;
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

  try {
    const resolved = await resolve(value);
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
    const message = error instanceof Error ? error.message : 'Could not add that song';
    ack?.({ ok: false, error: message });
  }
}

/** Remove every socket belonging to a guest from a room (after kick/ban). */
function forceLeave(io: VibeSocketServer, _registry: RoomRegistry, roomId: string, userId: string) {
  for (const target of io.sockets.sockets.values()) {
    const targetData = target.data as RoomSocketData;
    if (targetData.guestId !== userId) continue;
    if (target.rooms.has(roomId)) target.leave(roomId);
    targetData.joinedRooms?.delete(roomId);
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
    if (
      targetData.guestId &&
      engine.isMod(targetData.guestId) &&
      target.rooms.has(engine.id)
    ) {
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
  const guestId = data.guestId;
  const engine = registry.get(roomId);
  if (!engine || !guestId) return;

  const wasHost = engine.getConfig().hostId === guestId;
  engine.leave(guestId);
  data.joinedRooms?.delete(roomId);
  socket.leave(roomId);

  const lastMessage = engine.getMessages().at(-1);
  if (lastMessage?.system) {
    io.to(roomId).emit('chat:message', lastMessage);
  }
  io.to(roomId).emit('room:members', engine.getMembers());
  if (wasHost && !engine.isEmpty()) {
    const seconds = Math.round(HOST_HANDOFF_GRACE_MS / 1000);
    io.to(roomId).emit('notice', {
      roomId,
      text: `Host left. A new host will be picked in ${seconds}s unless they return.`,
    });
  }
}
