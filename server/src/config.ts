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
  /** Empty rooms are deleted from memory + Supabase after this many minutes. */
  ROOM_EMPTY_TTL_MINUTES: z.coerce.number().int().positive().default(120),
  /** Newly created empty rooms stay visible in the lobby for this many minutes. */
  ROOM_LOBBY_EMPTY_GRACE_MINUTES: z.coerce.number().nonnegative().default(5),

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
