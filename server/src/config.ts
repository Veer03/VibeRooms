import 'dotenv/config';
import { z } from 'zod';

const optionalString = z
  .string()
  .optional()
  .transform((v) => (v && v.trim().length > 0 ? v : undefined));

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(4000),
  CLIENT_ORIGIN: z.string().default('http://localhost:5173'),
  /** Express trust proxy setting (e.g. "1" behind Koyeb/Render). Defaults to 1 in production, false in dev. */
  TRUST_PROXY: optionalString,
  /** Maximum number of rooms kept in memory / persisted at once. */
  MAX_ROOMS: z.coerce.number().int().positive().max(2000).default(300),
  /** Empty rooms are deleted from memory + Supabase after this many minutes. */
  ROOM_EMPTY_TTL_MINUTES: z.coerce.number().int().positive().default(120),
  /** Newly created empty rooms stay visible in the lobby for this many minutes. */
  ROOM_LOBBY_EMPTY_GRACE_MINUTES: z.coerce.number().nonnegative().default(5),
  /** Snapshots untouched for this many days are removed from Supabase at boot. */
  ROOM_SNAPSHOT_MAX_AGE_DAYS: z.coerce.number().int().positive().default(30),

  YOUTUBE_API_KEY: optionalString,
  LASTFM_API_KEY: optionalString,
  MUSICBRAINZ_USER_AGENT: optionalString,
  AUDIUS_APP_NAME: optionalString,
  JAMENDO_CLIENT_ID: optionalString,

  SUPABASE_URL: optionalString,
  SUPABASE_ANON_KEY: optionalString,
  SUPABASE_SERVICE_KEY: optionalString,
});

export type Config = z.infer<typeof envSchema>;

/** Parse a comma-separated CLIENT_ORIGIN list (e.g. preview + production Vercel URLs). */
export function parseClientOrigins(raw: string): string[] {
  return raw
    .split(',')
    .map((origin) => origin.trim().replace(/\/+$/, ''))
    .filter(Boolean);
}

export function isExtensionOrigin(origin: string): boolean {
  return /^(chrome|moz)-extension:\/\/[a-z0-9-]+$/i.test(origin.trim());
}

export function isOriginAllowed(origin: string | undefined, allowed: string[]): boolean {
  // Same-origin, server-to-server, and non-browser clients send no Origin.
  if (!origin) return true;
  const normalized = origin.trim().replace(/\/+$/, '');
  // The Netflix Sync extension lives at chrome-extension:// or moz-extension://
  // and pairs with an ephemeral code, so it never relies on browser cookies.
  if (isExtensionOrigin(normalized)) return true;
  if (allowed.includes('*')) return true;
  return allowed.includes(normalized);
}

/** Convert TRUST_PROXY env text into the value Express expects. */
export function resolveTrustProxy(cfg: Pick<Config, 'TRUST_PROXY' | 'NODE_ENV'>): boolean | number | string {
  if (cfg.TRUST_PROXY === undefined) return cfg.NODE_ENV === 'production' ? 1 : false;
  const raw = cfg.TRUST_PROXY.trim().toLowerCase();
  if (raw === 'true' || raw === 'yes') return true;
  if (raw === 'false' || raw === 'no') return false;
  if (/^\d+$/.test(raw)) return Number(raw);
  return cfg.TRUST_PROXY;
}

export function loadConfig(raw: NodeJS.ProcessEnv = process.env): Config {
  const parsed = envSchema.safeParse(raw);
  if (!parsed.success) {
    const details = parsed.error.issues
      .map((issue) => `${issue.path.join('.')}: ${issue.message}`)
      .join('; ');
    throw new Error(`Invalid environment configuration: ${details}`);
  }
  return parsed.data;
}

export const config = loadConfig();
