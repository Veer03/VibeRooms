import { randomBytes, randomInt } from 'node:crypto';
import type { NetflixSyncPayload } from '@viberooms/shared';

/** Pairing codes are short-lived and one-time. */
export const NETFLIX_CODE_TTL_MS = 10 * 60 * 1000;
/** Extension sessions survive disconnect/reconnect but expire after a day idle. */
export const NETFLIX_SESSION_IDLE_MS = 24 * 60 * 60 * 1000;
/** A late-joining client gets the last sync only while it is still useful. */
export const NETFLIX_LATEST_SYNC_TTL_MS = 15 * 60 * 1000;
export const NETFLIX_CODE_LENGTH = 8;
/** Avoid O/0 and I/1 so codes are easy to read aloud or type. */
export const NETFLIX_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

const MAX_CODES = 2_000;
const MAX_SESSIONS = 2_000;
const MAX_LATEST_SYNCS = 500;

export type NetflixPairingCode = {
  code: string;
  roomId: string;
  guestId: string;
  nickname: string;
  /** Server-side credential fingerprint for restoring the guest's identity binding. */
  credentialHash?: string;
  expiresAt: number;
};

export type NetflixPairingSession = {
  token: string;
  roomId: string;
  guestId: string;
  nickname: string;
  /** Server-side credential fingerprint for restoring the guest's identity binding. */
  credentialHash?: string;
  lastUsedAt: number;
};

/** Uppercase and strip spacing/hyphens so "abcd efgh" matches "ABCDEFGH". */
export function normalizeNetflixCode(raw: string): string {
  return raw.toUpperCase().replace(/[^A-Z0-9]/g, '');
}

function generateCode(): string {
  let code = '';
  for (let index = 0; index < NETFLIX_CODE_LENGTH; index += 1) {
    code += NETFLIX_CODE_ALPHABET[randomInt(NETFLIX_CODE_ALPHABET.length)];
  }
  return code;
}

function generateToken(): string {
  return randomBytes(32).toString('hex');
}

/**
 * Ephemeral, in-memory pairing state for the Netflix Sync extension.
 * Pairing codes are one-time; sessions are bearer tokens for one guest identity
 * in one private room. Nothing here is persisted.
 */
export class NetflixPairingStore {
  private readonly codes = new Map<string, NetflixPairingCode>();
  private readonly sessions = new Map<string, NetflixPairingSession>();
  private readonly latestSyncs = new Map<string, NetflixSyncPayload>();

  constructor(private readonly now: () => number = Date.now) {}

  createCode(input: {
    roomId: string;
    guestId: string;
    nickname: string;
    credentialHash?: string;
  }): {
    code: string;
    expiresAt: number;
  } {
    const now = this.now();
    this.prune(now);
    // Generating a new code supersedes any old code for the same person/room.
    for (const [code, record] of this.codes) {
      if (record.roomId === input.roomId && record.guestId === input.guestId) {
        this.codes.delete(code);
      }
    }
    let code = generateCode();
    while (this.codes.has(code)) code = generateCode();
    const expiresAt = now + NETFLIX_CODE_TTL_MS;
    this.codes.set(code, {
      code,
      roomId: input.roomId,
      guestId: input.guestId,
      nickname: input.nickname,
      credentialHash: input.credentialHash,
      expiresAt,
    });
    this.trim(this.codes, MAX_CODES);
    return { code, expiresAt };
  }

  /** Consume a code. Returns null when it is unknown, expired, or already used. */
  redeemCode(raw: string): NetflixPairingCode | null {
    const code = normalizeNetflixCode(raw);
    if (code.length !== NETFLIX_CODE_LENGTH) return null;
    const now = this.now();
    const record = this.codes.get(code);
    if (!record) return null;
    this.codes.delete(code);
    if (record.expiresAt <= now) return null;
    return record;
  }

  createSession(input: {
    roomId: string;
    guestId: string;
    nickname: string;
    credentialHash?: string;
  }): NetflixPairingSession {
    const now = this.now();
    this.prune(now);
    // One active extension session per guest per room; re-pairing replaces it.
    for (const [token, session] of this.sessions) {
      if (session.roomId === input.roomId && session.guestId === input.guestId) {
        this.sessions.delete(token);
      }
    }
    const token = generateToken();
    const session: NetflixPairingSession = {
      token,
      roomId: input.roomId,
      guestId: input.guestId,
      nickname: input.nickname,
      credentialHash: input.credentialHash,
      lastUsedAt: now,
    };
    this.sessions.set(token, session);
    this.trim(this.sessions, MAX_SESSIONS);
    return session;
  }

  /** Look up a session and refresh its idle timer. */
  getSession(token: string): NetflixPairingSession | null {
    const now = this.now();
    this.prune(now);
    const session = this.sessions.get(token);
    if (!session) return null;
    session.lastUsedAt = now;
    return session;
  }

  deleteSession(token: string): void {
    this.sessions.delete(token);
  }

  /** Invalidate pairing codes and sessions for a guest (after kick/ban). */
  removeGuest(roomId: string, guestId: string): void {
    for (const [code, record] of this.codes) {
      if (record.roomId === roomId && record.guestId === guestId) this.codes.delete(code);
    }
    for (const [token, session] of this.sessions) {
      if (session.roomId === roomId && session.guestId === guestId) this.sessions.delete(token);
    }
  }

  /** Drop all pairing state when a room is deleted. */
  clearRoom(roomId: string): void {
    for (const [code, record] of this.codes) {
      if (record.roomId === roomId) this.codes.delete(code);
    }
    for (const [token, session] of this.sessions) {
      if (session.roomId === roomId) this.sessions.delete(token);
    }
    this.latestSyncs.delete(roomId);
  }

  setLatestSync(payload: NetflixSyncPayload): void {
    this.prune(this.now());
    this.latestSyncs.set(payload.roomId, payload);
    this.trim(this.latestSyncs, MAX_LATEST_SYNCS);
  }

  getLatestSync(roomId: string): NetflixSyncPayload | null {
    const now = this.now();
    this.prune(now);
    const latest = this.latestSyncs.get(roomId);
    if (!latest) return null;
    if (now - latest.at > NETFLIX_LATEST_SYNC_TTL_MS) {
      this.latestSyncs.delete(roomId);
      return null;
    }
    return latest;
  }

  private prune(now: number): void {
    for (const [code, record] of this.codes) {
      if (record.expiresAt <= now) this.codes.delete(code);
    }
    for (const [token, session] of this.sessions) {
      if (now - session.lastUsedAt > NETFLIX_SESSION_IDLE_MS) this.sessions.delete(token);
    }
    for (const [roomId, sync] of this.latestSyncs) {
      if (now - sync.at > NETFLIX_LATEST_SYNC_TTL_MS) this.latestSyncs.delete(roomId);
    }
  }

  private trim<K, V>(map: Map<K, V>, max: number): void {
    while (map.size > max) {
      const oldest = map.keys().next().value as K | undefined;
      if (oldest === undefined) break;
      map.delete(oldest);
    }
  }
}
