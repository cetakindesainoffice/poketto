export const appConfig = {
  supabaseUrl: (import.meta.env.VITE_SUPABASE_URL ?? '').trim(),
  supabaseAnonKey: (import.meta.env.VITE_SUPABASE_ANON_KEY ?? '').trim(),
  enableDemo: String(import.meta.env.VITE_ENABLE_DEMO ?? '').toLowerCase() === 'true',
};

export function isSupabaseConfigured(): boolean {
  const { supabaseUrl, supabaseAnonKey } = appConfig;
  // Treat the untouched .env.example placeholders as "not configured".
  if (supabaseUrl.includes('YOUR-PROJECT-REF') || supabaseAnonKey.includes('YOUR-ANON')) return false;
  return /^https?:\/\/.+/.test(supabaseUrl) && supabaseAnonKey.length > 20;
}

export const DEMO_USER_ID = '00000000-0000-4000-8000-000000000001';
