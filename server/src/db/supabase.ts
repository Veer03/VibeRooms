import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { config } from '../config.js';

let adminClient: SupabaseClient | null = null;

/** Server-only Supabase client using the service key. Never expose this key to the client. */
export function getSupabaseAdmin(): SupabaseClient {
  if (!config.SUPABASE_URL || !config.SUPABASE_SERVICE_KEY) {
    throw new Error('Supabase is not configured: set SUPABASE_URL and SUPABASE_SERVICE_KEY in server/.env');
  }
  if (!adminClient) {
    adminClient = createClient(config.SUPABASE_URL, config.SUPABASE_SERVICE_KEY, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
  }
  return adminClient;
}

export function isSupabaseConfigured(): boolean {
  return Boolean(config.SUPABASE_URL && config.SUPABASE_SERVICE_KEY);
}
