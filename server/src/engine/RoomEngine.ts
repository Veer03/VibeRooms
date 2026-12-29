import { randomUUID } from 'node:crypto';
import type {
  BannedUser,
  CameraAccess,
  ChatMessage,
  LocalFileControl,
  LocalFileState,
  MediaPermissions,
  MediaState,
  Playable,
  PlaybackState,
  PublicRoom,
  QueueItem,
  Report,
  ReportTarget,
  RoomKind,
  RoomMember,
  RoomSettings,
  RoomState,
  ScreenShareAccess,
  Song,
  VoiceAccess,
} from '@viberooms/shared';
import { QueueEngine, MAX_QUEUE_LENGTH } from './QueueEngine.js';
import { isFinished } from './PlaybackClock.js';
import { credentialHashesMatch } from '../auth/guestCredential.js';

export const CHAT_HISTORY_LIMIT = 50;
export const MAX_CHAT_LENGTH = 500;
export const CHAT_RATE_LIMIT = { maxMessages: 5, windowMs: 5_000 };
export const QUEUE_ADD_RATE_LIMIT = { maxAdds: 8, windowMs: 60_000 };
/** P2P local video is capped at the host plus five remote viewers. */
export const LOCAL_FILE_MAX_VIEWERS = 5;
export const LOCAL_FILE_TITLE_MAX = 200;
const MAX_LOCAL_FILE_DURATION_MS = 24 * 60 * 60 * 1000;
/** How long the room waits for a departed host to return before handing off. */
export const HOST_HANDOFF_GRACE_MS = 60_000;
const MATURE_WORDS = ['porn', 'xxx', 'nude', 'nsfw', 'sex tape', 'fuck'];
const REPORT_LIMIT = 200;
const BAN_LIMIT = 500;

export type HostHandoffResult =
  | { action: 'promoted'; member: RoomMember }
  | { action: 'cleared' };

export type RoomConfig = {
  id: string;
  name: string;
  slug: string | null;
  /** What the room is for. Optional so snapshots saved before room kinds still load. */
  kind?: RoomKind;
  genre: string | null;
  language: string | null;
  isPublic: boolean;
  maxMembers: number;
  createdAt: number;
  hostId: string | null;
  /** SHA-256 of the host's private guest secret. Never exposed to clients. */
  hostCredentialHash?: string | null;
  settings?: Partial<RoomSettings>;
};

/** New rooms are for music and video alike. */
export const DEFAULT_ROOM_KIND: RoomKind = 'mix';

export type EngineResult<T> = { ok: true; value: T } | { ok: false; error: string };

/** Everything worth keeping across a server restart (members are intentionally excluded). */
export type RoomSnapshot = {
  version: 1;
  config: RoomConfig;
  queue: QueueItem[];
  messages: ChatMessage[];
  playback: PlaybackState;
  votes: Record<string, Record<string, 1 | -1>>;
  settings?: RoomSettings;
  bannedUserIds?: string[];
  bannedUsers?: BannedUser[];
  reports?: Report[];
  /** When the room last became empty, or null if listeners were present at save time. */
  emptySince?: number | null;
  savedAt: number;
};

const DEFAULT_SETTINGS: RoomSettings = {
  whoCanAdd: 'everyone',
  slowModeSeconds: 0,
  matureFilter: false,
  maxSongsPerUser: 3,
  skipThreshold: 0.5,
  voiceAccess: 'off',
  cameraAccess: 'off',
  screenShareAccess: 'host',
};

const VOICE_ACCESS: VoiceAccess[] = ['off', 'host', 'everyone'];
const CAMERA_ACCESS: CameraAccess[] = ['off', 'everyone'];
const SCREEN_ACCESS: ScreenShareAccess[] = ['off', 'host', 'everyone'];

/** Keep media policies safe for the room type and for older snapshots. */
function normalizeSettings(settings: RoomSettings, isPublic: boolean): RoomSettings {
  return {
    ...settings,
    voiceAccess: VOICE_ACCESS.includes(settings.voiceAccess) ? settings.voiceAccess : 'off',
    cameraAccess: isPublic
      ? 'off'
      : CAMERA_ACCESS.includes(settings.cameraAccess)
        ? settings.cameraAccess
        : 'off',
    screenShareAccess: isPublic
      ? 'off'
      : SCREEN_ACCESS.includes(settings.screenShareAccess)
        ? settings.screenShareAccess
        : 'host',
  };
}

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

function clampName(input: string): string {
  return input.trim().replace(/\s+/g, ' ').slice(0, 40);
}

function isMature(song: Song): boolean {
  const haystack = `${song.artist} ${song.title}`.toLowerCase();
  return MATURE_WORDS.some((word) => haystack.includes(word));
}

/**
 * Work out when a restored room became empty so a restart does not reset its
 * lobby grace window or cleanup TTL. Rooms saved while occupied start empty
 * from the restart; legacy snapshots without emptySince fall back to savedAt.
 */
function restoredEmptySince(snapshot: RoomSnapshot, now: number): number {
  if (snapshot.emptySince === null) return now;
  const recorded =
    typeof snapshot.emptySince === 'number' && Number.isFinite(snapshot.emptySince)
      ? snapshot.emptySince
      : snapshot.savedAt;
  if (!Number.isFinite(recorded)) return now;
  return Math.min(recorded, now);
}

export class RoomEngine {
  private readonly config: RoomConfig;
  private readonly members = new Map<string, RoomMember>();
  /** userId -> SHA-256 of that member's private guest secret. Never serialized. */
  private readonly credentials = new Map<string, string>();
  private readonly messages: ChatMessage[] = [];
  private readonly chatTimes = new Map<string, number[]>();
  private readonly addTimes = new Map<string, number[]>();
  private settings: RoomSettings;
  /** Ephemeral voice/camera/screen flags. Never written to snapshots. */
  private readonly media = new Map<string, MediaState>();
  /** Ephemeral P2P local video state. Never written to snapshots. */
  private localFile: LocalFileState | null = null;
  private readonly banned = new Map<string, BannedUser>();
  private readonly reports: Report[] = [];
  private readonly queue = new QueueEngine();
  private readonly votes = new Map<string, Map<string, 1 | -1>>();
  private skipVoters = new Set<string>();
  private playback: PlaybackState = emptyPlayback();
  private revision = 1;
  private savedRevision = 0;
  /** Timestamp when the room last became empty (null while listeners are present). */
  private emptySince: number | null;
  /** When set, the absent host loses the role if they have not rejoined by this time. */
  private hostGraceUntil: number | null = null;

  constructor(config: RoomConfig, now = config.createdAt) {
    this.config = { ...config, kind: config.kind ?? DEFAULT_ROOM_KIND };
    this.settings = normalizeSettings({ ...DEFAULT_SETTINGS, ...config.settings }, this.config.isPublic);
    this.emptySince = now;
  }

  /** Rebuild a room from a persisted snapshot. Playback restarts from the current song. */
  static fromSnapshot(snapshot: RoomSnapshot, now = Date.now()): RoomEngine {
    const room = new RoomEngine(snapshot.config, now);
    room.emptySince = restoredEmptySince(snapshot, now);
    // Restored rooms start with no listeners. A persisted host gets the usual
    // grace period to reconnect; if nobody reclaims it, the next listener leads.
    room.hostGraceUntil = snapshot.config.hostId ? now + HOST_HANDOFF_GRACE_MS : null;
    room.messages.push(...snapshot.messages.slice(-CHAT_HISTORY_LIMIT));
    room.queue.restore(snapshot.queue ?? []);
    for (const [itemId, votes] of Object.entries(snapshot.votes ?? {})) {
      room.votes.set(itemId, new Map(Object.entries(votes)));
    }
    if (snapshot.settings) {
      room.settings = normalizeSettings(
        { ...room.settings, ...snapshot.settings },
        room.config.isPublic,
      );
    }
    for (const ban of snapshot.bannedUsers ?? []) room.banned.set(ban.userId, ban);
    for (const userId of snapshot.bannedUserIds ?? []) {
      if (!room.banned.has(userId)) {
        room.banned.set(userId, { userId, nickname: 'Guest', bannedAt: 0 });
      }
    }
    room.reports.push(...(snapshot.reports ?? []).slice(-REPORT_LIMIT));
    if (snapshot.playback?.song && snapshot.playback.source) {
      room.queue.restore([
        {
          id: randomUUID(),
          roomId: snapshot.config.id,
          song: snapshot.playback.song,
          source: snapshot.playback.source,
          addedBy: 'restored',
          addedByNickname: snapshot.playback.addedByNickname ?? 'Earlier',
          isAuto: true,
          score: 0,
          createdAt: now,
        },
        ...room.queue.list(),
      ]);
      room.startNext(now);
    }
    room.savedRevision = room.revision;
    return room;
  }

  toSnapshot(now = Date.now()): RoomSnapshot {
    const votes: Record<string, Record<string, 1 | -1>> = {};
    for (const [itemId, userVotes] of this.votes) {
      votes[itemId] = Object.fromEntries(userVotes);
    }
    return {
      version: 1,
      config: this.config,
      queue: this.getQueue(),
      messages: this.getMessages(),
      playback: this.getPlayback(),
      votes,
      settings: { ...this.settings },
      bannedUserIds: [...this.banned.keys()],
      bannedUsers: this.getBans(),
      reports: this.getReports(),
      emptySince: this.emptySince,
      savedAt: now,
    };
  }

  isDirty(): boolean {
    return this.revision !== this.savedRevision;
  }

  /** Revision captured when a snapshot was taken. */
  getRevision(): number {
    return this.revision;
  }

  /** Mark the given revision as saved; newer changes keep the room dirty. */
  markSaved(revision: number): void {
    if (this.revision === revision) this.savedRevision = revision;
  }

  clearDirty(): void {
    this.savedRevision = this.revision;
  }

  private markDirty(): void {
    this.revision += 1;
  }

  get id(): string {
    return this.config.id;
  }

  join(params: {
    userId: string;
    nickname: string;
    /** SHA-256 of the caller's private guest secret (computed by the server). */
    credentialHash?: string;
    now?: number;
  }): EngineResult<RoomMember> {
    const userId = params.userId.trim();
    const nickname = clampName(params.nickname);
    const credentialHash = params.credentialHash?.trim() || undefined;
    if (!userId) return { ok: false, error: 'Missing user id' };
    if (!nickname) return { ok: false, error: 'Pick a nickname first' };
    if (this.banned.has(userId)) return { ok: false, error: 'You are banned from this room' };

    const existing = this.members.get(userId);
    if (existing) {
      const stored = this.credentials.get(userId);
      if (stored && credentialHash !== stored) {
        return { ok: false, error: 'That identity is already in use' };
      }
      if (this.config.hostId === userId && this.config.hostCredentialHash) {
        if (!credentialHashesMatch(this.config.hostCredentialHash, credentialHash)) {
          return { ok: false, error: 'That identity belongs to the host' };
        }
      }
      if (!stored && credentialHash) this.credentials.set(userId, credentialHash);
      existing.nickname = nickname;
      this.emptySince = null;
      if (!this.config.hostId) {
        this.config.hostId = userId;
        existing.role = 'host';
        this.config.hostCredentialHash = credentialHash ?? stored ?? null;
        this.hostGraceUntil = null;
        this.markDirty();
      } else if (this.config.hostId === userId) {
        if (!this.config.hostCredentialHash && credentialHash) {
          this.config.hostCredentialHash = credentialHash;
          this.markDirty();
        }
        this.hostGraceUntil = null;
      }
      return { ok: true, value: existing };
    }

    if (this.members.size >= this.config.maxMembers) {
      return { ok: false, error: 'This room is full' };
    }

    if (this.config.hostId === userId) {
      // The host slot is bound to a secret. A caller who only knows the public
      // userId cannot take over the host role.
      if (this.config.hostCredentialHash) {
        if (!credentialHashesMatch(this.config.hostCredentialHash, credentialHash)) {
          return { ok: false, error: 'That identity belongs to the host' };
        }
      } else if (credentialHash) {
        // Legacy rooms saved before host credentials existed: bind on first join.
        this.config.hostCredentialHash = credentialHash;
        this.markDirty();
      }
    } else if (!this.config.hostId) {
      // A room created without an explicit host (legacy or API-created rooms)
      // belongs to the first person who joins it.
      this.config.hostId = userId;
      this.config.hostCredentialHash = credentialHash ?? null;
      this.hostGraceUntil = null;
      this.markDirty();
    }

    const member: RoomMember = {
      userId,
      nickname,
      role: this.config.hostId === userId ? 'host' : 'member',
      joinedAt: params.now ?? Date.now(),
    };
    this.members.set(userId, member);
    if (credentialHash) this.credentials.set(userId, credentialHash);
    this.emptySince = null;
    // The host came back during the handoff grace period: keep them in charge.
    if (this.config.hostId === userId) this.hostGraceUntil = null;
    this.pushMessage({
      userId,
      nickname,
      body: `${nickname} joined the room`,
      createdAt: member.joinedAt,
      system: true,
    });
    if (this.playback.status === 'idle' && !this.localFile && this.queue.length > 0) {
      this.startNext(member.joinedAt);
    }
    return { ok: true, value: member };
  }

  /**
   * Re-attach a paired companion client (the Netflix Sync extension) that has
   * already proved ownership of a one-time pairing code or session token for
   * this guest. Reuses the existing member when the VibeRooms tab is still
   * here; otherwise restores membership without touching the host credential
   * binding, so the browser tab's own secret still works when it returns.
   */
  joinPaired(params: {
    userId: string;
    nickname: string;
    /** Stored credential fingerprint carried by the server-side pairing grant. */
    credentialHash?: string;
    now?: number;
  }): EngineResult<RoomMember> {
    const userId = params.userId.trim();
    const nickname = clampName(params.nickname);
    const credentialHash = params.credentialHash?.trim() || undefined;
    if (!userId) return { ok: false, error: 'Missing user id' };
    if (!nickname) return { ok: false, error: 'Pick a nickname first' };
    if (this.banned.has(userId)) return { ok: false, error: 'You are banned from this room' };

    const existing = this.members.get(userId);
    if (existing) {
      if (credentialHash) {
        if (!this.credentials.has(userId)) this.credentials.set(userId, credentialHash);
        if (
          this.config.hostId === userId &&
          !this.config.hostCredentialHash
        ) {
          this.config.hostCredentialHash = credentialHash;
          this.markDirty();
        }
      }
      this.emptySince = null;
      if (this.config.hostId === userId) this.hostGraceUntil = null;
      return { ok: true, value: existing };
    }

    if (this.members.size >= this.config.maxMembers) {
      return { ok: false, error: 'This room is full' };
    }

    if (!this.config.hostId) {
      // An empty room with no host left: the returning paired member is the
      // first person back, so they lead until a real host claim arrives.
      this.config.hostId = userId;
      this.config.hostCredentialHash = credentialHash ?? null;
      this.hostGraceUntil = null;
      this.markDirty();
    }
    if (credentialHash) {
      this.credentials.set(userId, credentialHash);
      if (this.config.hostId === userId && !this.config.hostCredentialHash) {
        this.config.hostCredentialHash = credentialHash;
        this.markDirty();
      }
    }

    const member: RoomMember = {
      userId,
      nickname,
      role: this.config.hostId === userId ? 'host' : 'member',
      joinedAt: params.now ?? Date.now(),
    };
    this.members.set(userId, member);
    this.emptySince = null;
    if (this.config.hostId === userId) this.hostGraceUntil = null;
    this.pushMessage({
      userId,
      nickname,
      body: `${nickname} joined the room`,
      createdAt: member.joinedAt,
      system: true,
    });
    if (this.playback.status === 'idle' && !this.localFile && this.queue.length > 0) {
      this.startNext(member.joinedAt);
    }
    return { ok: true, value: member };
  }

  leave(userId: string, now = Date.now()): void {
    const member = this.members.get(userId);
    if (!member) return;
    if (this.localFile?.ownerId === userId) this.clearLocalFile(now);
    this.members.delete(userId);
    this.credentials.delete(userId);
    this.chatTimes.delete(userId);
    this.addTimes.delete(userId);
    this.skipVoters.delete(userId);
    this.media.delete(userId);
    if (this.members.size === 0) this.emptySince = now;
    if (this.config.hostId === userId) {
      // Give the host a short grace period to reconnect (e.g. refresh or a
      // network blip) before promoting someone else. The host credential hash
      // stays on the config so only the real host can reclaim the role.
      this.hostGraceUntil = now + HOST_HANDOFF_GRACE_MS;
    }
    this.pushMessage({
      userId,
      nickname: member.nickname,
      body: `${member.nickname} left the room`,
      createdAt: now,
      system: true,
    });
  }

  /**
   * Resolve a pending host handoff once the grace period has elapsed.
   * Promotes the oldest remaining mod, otherwise the oldest member. If the
   * room is empty the host role is cleared so the next joiner becomes host.
   */
  resolveHostHandoff(now = Date.now()): HostHandoffResult | null {
    if (this.hostGraceUntil === null || now < this.hostGraceUntil) return null;
    this.hostGraceUntil = null;
    if (this.config.hostId && this.members.has(this.config.hostId)) return null;

    if (this.members.size === 0) {
      if (!this.config.hostId) return null;
      this.config.hostId = null;
      this.config.hostCredentialHash = null;
      this.localFile = null;
      this.media.clear();
      this.markDirty();
      return { action: 'cleared' };
    }

    const candidates = [...this.members.values()].sort((a, b) => a.joinedAt - b.joinedAt);
    const next = candidates.find((member) => member.role === 'mod') ?? candidates[0];
    if (!next) return null;
    this.config.hostId = next.userId;
    this.config.hostCredentialHash = this.credentials.get(next.userId) ?? null;
    next.role = 'host';
    this.sanitizeMedia();
    this.markDirty();
    return { action: 'promoted', member: next };
  }

  getHostGraceUntil(): number | null {
    return this.hostGraceUntil;
  }

  /** Timestamp when the room last became empty, or null if someone is present. */
  getEmptySince(): number | null {
    return this.emptySince;
  }

  isEmpty(): boolean {
    return this.members.size === 0;
  }

  addMessage(params: {
    userId: string;
    body: string;
    replyTo?: string | null;
    now?: number;
  }): EngineResult<ChatMessage> {
    const member = this.members.get(params.userId);
    if (!member) return { ok: false, error: 'Join the room before chatting' };

    const body = params.body.trim();
    if (!body) return { ok: false, error: 'Message is empty' };
    if (body.length > MAX_CHAT_LENGTH) {
      return { ok: false, error: `Message must be ${MAX_CHAT_LENGTH} characters or fewer` };
    }

    const now = params.now ?? Date.now();
    if (this.settings.slowModeSeconds > 0) {
      const slowMs = this.settings.slowModeSeconds * 1000;
      const last = this.chatTimes.get(params.userId)?.at(-1);
      if (last !== undefined && now - last < slowMs) {
        return { ok: false, error: `Slow mode: wait ${Math.ceil((slowMs - (now - last)) / 1000)}s` };
      }
    }

    const recent = (this.chatTimes.get(params.userId) ?? []).filter(
      (t) => now - t < CHAT_RATE_LIMIT.windowMs,
    );
    if (recent.length >= CHAT_RATE_LIMIT.maxMessages) {
      return { ok: false, error: 'You are sending messages too fast' };
    }
    recent.push(now);
    this.chatTimes.set(params.userId, recent);

    const message = this.pushMessage({
      userId: params.userId,
      nickname: member.nickname,
      body,
      createdAt: now,
      replyTo: params.replyTo ?? null,
      system: false,
    });
    return { ok: true, value: message };
  }

  addSongToQueue(params: {
    song: Song;
    source: Playable;
    addedBy: string;
    addedByNickname: string;
    now?: number;
  }): EngineResult<QueueItem> {
    const member = this.members.get(params.addedBy);
    if (!member) return { ok: false, error: 'Join the room before adding songs' };
    if (this.settings.whoCanAdd === 'host' && member.role !== 'host') {
      return { ok: false, error: 'Only the host can add songs right now' };
    }
    const now = params.now ?? Date.now();
    if (this.settings.matureFilter && isMature(params.song)) {
      return { ok: false, error: 'The mature filter blocked that song' };
    }
    const recentAdds = (this.addTimes.get(params.addedBy) ?? []).filter(
      (time) => now - time < QUEUE_ADD_RATE_LIMIT.windowMs,
    );
    if (recentAdds.length >= QUEUE_ADD_RATE_LIMIT.maxAdds) {
      return { ok: false, error: 'You are adding songs too fast' };
    }
    recentAdds.push(now);
    this.addTimes.set(params.addedBy, recentAdds);
    if (this.queue.length >= MAX_QUEUE_LENGTH) {
      return { ok: false, error: 'The queue is full' };
    }
    const mine = this.queue.list().filter((item) => item.addedBy === params.addedBy).length;
    if (mine >= this.settings.maxSongsPerUser) {
      return {
        ok: false,
        error: `You can only have ${this.settings.maxSongsPerUser} songs in the queue at once`,
      };
    }
    if (params.song.blocked || !params.source.embeddable) {
      return { ok: false, error: 'That song is not playable' };
    }

    const item = this.queue.add({
      roomId: this.config.id,
      song: params.song,
      source: params.source,
      addedBy: params.addedBy,
      addedByNickname: member.nickname,
      createdAt: now,
    });

    if (this.playback.status === 'idle' && !this.localFile) {
      this.startNext(now);
    }
    this.markDirty();
    return { ok: true, value: item };
  }

  /** Called by the server ticker; advances to the next song when the current one ends. */
  tick(now = Date.now()): boolean {
    if (!isFinished(this.playback, now)) return false;
    this.startNext(now);
    return true;
  }

  /** Skip the current song (used by broken-video reports and later skip votes). */
  skipCurrent(now = Date.now()): boolean {
    if (this.playback.status === 'idle') return false;
    this.startNext(now);
    return true;
  }

  reportBroken(songId: string, now = Date.now()): boolean {
    if (this.playback.song?.id !== songId) return false;
    return this.skipCurrent(now);
  }

  /** Upvote/downvote a queued song. Each person has one vote per song; voting again replaces it. */
  vote(params: { queueItemId: string; userId: string; value: 1 | -1 }): EngineResult<QueueItem> {
    if (!this.members.has(params.userId)) {
      return { ok: false, error: 'Join the room before voting' };
    }
    const item = this.queue.find(params.queueItemId);
    if (!item) return { ok: false, error: 'That song is no longer in the queue' };

    const votes = this.votes.get(item.id) ?? new Map<string, 1 | -1>();
    const previous = votes.get(params.userId);
    if (previous === params.value) {
      votes.delete(params.userId);
    } else {
      votes.set(params.userId, params.value);
    }
    this.votes.set(item.id, votes);
    item.score = [...votes.values()].reduce((sum, value) => sum + value, 0);
    this.markDirty();
    return { ok: true, value: item };
  }

  /** Remove a queued song. Allowed for the person who added it or a host. */
  removeFromQueue(queueItemId: string, userId: string): EngineResult<QueueItem> {
    const member = this.members.get(userId);
    if (!member) return { ok: false, error: 'Join the room first' };
    const item = this.queue.find(queueItemId);
    if (!item) return { ok: false, error: 'That song is no longer in the queue' };
    if (item.addedBy !== userId && member.role === 'member') {
      return { ok: false, error: 'You can only remove your own songs' };
    }
    this.queue.remove(queueItemId);
    this.votes.delete(queueItemId);
    this.markDirty();
    return { ok: true, value: item };
  }

  /** Register a skip vote; skips the song once enough listeners agree. */
  castSkipVote(userId: string, now = Date.now()): EngineResult<{ votes: number; needed: number }> {
    if (!this.members.has(userId)) return { ok: false, error: 'Join the room first' };
    if (this.localFile) return { ok: false, error: 'Stop the local video before skipping songs' };
    if (this.playback.status === 'idle') return { ok: false, error: 'Nothing is playing' };

    this.skipVoters.add(userId);
    this.markDirty();
    const needed = this.skipNeeded();
    if (this.skipVoters.size >= needed) {
      this.startNext(now);
      return { ok: true, value: { votes: needed, needed } };
    }
    return { ok: true, value: { votes: this.skipVoters.size, needed } };
  }

  skipState(): { votes: number; needed: number } {
    return { votes: this.skipVoters.size, needed: this.skipNeeded() };
  }

  /** Server-only credential fingerprint for an active member, if known. */
  getCredentialHash(userId: string): string | undefined {
    const stored = this.credentials.get(userId);
    if (stored) return stored;
    if (this.config.hostId === userId && this.config.hostCredentialHash) {
      return this.config.hostCredentialHash;
    }
    return undefined;
  }

  pause(userId: string, now = Date.now()): EngineResult<PlaybackState> {
    if (!this.isMod(userId)) return { ok: false, error: 'Only hosts and mods can pause' };
    if (this.playback.status !== 'playing') return { ok: false, error: 'Nothing is playing' };
    const position = Math.max(0, now - (this.playback.startedAtServerMs ?? now));
    this.playback = { ...this.playback, status: 'paused', pausedPositionMs: position };
    this.markDirty();
    return { ok: true, value: this.getPlayback() };
  }

  resume(userId: string, now = Date.now()): EngineResult<PlaybackState> {
    if (!this.isMod(userId)) return { ok: false, error: 'Only hosts and mods can resume' };
    if (this.localFile) return { ok: false, error: 'Stop the local video before resuming the queue' };
    if (this.playback.status !== 'paused') return { ok: false, error: 'Playback is not paused' };
    const position = this.playback.pausedPositionMs ?? 0;
    this.playback = {
      ...this.playback,
      status: 'playing',
      startedAtServerMs: now - position,
      pausedPositionMs: null,
    };
    this.markDirty();
    return { ok: true, value: this.getPlayback() };
  }

  isHost(userId: string): boolean {
    return this.members.get(userId)?.role === 'host';
  }

  isMod(userId: string): boolean {
    const role = this.members.get(userId)?.role;
    return role === 'host' || role === 'mod';
  }

  isBanned(userId: string): boolean {
    return this.banned.has(userId);
  }

  /** Voice is available in every room, but only to the people the host allows. */
  canUseVoice(userId: string): boolean {
    const member = this.members.get(userId);
    if (!member) return false;
    if (this.settings.voiceAccess === 'everyone') return true;
    return this.settings.voiceAccess === 'host' && member.role === 'host';
  }

  /** Cameras are private-room only and must be opened by the host. */
  canUseCamera(userId: string): boolean {
    const member = this.members.get(userId);
    if (!member || this.config.isPublic) return false;
    return this.settings.cameraAccess === 'everyone';
  }

  /** Screen share is private-room only and follows the host's share policy. */
  canUseScreenShare(userId: string): boolean {
    const member = this.members.get(userId);
    if (!member || this.config.isPublic) return false;
    if (this.settings.screenShareAccess === 'everyone') return true;
    return this.settings.screenShareAccess === 'host' && member.role === 'host';
  }

  /** Local-file streaming is for hosts and mods in every room (public included). */
  canUseLocalFile(userId: string): boolean {
    return this.isMod(userId);
  }

  getMediaPermissions(userId: string): MediaPermissions {
    return {
      voice: this.canUseVoice(userId),
      camera: this.canUseCamera(userId),
      screen: this.canUseScreenShare(userId),
      file: this.canUseLocalFile(userId),
    };
  }

  getMediaStates(): MediaState[] {
    return [...this.media.values()].map((state) => ({ ...state }));
  }

  getLocalFile(): LocalFileState | null {
    return this.localFile ? { ...this.localFile } : null;
  }

  /**
   * Start a P2P local video. The file stays on the owner's device; the room
   * only tracks who is streaming it and where playback is. Starting one
   * pauses the normal queue so two audio sources never overlap.
   */
  startLocalFile(
    userId: string,
    input: { title: string; durationMs: number },
    now = Date.now(),
  ): EngineResult<LocalFileState> {
    const member = this.members.get(userId);
    if (!member) return { ok: false, error: 'Join the room first' };
    if (!this.canUseLocalFile(userId)) {
      return { ok: false, error: 'Only hosts and mods can play a local video' };
    }
    if (this.localFile && this.localFile.ownerId !== userId) {
      return { ok: false, error: 'A local video is already playing' };
    }
    if (this.members.size > LOCAL_FILE_MAX_VIEWERS + 1) {
      return {
        ok: false,
        error: `Local video is limited to ${LOCAL_FILE_MAX_VIEWERS + 1} people (host + ${LOCAL_FILE_MAX_VIEWERS} viewers)`,
      };
    }
    const title = input.title.trim().replace(/\s+/g, ' ').slice(0, LOCAL_FILE_TITLE_MAX);
    if (!title) return { ok: false, error: 'Pick a video file first' };
    const durationMs = Number.isFinite(input.durationMs)
      ? Math.min(MAX_LOCAL_FILE_DURATION_MS, Math.max(0, Math.round(input.durationMs)))
      : 0;

    if (this.playback.status === 'playing') {
      const position = Math.max(0, now - (this.playback.startedAtServerMs ?? now));
      this.playback = { ...this.playback, status: 'paused', pausedPositionMs: position };
      this.markDirty();
    }

    const state: LocalFileState = {
      ownerId: userId,
      ownerNickname: member.nickname,
      title,
      durationMs,
      status: 'playing',
      positionMs: 0,
      updatedAt: now,
      maxViewers: LOCAL_FILE_MAX_VIEWERS,
    };
    this.localFile = state;
    const current = this.media.get(userId);
    this.media.set(userId, {
      userId,
      voice: current?.voice ?? false,
      camera: current?.camera ?? false,
      screen: current?.screen ?? false,
      file: true,
      updatedAt: now,
    });
    return { ok: true, value: { ...state } };
  }

  /** Owner-only: report what the local video element is really doing. */
  syncLocalFile(
    userId: string,
    input: { positionMs: number; status: 'playing' | 'paused' },
    now = Date.now(),
  ): EngineResult<LocalFileState> {
    if (!this.localFile) return { ok: false, error: 'No local video is playing' };
    if (this.localFile.ownerId !== userId) {
      return { ok: false, error: 'Only the person sharing the file can sync it' };
    }
    const max = this.localFile.durationMs > 0 ? this.localFile.durationMs : MAX_LOCAL_FILE_DURATION_MS;
    const positionMs = Number.isFinite(input.positionMs)
      ? Math.min(max, Math.max(0, Math.round(input.positionMs)))
      : this.localFile.positionMs;
    this.localFile = {
      ...this.localFile,
      status: input.status === 'paused' ? 'paused' : 'playing',
      positionMs,
      updatedAt: now,
    };
    return { ok: true, value: { ...this.localFile } };
  }

  /** Host/mod: pause, play, seek, or stop the active local file. */
  controlLocalFile(
    userId: string,
    control: LocalFileControl,
    now = Date.now(),
  ): EngineResult<{ file: LocalFileState | null; control: LocalFileControl }> {
    if (!this.isMod(userId)) {
      return { ok: false, error: 'Only hosts and mods can control local playback' };
    }
    if (!this.localFile) return { ok: false, error: 'No local video is playing' };
    if (control.type === 'stop') {
      this.clearLocalFile(now);
      return { ok: true, value: { file: null, control } };
    }
    const file = this.localFile;
    const max = file.durationMs > 0 ? file.durationMs : MAX_LOCAL_FILE_DURATION_MS;
    if (control.type === 'pause') {
      this.localFile = { ...file, status: 'paused', updatedAt: now };
    } else if (control.type === 'play') {
      this.localFile = { ...file, status: 'playing', updatedAt: now };
    } else {
      const positionMs = Number.isFinite(control.positionMs)
        ? Math.min(max, Math.max(0, Math.round(control.positionMs)))
        : file.positionMs;
      this.localFile = { ...file, positionMs, updatedAt: now };
    }
    return { ok: true, value: { file: { ...this.localFile }, control } };
  }

  private clearLocalFile(now = Date.now()): void {
    const file = this.localFile;
    if (!file) return;
    this.localFile = null;
    const state = this.media.get(file.ownerId);
    if (!state) return;
    if (state.voice || state.camera || state.screen) {
      this.media.set(file.ownerId, { ...state, file: false, updatedAt: now });
    } else {
      this.media.delete(file.ownerId);
    }
  }

  /** Update a member's published media flags after enforcing room policy. */
  setMediaState(
    userId: string,
    desired: { voice: boolean; camera: boolean; screen: boolean; file?: boolean },
    now = Date.now(),
  ): EngineResult<MediaState> {
    const member = this.members.get(userId);
    if (!member) return { ok: false, error: 'Join the room first' };
    const permissions = this.getMediaPermissions(userId);
    if (desired.voice && !permissions.voice) {
      return { ok: false, error: 'Voice chat is not enabled for you in this room' };
    }
    if (desired.camera && !permissions.camera) {
      return {
        ok: false,
        error: this.config.isPublic
          ? 'Cameras are only available in private rooms'
          : 'Cameras are not enabled for you in this room',
      };
    }
    if (desired.screen && !permissions.screen) {
      return {
        ok: false,
        error: this.config.isPublic
          ? 'Screen share is only available in private rooms'
          : 'Screen share is not enabled for you in this room',
      };
    }
    if (desired.file && !permissions.file) {
      return { ok: false, error: 'Only hosts and mods can share a local video' };
    }

    const next: MediaState = {
      userId,
      voice: desired.voice && permissions.voice,
      camera: desired.camera && permissions.camera,
      screen: desired.screen && permissions.screen,
      file: Boolean(desired.file) && Boolean(permissions.file),
      updatedAt: now,
    };
    if (!next.voice && !next.camera && !next.screen && !next.file) {
      this.media.delete(userId);
    } else {
      this.media.set(userId, next);
    }
    return { ok: true, value: { ...next } };
  }

  /** Host-only quick action: stop every mic without changing the voice policy. */
  muteAllMics(userId: string): EngineResult<MediaState[]> {
    if (!this.isHost(userId)) return { ok: false, error: 'Only the host can mute everyone' };
    for (const [memberId, state] of this.media) {
      if (!state.voice) continue;
      const next = { ...state, voice: false };
      if (!next.camera && !next.screen && !next.file) this.media.delete(memberId);
      else this.media.set(memberId, next);
    }
    return { ok: true, value: this.getMediaStates() };
  }

  getSettings(): RoomSettings {
    return { ...this.settings };
  }

  /** Host-only room settings. Invalid values are ignored (not fatal). */
  updateSettings(
    userId: string,
    patch: Partial<RoomSettings>,
  ): EngineResult<RoomSettings> {
    if (!this.isHost(userId)) return { ok: false, error: 'Only the host can change settings' };

    const next: RoomSettings = { ...this.settings };
    if (patch.whoCanAdd === 'everyone' || patch.whoCanAdd === 'members' || patch.whoCanAdd === 'host') {
      next.whoCanAdd = patch.whoCanAdd;
    }
    if (typeof patch.slowModeSeconds === 'number' && Number.isFinite(patch.slowModeSeconds)) {
      next.slowModeSeconds = Math.min(120, Math.max(0, Math.round(patch.slowModeSeconds)));
    }
    if (typeof patch.matureFilter === 'boolean') next.matureFilter = patch.matureFilter;
    if (typeof patch.maxSongsPerUser === 'number' && Number.isFinite(patch.maxSongsPerUser)) {
      next.maxSongsPerUser = Math.min(10, Math.max(1, Math.round(patch.maxSongsPerUser)));
    }
    if (typeof patch.skipThreshold === 'number' && Number.isFinite(patch.skipThreshold)) {
      next.skipThreshold = Math.min(0.9, Math.max(0.3, patch.skipThreshold));
    }
    if (patch.voiceAccess !== undefined) {
      if (!VOICE_ACCESS.includes(patch.voiceAccess)) {
        return { ok: false, error: 'Invalid voice setting' };
      }
      next.voiceAccess = patch.voiceAccess;
    }
    if (patch.cameraAccess !== undefined) {
      if (!CAMERA_ACCESS.includes(patch.cameraAccess)) {
        return { ok: false, error: 'Invalid camera setting' };
      }
      if (this.config.isPublic && patch.cameraAccess !== 'off') {
        return { ok: false, error: 'Cameras are only available in private rooms' };
      }
      next.cameraAccess = this.config.isPublic ? 'off' : patch.cameraAccess;
    }
    if (patch.screenShareAccess !== undefined) {
      if (!SCREEN_ACCESS.includes(patch.screenShareAccess)) {
        return { ok: false, error: 'Invalid screen-share setting' };
      }
      if (this.config.isPublic && patch.screenShareAccess !== 'off') {
        return { ok: false, error: 'Screen share is only available in private rooms' };
      }
      next.screenShareAccess = this.config.isPublic ? 'off' : patch.screenShareAccess;
    }

    this.settings = normalizeSettings(next, this.config.isPublic);
    this.sanitizeMedia();
    this.markDirty();
    return { ok: true, value: this.getSettings() };
  }

  /** Drop any active media that the current policy no longer allows. */
  private sanitizeMedia(): void {
    for (const [userId, state] of this.media) {
      const permissions = this.getMediaPermissions(userId);
      const next: MediaState = {
        ...state,
        voice: state.voice && permissions.voice,
        camera: state.camera && permissions.camera,
        screen: state.screen && permissions.screen,
        file: Boolean(state.file) && Boolean(permissions.file),
      };
      if (!next.voice && !next.camera && !next.screen && !next.file) this.media.delete(userId);
      else this.media.set(userId, next);
    }
    if (this.localFile && !this.canUseLocalFile(this.localFile.ownerId)) {
      this.clearLocalFile();
    }
  }

  kickMember(userId: string, byUserId: string, now = Date.now()): EngineResult<RoomMember> {
    if (!this.isMod(byUserId)) {
      return { ok: false, error: 'Only hosts and mods can remove people' };
    }
    if (userId === byUserId) return { ok: false, error: 'You cannot remove yourself' };
    const target = this.members.get(userId);
    if (!target) return { ok: false, error: 'That person is not in the room' };
    if (target.role === 'host') return { ok: false, error: 'You cannot remove the host' };
    if (target.role === 'mod' && !this.isHost(byUserId)) {
      return { ok: false, error: 'Only the host can remove a mod' };
    }
    this.removeMember(userId, now, 'removed from the room');
    return { ok: true, value: target };
  }

  banMember(userId: string, byUserId: string, now = Date.now()): EngineResult<RoomMember> {
    if (!this.isHost(byUserId)) return { ok: false, error: 'Only the host can ban people' };
    if (userId === byUserId) return { ok: false, error: 'You cannot ban yourself' };
    if (this.config.hostId === userId) return { ok: false, error: 'You cannot ban the host' };
    const target = this.members.get(userId);
    this.banned.set(userId, {
      userId,
      nickname: target?.nickname ?? 'Guest',
      bannedAt: now,
    });
    if (this.banned.size > BAN_LIMIT) {
      const oldest = [...this.banned.values()].sort((a, b) => a.bannedAt - b.bannedAt)[0];
      if (oldest && oldest.userId !== userId) this.banned.delete(oldest.userId);
    }
    this.markDirty();
    if (!target) return { ok: true, value: { userId, nickname: 'Guest', role: 'member', joinedAt: now } };
    this.removeMember(userId, now, 'banned from the room');
    return { ok: true, value: target };
  }

  unbanMember(userId: string, byUserId: string): EngineResult<BannedUser> {
    if (!this.isHost(byUserId)) return { ok: false, error: 'Only the host can unban people' };
    const ban = this.banned.get(userId);
    if (!ban) return { ok: false, error: 'That person is not banned' };
    this.banned.delete(userId);
    this.markDirty();
    return { ok: true, value: ban };
  }

  getBans(): BannedUser[] {
    return [...this.banned.values()].sort((a, b) => b.bannedAt - a.bannedAt);
  }

  /** Host-only role change between member and mod. Use transferHost for the top role. */
  setMemberRole(
    userId: string,
    byUserId: string,
    role: 'mod' | 'member',
  ): EngineResult<RoomMember> {
    if (!this.isHost(byUserId)) return { ok: false, error: 'Only the host can change roles' };
    if (userId === byUserId) return { ok: false, error: 'You cannot change your own role' };
    const target = this.members.get(userId);
    if (!target) return { ok: false, error: 'That person is not in the room' };
    if (target.role === 'host') return { ok: false, error: 'Use host transfer for the host' };
    target.role = role;
    this.sanitizeMedia();
    this.markDirty();
    return { ok: true, value: target };
  }

  /** Host-only transfer; the previous host becomes a mod. */
  transferHost(userId: string, byUserId: string): EngineResult<RoomMember> {
    if (!this.isHost(byUserId)) return { ok: false, error: 'Only the host can transfer host' };
    if (userId === byUserId) return { ok: false, error: 'You are already the host' };
    const target = this.members.get(userId);
    if (!target) return { ok: false, error: 'That person is not in the room' };

    const previous = this.members.get(byUserId);
    this.config.hostId = userId;
    this.config.hostCredentialHash = this.credentials.get(userId) ?? null;
    target.role = 'host';
    this.hostGraceUntil = null;
    if (previous && previous.userId !== userId) previous.role = 'mod';
    this.sanitizeMedia();
    this.markDirty();
    return { ok: true, value: target };
  }

  deleteMessage(messageId: string, byUserId: string): EngineResult<ChatMessage> {
    if (!this.isMod(byUserId)) {
      return { ok: false, error: 'Only hosts and mods can delete messages' };
    }
    const index = this.messages.findIndex((message) => message.id === messageId);
    if (index === -1) return { ok: false, error: 'That message was already deleted' };
    if (this.messages[index]?.system) {
      return { ok: false, error: 'System messages cannot be deleted' };
    }
    const [removed] = this.messages.splice(index, 1);
    this.markDirty();
    return { ok: true, value: removed! };
  }

  addReport(params: {
    reporterId: string;
    targetType: ReportTarget;
    targetId: string;
    reason: string;
    now?: number;
  }): EngineResult<Report> {
    const member = this.members.get(params.reporterId);
    if (!member) return { ok: false, error: 'Join the room before reporting' };
    const reason = params.reason.trim().slice(0, 300);
    if (reason.length < 3) return { ok: false, error: 'Add a short reason' };

    const report: Report = {
      id: randomUUID(),
      roomId: this.config.id,
      reporterId: params.reporterId,
      reporterNickname: member.nickname,
      targetType: params.targetType,
      targetId: params.targetId.slice(0, 120),
      reason,
      createdAt: params.now ?? Date.now(),
    };
    this.reports.push(report);
    if (this.reports.length > REPORT_LIMIT) {
      this.reports.splice(0, this.reports.length - REPORT_LIMIT);
    }
    this.markDirty();
    return { ok: true, value: report };
  }

  dismissReport(reportId: string, byUserId: string): EngineResult<Report> {
    if (!this.isMod(byUserId)) {
      return { ok: false, error: 'Only hosts and mods can handle reports' };
    }
    const index = this.reports.findIndex((report) => report.id === reportId);
    if (index === -1) return { ok: false, error: 'That report no longer exists' };
    const [removed] = this.reports.splice(index, 1);
    this.markDirty();
    return { ok: true, value: removed! };
  }

  getReports(): Report[] {
    return [...this.reports];
  }

  private removeMember(userId: string, now: number, verb: string): void {
    const member = this.members.get(userId);
    if (!member) return;
    if (this.localFile?.ownerId === userId) this.clearLocalFile(now);
    this.members.delete(userId);
    this.credentials.delete(userId);
    this.chatTimes.delete(userId);
    this.addTimes.delete(userId);
    this.skipVoters.delete(userId);
    this.media.delete(userId);
    if (this.members.size === 0) this.emptySince = now;
    this.pushMessage({
      userId,
      nickname: member.nickname,
      body: `${member.nickname} was ${verb}`,
      createdAt: now,
      system: true,
    });
    this.markDirty();
  }

  getPlayback(): PlaybackState {
    return { ...this.playback };
  }

  getQueue(): QueueItem[] {
    return this.queue.list();
  }

  getMembers(): RoomMember[] {
    return [...this.members.values()].sort((a, b) => a.joinedAt - b.joinedAt);
  }

  getMessages(): ChatMessage[] {
    return [...this.messages];
  }

  getConfig(): RoomConfig {
    return this.config;
  }

  toPublicRoom(): PublicRoom {
    const current = this.playback.song && this.playback.source
      ? {
          title: this.playback.song.title,
          artist: this.playback.song.artist,
          source: this.playback.source.source,
          thumbnailUrl: this.playback.source.thumbnailUrl ?? null,
        }
      : null;
    return {
      id: this.config.id,
      name: this.config.name,
      slug: this.config.slug,
      kind: this.config.kind ?? DEFAULT_ROOM_KIND,
      genre: this.config.genre,
      language: this.config.language,
      isPublic: this.config.isPublic,
      maxMembers: this.config.maxMembers,
      createdAt: new Date(this.config.createdAt).toISOString(),
      listenerCount: this.members.size,
      nowPlaying: current,
    };
  }

  snapshot(now = Date.now()): RoomState {
    return {
      room: this.toPublicRoom(),
      members: this.getMembers(),
      queue: this.getQueue(),
      messages: this.getMessages(),
      playback: this.getPlayback(),
      settings: this.getSettings(),
      media: this.getMediaStates(),
      localFile: this.getLocalFile(),
      serverNow: now,
    };
  }

  private skipNeeded(): number {
    const listeners = Math.max(1, this.members.size);
    return Math.floor(listeners * this.settings.skipThreshold) + 1;
  }

  private startNext(now: number): boolean {
    this.markDirty();
    this.skipVoters = new Set<string>();
    const next = this.queue.next();
    if (!next) {
      this.playback = emptyPlayback();
      return false;
    }
    this.votes.delete(next.id);
    this.playback = {
      status: 'playing',
      song: next.song,
      source: next.source,
      startedAtServerMs: now,
      pausedPositionMs: null,
      addedByNickname: next.addedByNickname,
    };
    return true;
  }

  private pushMessage(input: {
    userId: string;
    nickname: string;
    body: string;
    createdAt: number;
    replyTo?: string | null;
    system?: boolean;
  }): ChatMessage {
    const message: ChatMessage = {
      id: randomUUID(),
      roomId: this.config.id,
      userId: input.userId,
      nickname: input.nickname,
      body: input.body,
      replyTo: input.replyTo ?? null,
      createdAt: input.createdAt,
      system: input.system ?? false,
    };
    this.messages.push(message);
    if (this.messages.length > CHAT_HISTORY_LIMIT) {
      this.messages.splice(0, this.messages.length - CHAT_HISTORY_LIMIT);
    }
    this.markDirty();
    return message;
  }
}
