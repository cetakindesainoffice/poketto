import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  rpc: vi.fn(),
}));

vi.mock('./supabase', () => ({
  getSupabase: () => ({ rpc: mocks.rpc }),
}));

import { lookupAccount } from './accountLookup';

describe('account lookup', () => {
  beforeEach(() => {
    mocks.rpc.mockReset();
  });

  it('reports an existing account and normalises the email', async () => {
    mocks.rpc.mockResolvedValue({ data: true, error: null });
    await expect(lookupAccount('  Gerry@Example.COM ')).resolves.toBe('exists');
    expect(mocks.rpc).toHaveBeenCalledWith('account_exists', { p_email: 'gerry@example.com' });
  });

  it('reports a missing account (e.g. after permanent deletion)', async () => {
    mocks.rpc.mockResolvedValue({ data: false, error: null });
    await expect(lookupAccount('baru@example.com')).resolves.toBe('missing');
  });

  it('returns unknown when the account_exists migration has not been applied', async () => {
    mocks.rpc.mockResolvedValue({
      data: null,
      error: {
        code: 'PGRST202',
        message: 'Could not find the function public.account_exists(p_email) in the schema cache',
      },
    });
    await expect(lookupAccount('user@example.com')).resolves.toBe('unknown');
  });

  it('returns unknown on server errors, network failures and unexpected payloads', async () => {
    mocks.rpc.mockResolvedValueOnce({ data: null, error: { code: 'XX000', message: 'boom' } });
    await expect(lookupAccount('user@example.com')).resolves.toBe('unknown');

    mocks.rpc.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    await expect(lookupAccount('user@example.com')).resolves.toBe('unknown');

    mocks.rpc.mockResolvedValueOnce({ data: 'yes', error: null });
    await expect(lookupAccount('user@example.com')).resolves.toBe('unknown');

    await expect(lookupAccount('   ')).resolves.toBe('unknown');
    expect(mocks.rpc).toHaveBeenCalledTimes(3);
  });
});
