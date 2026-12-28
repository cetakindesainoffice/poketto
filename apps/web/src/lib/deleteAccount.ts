import { getSupabase } from './supabase';

/**
 * Error raised when either the database RPC `delete_my_account` (preferred)
 * or the optional `delete-account` Edge Function is not deployed yet.
 */
export const DELETE_ACCOUNT_NOT_DEPLOYED_MESSAGE =
  'Fitur hapus akun belum tersedia di server. Pastikan migrasi database terbaru sudah dijalankan.';

const NETWORK_ERROR_PATTERN = /failed to send a request|failed to fetch|networkerror|load failed|fetch failed/i;

function isNetworkError(message: string): boolean {
  return NETWORK_ERROR_PATTERN.test(message);
}

function isMissingFunctionError(code: string | undefined, message: string): boolean {
  return code === 'PGRST202' || code === '42883' || /could not find the function|function .* does not exist/i.test(message);
}

async function readFunctionError(error: {
  message?: string;
  context?: unknown;
}): Promise<{ message: string; status: number | null }> {
  let message = error.message || '';
  let status: number | null = null;
  const context = error.context;
  if (context && typeof context === 'object') {
    const response = context as Response;
    if (typeof response.status === 'number') status = response.status;
    if (typeof response.json === 'function') {
      try {
        const body = (await response.json()) as { error?: string; message?: string; code?: string };
        if (body?.error) message = body.error;
        else if (body?.message) message = body.message;
        else if (body?.code === 'NOT_FOUND') message = body.code;
      } catch {
        // Body was not JSON; keep the original message.
      }
    }
  }
  return { message, status };
}

interface RpcResult {
  error: { code?: string; message?: string; details?: string | null; hint?: string | null } | null;
}

/**
 * Permanently deletes the signed-in account.
 *
 * 1. Calls the `delete_my_account()` RPC created by the SQL migration. It runs
 *    as the function owner, derives the account from `auth.uid()` and removes
 *    the `auth.users` row; all app rows cascade.
 * 2. If that RPC is not installed, falls back to the optional `delete-account`
 *    Edge Function so projects that deployed it keep working.
 */
export async function invokeDeleteAccount(): Promise<void> {
  const supabase = getSupabase();

  let rpc: RpcResult;
  try {
    rpc = (await supabase.rpc('delete_my_account')) as RpcResult;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (isNetworkError(message)) {
      throw new Error('Tidak dapat terhubung ke server. Periksa koneksi internet Anda.');
    }
    throw new Error(message || 'Gagal menghapus akun. Silakan coba lagi.');
  }

  if (!rpc.error) return;

  const rpcCode = rpc.error.code;
  const rpcMessage = rpc.error.message ?? '';
  if (!isMissingFunctionError(rpcCode, rpcMessage)) {
    if (isNetworkError(rpcMessage)) {
      throw new Error('Tidak dapat terhubung ke server. Periksa koneksi internet Anda.');
    }
    if (rpcCode === '42501' || /tidak terautentikasi|jwt|permission denied/i.test(rpcMessage)) {
      throw new Error('Sesi tidak valid atau akses ditolak. Silakan masuk kembali lalu coba lagi.');
    }
    throw new Error('Gagal menghapus akun. Silakan coba lagi.');
  }

  // Legacy path: `delete-account` Edge Function.
  let result: {
    data: unknown;
    error: { message?: string; context?: unknown } | null;
  };
  try {
    result = (await supabase.functions.invoke('delete-account', {
      method: 'POST',
      body: {},
    })) as typeof result;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (isNetworkError(message)) {
      throw new Error('Tidak dapat terhubung ke server. Periksa koneksi internet Anda.');
    }
    throw new Error(message || 'Gagal menghapus akun.');
  }
  const { data, error } = result;
  if (error) {
    const details = await readFunctionError(error as { message?: string; context?: unknown });
    if (
      details.status === 404 ||
      details.message === 'NOT_FOUND' ||
      /requested function was not found/i.test(details.message) ||
      isMissingFunctionError(undefined, details.message)
    ) {
      throw new Error(DELETE_ACCOUNT_NOT_DEPLOYED_MESSAGE);
    }
    if (isNetworkError(details.message)) {
      throw new Error('Tidak dapat terhubung ke server. Periksa koneksi internet Anda.');
    }
    throw new Error(details.message || 'Gagal menghapus akun.');
  }
  const payload = data as { error?: string } | null;
  if (payload && typeof payload === 'object' && payload.error) {
    throw new Error(payload.error);
  }
}
