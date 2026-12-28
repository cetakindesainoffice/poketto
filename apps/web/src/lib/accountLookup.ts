import { getSupabase } from './supabase';

export type AccountLookupResult = 'exists' | 'missing' | 'unknown';

function isMissingFunctionError(code: string | undefined, message: string): boolean {
  return (
    code === 'PGRST202' ||
    code === '42883' ||
    /could not find the function|function .* does not exist/i.test(message)
  );
}

/**
 * Asks the server whether an auth account exists for `email`.
 *
 * Supabase password sign-in answers with the same `invalid_credentials` error
 * for an unknown email and for a wrong password. The optional `account_exists`
 * RPC (migration 20261228000002) lets the UI tell those cases apart. Any
 * failure — including the RPC not being installed yet — resolves to `unknown`
 * so the login screen can fall back to its generic, signup-friendly message
 * instead of blocking sign-in.
 */
export async function lookupAccount(email: string): Promise<AccountLookupResult> {
  const normalized = email.trim().toLowerCase();
  if (!normalized) return 'unknown';

  try {
    const { data, error } = await getSupabase().rpc('account_exists', { p_email: normalized });
    if (error) {
      // PGRST202/42883: migration not applied on this project yet.
      if (isMissingFunctionError(error.code, error.message ?? '')) return 'unknown';
      return 'unknown';
    }
    if (data === true) return 'exists';
    if (data === false) return 'missing';
    return 'unknown';
  } catch {
    return 'unknown';
  }
}
