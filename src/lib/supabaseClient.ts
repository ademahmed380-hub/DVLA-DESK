import { createClient, type SupabaseClient } from '@supabase/supabase-js';

/**
 * Centralized Supabase Browser Client
 *
 * - Reads ONLY public Vite environment variables (`VITE_SUPABASE_URL` and
 *   `VITE_SUPABASE_ANON_KEY`). Never expose `SUPABASE_SERVICE_ROLE_KEY` here.
 * - Returns `null` when credentials are missing so callers honestly fall back
 *   to Local Prototype Demo Mode instead of pretending a connection exists.
 */

const rawUrl =
  typeof import.meta !== 'undefined' && import.meta.env
    ? String(import.meta.env.VITE_SUPABASE_URL ?? '').trim()
    : '';

const rawAnonKey =
  typeof import.meta !== 'undefined' && import.meta.env
    ? String(import.meta.env.VITE_SUPABASE_ANON_KEY ?? '').trim()
    : '';

function isValidSupabaseUrl(url: string): boolean {
  if (!url) return false;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export const SUPABASE_CONFIGURED = isValidSupabaseUrl(rawUrl) && rawAnonKey.length > 0;

export function getSupabaseClient(): SupabaseClient | null {
  if (!SUPABASE_CONFIGURED) {
    return null;
  }
  return cachedClient;
}

const cachedClient: SupabaseClient | null = SUPABASE_CONFIGURED
  ? createClient(rawUrl, rawAnonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
        storageKey: 'dvla_desk_supabase_auth',
      },
      realtime: {
        params: {
          eventsPerSecond: 10,
        },
      },
    })
  : null;

export const supabase = cachedClient;

export interface SupabaseConnectionSummary {
  configured: boolean;
  mode: 'supabase' | 'demo';
  urlPresent: boolean;
  anonKeyPresent: boolean;
  missingVars: string[];
  statusMessage: string;
}

export function getSupabaseConnectionSummary(): SupabaseConnectionSummary {
  const urlPresent = isValidSupabaseUrl(rawUrl);
  const anonKeyPresent = rawAnonKey.length > 0;
  const missingVars: string[] = [];
  if (!urlPresent) missingVars.push('VITE_SUPABASE_URL');
  if (!anonKeyPresent) missingVars.push('VITE_SUPABASE_ANON_KEY');

  if (urlPresent && anonKeyPresent) {
    return {
      configured: true,
      mode: 'supabase',
      urlPresent,
      anonKeyPresent,
      missingVars: [],
      statusMessage: 'Supabase Auth, PostgreSQL, Storage, and Realtime client initialized.',
    };
  }

  return {
    configured: false,
    mode: 'demo',
    urlPresent,
    anonKeyPresent,
    missingVars,
    statusMessage: `Supabase credentials not configured (${missingVars.join(', ')}). Running in Local Prototype Demo Mode.`,
  };
}
