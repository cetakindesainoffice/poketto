import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  rpc: vi.fn(),
  invoke: vi.fn(),
}));

vi.mock('./supabase', () => ({
  getSupabase: () => ({
    rpc: mocks.rpc,
    functions: { invoke: mocks.invoke },
  }),
}));

import { DELETE_ACCOUNT_NOT_DEPLOYED_MESSAGE, invokeDeleteAccount } from './deleteAccount';

function httpError(status: number, body: unknown) {
  return {
    message: 'Edge Function returned a non-2xx status code',
    context: {
      status,
      json: async () => body,
    },
  };
}

describe('delete account', () => {
  beforeEach(() => {
    mocks.rpc.mockReset();
    mocks.invoke.mockReset();
  });

  it('uses the delete_my_account RPC when available', async () => {
    mocks.rpc.mockResolvedValue({ data: null, error: null });
    await expect(invokeDeleteAccount()).resolves.toBeUndefined();
    expect(mocks.rpc).toHaveBeenCalledWith('delete_my_account');
    expect(mocks.invoke).not.toHaveBeenCalled();
  });

  it('falls back to the delete-account Edge Function when the RPC is not installed', async () => {
    mocks.rpc.mockResolvedValue({
      data: null,
      error: {
        code: 'PGRST202',
        message: 'Could not find the function public.delete_my_account without parameters in the schema cache',
      },
    });
    mocks.invoke.mockResolvedValue({ data: { ok: true }, error: null });

    await expect(invokeDeleteAccount()).resolves.toBeUndefined();
    expect(mocks.invoke).toHaveBeenCalledWith('delete-account', { method: 'POST', body: {} });
  });

  it('reports a clear message when neither server helper is deployed', async () => {
    mocks.rpc.mockResolvedValue({
      data: null,
      error: { code: 'PGRST202', message: 'Could not find the function public.delete_my_account' },
    });
    mocks.invoke.mockResolvedValue({
      data: null,
      error: httpError(404, { code: 'NOT_FOUND', message: 'Requested function was not found' }),
    });

    await expect(invokeDeleteAccount()).rejects.toThrow(DELETE_ACCOUNT_NOT_DEPLOYED_MESSAGE);
  });

  it('maps RPC permission errors to an invalid-session message', async () => {
    mocks.rpc.mockResolvedValue({
      data: null,
      error: { code: '42501', message: 'Tidak terautentikasi.' },
    });
    await expect(invokeDeleteAccount()).rejects.toThrow(/Sesi tidak valid/);
    expect(mocks.invoke).not.toHaveBeenCalled();
  });

  it('maps network failures to an offline-friendly message', async () => {
    mocks.rpc.mockRejectedValue(new TypeError('Failed to fetch'));
    await expect(invokeDeleteAccount()).rejects.toThrow(/Tidak dapat terhubung ke server/);
  });

  it('does not leak raw RPC errors to the user', async () => {
    mocks.rpc.mockResolvedValue({
      data: null,
      error: { code: 'XX000', message: 'internal database details' },
    });
    await expect(invokeDeleteAccount()).rejects.toThrow('Gagal menghapus akun. Silakan coba lagi.');
  });

  it('surfaces the server error message from the Edge Function', async () => {
    mocks.rpc.mockResolvedValue({
      data: null,
      error: { code: '42883', message: 'function public.delete_my_account() does not exist' },
    });
    mocks.invoke.mockResolvedValue({
      data: null,
      error: httpError(500, { error: 'Gagal menghapus akun. Silakan coba lagi.' }),
    });
    await expect(invokeDeleteAccount()).rejects.toThrow('Gagal menghapus akun. Silakan coba lagi.');
  });
});
