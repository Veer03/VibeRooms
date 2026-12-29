import { z } from 'zod';
import type {
  BannedUser,
  ChatMessage,
  PlaybackState,
  QueueItem,
  Report,
  RoomSettings,
} from '@viberooms/shared';
import {
  CHAT_HISTORY_LIMIT,
  DEFAULT_ROOM_KIND,
  type RoomConfig,
  type RoomSnapshot,
} from '../engine/RoomEngine.js';
import { MAX_QUEUE_LENGTH } from '../engine/QueueEngine.js';

/**
 * Defensive validation for snapshots read back from Supabase. Snapshots are
 * only written by the server, but a corrupted or tampered row must never crash
 * a room or smuggle unbounded data into memory.
 */

const finiteNumber = z.number().finite();

const httpsUrl = z
  .string()
  .max(1000)
  .refine((value) => {
    try {
      return new URL(value).protocol === 'https:';
    } catch {
      return false;
    }
  });

const settingsSchema = z.object({
  whoCanAdd: z.enum(['everyone', 'members', 'host']).optional(),
  slowModeSeconds: finiteNumber.optional().transform((v) =>
    v === undefined ? undefined : Math.min(120, Math.max(0, Math.round(v))),
  ),
  matureFilter: z.boolean().optional(),
  maxSongsPerUser: finiteNumber.optional().transform((v) =>
    v === undefined ? undefined : Math.min(10, Math.max(1, Math.round(v))),
  ),
  skipThreshold: finiteNumber.optional().transform((v) =>
    v === undefined ? undefined : Math.min(0.9, Math.max(0.3, v)),
  ),
  voiceAccess: z.enum(['off', 'host', 'everyone']).optional(),
  cameraAccess: z.enum(['off', 'everyone']).optional(),
  screenShareAccess: z.enum(['off', 'host', 'everyone']).optional(),
});

const configSchema = z.object({
  id: z.string().trim().min(1).max(80),
  name: z
    .string()
    .trim()
    .min(1)
    .max(200)
    .transform((value) => value.replace(/\s+/g, ' ').slice(0, 60)),
  slug: z
    .string()
    .max(120)
    .nullable()
    .optional()
    .transform((value) => value ?? null),
  kind: z
    .enum(['listen', 'watch', 'mix'])
    .optional()
    .transform((value) => value ?? DEFAULT_ROOM_KIND),
  genre: z
    .string()
    .max(200)
    .nullable()
    .optional()
    .transform((value) => (value ? value.trim().slice(0, 30) || null : null)),
  language: z
    .string()
    .max(200)
    .nullable()
    .optional()
    .transform((value) => (value ? value.trim().slice(0, 30) || null : null)),
  isPublic: z
    .boolean()
    .optional()
    .transform((value) => value ?? true),
  maxMembers: finiteNumber.optional().transform((value) =>
    Math.min(100, Math.max(2, Math.round(value ?? 50))),
  ),
  createdAt: finiteNumber.optional().transform((value) => value ?? Date.now()),
  hostId: z
    .string()
    .max(200)
    .nullable()
    .optional()
    .transform((value) => (value ? value.trim().slice(0, 80) || null : null)),
  hostCredentialHash: z.unknown().optional().transform((value) =>
    typeof value === 'string' && /^[a-f0-9]{64}$/.test(value) ? value : null,
  ),
  settings: z.unknown().optional(),
});

const songSchema = z.object({
  id: z.string().min(1).max(120),
  artist: z.string().max(200).default('Unknown artist'),
  title: z.string().max(300).default('Unknown song'),
  mbid: z
    .string()
    .max(80)
    .nullable()
    .optional()
    .transform((value) => value ?? null),
  language: z
    .string()
    .max(40)
    .nullable()
    .optional()
    .transform((value) => value ?? null),
  genres: z
    .array(z.string().max(40))
    .max(20)
    .optional()
    .transform((value) => value ?? []),
  blocked: z
    .boolean()
    .optional()
    .transform((value) => value ?? false),
});

const playableSchema = z.object({
  source: z.enum(['youtube', 'audius', 'jamendo']),
  sourceId: z.string().min(1).max(120),
  durationMs: finiteNumber.min(0).max(24 * 60 * 60 * 1000),
  embeddable: z.boolean(),
  streamUrl: httpsUrl.optional(),
  thumbnailUrl: httpsUrl.nullable().optional().transform((value) => value ?? null),
});

const queueItemSchema = z.object({
  id: z.string().min(1).max(120),
  roomId: z.string().min(1).max(80),
  song: songSchema,
  source: playableSchema,
  addedBy: z.string().min(1).max(80),
  addedByNickname: z.string().max(40),
  isAuto: z
    .boolean()
    .optional()
    .transform((value) => value ?? false),
  score: finiteNumber.optional().transform((value) => value ?? 0),
  createdAt: finiteNumber.optional().transform((value) => value ?? Date.now()),
});

const messageSchema = z.object({
  id: z.string().min(1).max(120),
  roomId: z.string().min(1).max(80),
  userId: z.string().min(1).max(80),
  nickname: z.string().max(40),
  body: z.string().max(500),
  replyTo: z
    .string()
    .max(120)
    .nullable()
    .optional()
    .transform((value) => value ?? null),
  createdAt: finiteNumber.optional().transform((value) => value ?? Date.now()),
  system: z
    .boolean()
    .optional()
    .transform((value) => value ?? false),
});

const playbackSchema = z.object({
  status: z.enum(['idle', 'playing', 'paused']),
  song: songSchema.nullable(),
  source: playableSchema.nullable(),
  startedAtServerMs: finiteNumber.nullable(),
  pausedPositionMs: finiteNumber.nullable(),
  addedByNickname: z
    .string()
    .max(40)
    .nullable()
    .optional()
    .transform((value) => value ?? null),
});

const banSchema = z.object({
  userId: z.string().min(1).max(80),
  nickname: z.string().max(40),
  bannedAt: finiteNumber.optional().transform((value) => value ?? 0),
});

const reportSchema = z.object({
  id: z.string().min(1).max(120),
  roomId: z.string().min(1).max(80),
  reporterId: z.string().min(1).max(80),
  reporterNickname: z.string().max(40),
  targetType: z.enum(['message', 'user', 'song', 'room']),
  targetId: z.string().max(120),
  reason: z.string().max(300),
  createdAt: finiteNumber.optional().transform((value) => value ?? Date.now()),
});

const voteSchema = z.union([z.literal(1), z.literal(-1)]);

function emptyPlayback(): PlaybackState {
  return {
    status: 'idle',
    song: null,
    source: null,
    startedAtServerMs: null,
    pausedPositionMs: null,
    addedByNickname: null,
  };
}

export function sanitizeSnapshot(value: unknown): RoomSnapshot | null {
  if (!value || typeof value !== 'object') return null;
  const raw = value as Record<string, unknown>;
  if (raw.version !== 1) return null;

  const parsedConfig = configSchema.safeParse(raw.config);
  if (!parsedConfig.success) return null;
  const { settings: rawConfigSettings, ...configFields } = parsedConfig.data;
  const config: RoomConfig = configFields;
  const parsedSettings = settingsSchema.safeParse(
    raw.settings !== undefined ? raw.settings : rawConfigSettings,
  );
  let settings: RoomSettings | undefined;
  if (parsedSettings.success) {
    const cleaned = Object.fromEntries(
      Object.entries(parsedSettings.data).filter(([, entry]) => entry !== undefined),
    );
    if (Object.keys(cleaned).length > 0) settings = cleaned as Partial<RoomSettings> as RoomSettings;
  }

  const queue: QueueItem[] = [];
  if (Array.isArray(raw.queue)) {
    for (const item of raw.queue.slice(0, MAX_QUEUE_LENGTH)) {
      const parsed = queueItemSchema.safeParse(item);
      if (!parsed.success) continue;
      queue.push({ ...parsed.data, roomId: config.id });
    }
  }

  const messages: ChatMessage[] = [];
  if (Array.isArray(raw.messages)) {
    for (const message of raw.messages.slice(-CHAT_HISTORY_LIMIT)) {
      const parsed = messageSchema.safeParse(message);
      if (!parsed.success) continue;
      messages.push({ ...parsed.data, roomId: config.id });
    }
  }

  const parsedPlayback = playbackSchema.safeParse(raw.playback);
  const playback: PlaybackState = parsedPlayback.success ? parsedPlayback.data : emptyPlayback();

  const votes: Record<string, Record<string, 1 | -1>> = {};
  if (raw.votes && typeof raw.votes === 'object' && !Array.isArray(raw.votes)) {
    for (const [itemId, entry] of Object.entries(raw.votes).slice(0, 200)) {
      if (itemId.length === 0 || itemId.length > 120 || !entry || typeof entry !== 'object') continue;
      const cleaned: Record<string, 1 | -1> = {};
      for (const [userId, vote] of Object.entries(entry).slice(0, 500)) {
        const parsedVote = voteSchema.safeParse(vote);
        if (parsedVote.success && userId.length > 0 && userId.length <= 80) {
          cleaned[userId] = parsedVote.data;
        }
      }
      if (Object.keys(cleaned).length > 0) votes[itemId] = cleaned;
    }
  }

  const bannedUsers: BannedUser[] = [];
  if (Array.isArray(raw.bannedUsers)) {
    for (const ban of raw.bannedUsers.slice(-500)) {
      const parsed = banSchema.safeParse(ban);
      if (parsed.success) bannedUsers.push(parsed.data);
    }
  }
  const bannedUserIds: string[] = [];
  if (Array.isArray(raw.bannedUserIds)) {
    for (const id of raw.bannedUserIds.slice(-500)) {
      if (typeof id === 'string' && id.length > 0 && id.length <= 80) bannedUserIds.push(id);
    }
  }

  const reports: Report[] = [];
  if (Array.isArray(raw.reports)) {
    for (const report of raw.reports.slice(-200)) {
      const parsed = reportSchema.safeParse(report);
      if (parsed.success) reports.push({ ...parsed.data, roomId: config.id });
    }
  }

  const savedAt = typeof raw.savedAt === 'number' && Number.isFinite(raw.savedAt) ? raw.savedAt : Date.now();
  let emptySince: number | null | undefined;
  if (raw.emptySince === null) emptySince = null;
  else if (typeof raw.emptySince === 'number' && Number.isFinite(raw.emptySince)) {
    emptySince = raw.emptySince;
  }

  return {
    version: 1,
    config,
    queue,
    messages,
    playback,
    votes,
    settings,
    bannedUserIds,
    bannedUsers,
    reports,
    savedAt,
    ...(emptySince !== undefined ? { emptySince } : {}),
  };
}
