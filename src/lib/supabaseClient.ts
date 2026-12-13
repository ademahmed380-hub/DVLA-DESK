import { createClient, type SupabaseClient } from '@supabase/supabase-js';

/**
 * Centralized Supabase Browser Client
 *
 * - Reads ONLY public Vite environment variables (`VITE_SUPABASE_URL` and
 *   `VITE_SUPABASE_PUBLISHABLE_KEY`). Never expose a Supabase secret key here.
 * - Returns `null` when credentials are missing so callers honestly fall back
 *   to local storage mode with no seeded staff records.
 */

const rawUrl =
  typeof import.meta !== 'undefined' && import.meta.env
    ? String(import.meta.env.VITE_SUPABASE_URL ?? '').trim()
    : '';

const rawPublishableKey =
  typeof import.meta !== 'undefined' && import.meta.env
    ? String(
        import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ??
          import.meta.env.VITE_SUPABASE_ANON_KEY ??
          ''
      ).trim()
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

export const SUPABASE_CONFIGURED = isValidSupabaseUrl(rawUrl) && rawPublishableKey.length > 0;

export function getSupabaseClient(): SupabaseClient | null {
  if (!SUPABASE_CONFIGURED) {
    return null;
  }
  return cachedClient;
}

const cachedClient: SupabaseClient | null = SUPABASE_CONFIGURED
  ? createClient(rawUrl, rawPublishableKey, {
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
  publishableKeyPresent: boolean;
  missingVars: string[];
  statusMessage: string;
}

export function getSupabaseConnectionSummary(): SupabaseConnectionSummary {
  const urlPresent = isValidSupabaseUrl(rawUrl);
  const publishableKeyPresent = rawPublishableKey.length > 0;
  const missingVars: string[] = [];
  if (!urlPresent) missingVars.push('VITE_SUPABASE_URL');
  if (!publishableKeyPresent) missingVars.push('VITE_SUPABASE_PUBLISHABLE_KEY');

  if (urlPresent && publishableKeyPresent) {
    return {
      configured: true,
      mode: 'supabase',
      urlPresent,
      publishableKeyPresent,
      missingVars: [],
      statusMessage: 'Supabase Auth, PostgreSQL, Storage, and Realtime client initialized.',
    };
  }

  return {
    configured: false,
    mode: 'demo',
    urlPresent,
      publishableKeyPresent,
    missingVars,
    statusMessage: `Supabase credentials not configured (${missingVars.join(', ')}). Local demo sign-in is available; configure Supabase for real staff authentication.`,
  };
}
