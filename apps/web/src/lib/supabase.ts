import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { appConfig, isSupabaseConfigured } from './config';

let cached: SupabaseClient | null = null;

/**
 * Lazily creates the Supabase client with the public anon key only.
 * The service_role key must never be shipped to the browser/app.
 */
export function getSupabase(): SupabaseClient {
  if (cached) return cached;
  if (!isSupabaseConfigured()) {
    throw new Error('Supabase belum dikonfigurasi. Isi VITE_SUPABASE_URL dan VITE_SUPABASE_ANON_KEY.');
  }
  cached = createClient(appConfig.supabaseUrl, appConfig.supabaseAnonKey, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      // We use OTP codes (works identically in browser and Capacitor WebView),
      // so there is no auth fragment/query in the URL to detect.
      detectSessionInUrl: false,
      storageKey: 'poketto-auth',
    },
  });
  return cached;
}
