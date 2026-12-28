import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it } from 'vitest';
import {
  DEFAULT_CATEGORY_SEEDS,
  type EntityName,
  type EntityRow,
  type TransactionRow,
} from '@poketto/db';
import { LocalDb, outboxKey } from '../localDb';
import {
  adjustBalanceTo,
  createCategory,
  createTransaction,
  deleteCategory,
  deleteTransaction,
  getPrimaryWallet,
  setOpeningBalance,
  updateTransaction,
} from '../mutations';
import { SyncEngine } from './engine';
import { SyncBackendError, type PushOutcome, type SyncBackend } from './types';

const USER_ID = '11111111-1111-4111-8111-111111111111';
const WALLET_ID = '22222222-2222-4222-8222-222222222222';
const BASE_TIME = Date.parse('2026-12-28T02:00:00.000Z');

let dbCounter = 0;
const openDbs: LocalDb[] = [];

afterEach(async () => {
  for (const db of openDbs.splice(0)) {
    db.close();
    await db.delete();
  }
});

interface Failure {
  permanent: boolean;
  message: string;
}

/** In-memory LWW server mirroring the Supabase backend semantics. */
class FakeBackend implements SyncBackend {
  readonly server = new Map<string, EntityRow>();
  readonly pushOrder: string[] = [];
  failures: Failure[] = [];
  applyThenFail = false;
  private serverClock = BASE_TIME + 100_000;

  private key(entity: EntityName, id: string): string {
    return `${entity}:${id}`;
  }

  seed(entity: EntityName, row: EntityRow): void {
    this.server.set(this.key(entity, row.id), row);
  }

  async push(entity: EntityName, row: EntityRow): Promise<PushOutcome> {
    const failure = this.failures.shift();
    if (failure && !this.applyThenFail) {
      throw new SyncBackendError(failure.message, failure.permanent);
    }

    this.pushOrder.push(this.key(entity, row.id));
    const key = this.key(entity, row.id);
    const existing = this.server.get(key);
    if (existing && Date.parse(existing.updatedAt) >= Date.parse(row.updatedAt)) {
      return { applied: false, row: existing };
    }
    const stored = {
      ...row,
      serverUpdatedAt: new Date((this.serverClock += 1_000)).toISOString(),
    } as EntityRow;
    this.server.set(key, stored);

    if (failure) throw new SyncBackendError(failure.message, failure.permanent);
    return { applied: true, row: stored };
  }

  async pull(entity: EntityName, sinceIso: string | null): Promise<EntityRow[]> {
    const sinceMs = sinceIso ? Date.parse(sinceIso) - 10_000 : -Infinity;
    return [...this.server.entries()]
      .filter(([key]) => key.startsWith(`${entity}:`))
      .map(([, row]) => row)
      .filter((row) => Date.parse(row.serverUpdatedAt ?? '') >= sinceMs)
      .sort((a, b) => Date.parse(a.serverUpdatedAt ?? '') - Date.parse(b.serverUpdatedAt ?? ''));
  }
}

interface TestContext {
  db: LocalDb;
  backend: FakeBackend;
  engine: SyncEngine;
  clock: { now: number };
  categoryId: (name: string) => Promise<string>;
}

async function setup(): Promise<TestContext> {
  dbCounter += 1;
  const db = new LocalDb(`poketto_test_${dbCounter}`);
  openDbs.push(db);
  const seededAt = new Date(BASE_TIME).toISOString();

  const wallet = {
    id: WALLET_ID,
    name: 'Saldo Utama',
    openingBalanceIdr: 1_000_000,
    createdAt: seededAt,
    updatedAt: seededAt,
    deletedAt: null,
    serverUpdatedAt: seededAt,
  };
  await db.profile.put({
    id: USER_ID,
    displayName: 'Gerry',
    currency: 'IDR',
    timezone: 'Asia/Jakarta',
    createdAt: seededAt,
    updatedAt: seededAt,
    serverUpdatedAt: seededAt,
  });
  await db.wallets.put(wallet);

  const backend = new FakeBackend();
  backend.seed('wallet', wallet);

  let seedIndex = 0;
  for (const seed of DEFAULT_CATEGORY_SEEDS) {
    seedIndex += 1;
    const row = {
      id: `00000000-0000-4000-8000-${String(seedIndex).padStart(12, '0')}`,
      name: seed.name,
      type: seed.type,
      icon: seed.icon,
      isSystem: seed.isSystem,
      createdAt: seededAt,
      updatedAt: seededAt,
      deletedAt: null,
      serverUpdatedAt: seededAt,
    };
    await db.categories.add(row);
    backend.seed('category', row);
  }

  const clock = { now: BASE_TIME + 60_000 };
  const engine = new SyncEngine(db, backend, { now: () => clock.now });
  const categoryId = async (name: string) => {
    const found = await db.categories.where('name').equals(name).first();
    if (!found) throw new Error(`missing seed category ${name}`);
    return found.id;
  };
  return { db, backend, engine, clock, categoryId };
}

const ID = { now: (ctx: TestContext) => ctx.clock.now };

describe('SyncEngine offline queue', () => {
  it('keeps offline changes queued, then pushes with idempotent client IDs', async () => {
    const ctx = await setup();
    const foodId = await ctx.categoryId('Makan & Minum');

    ctx.backend.failures.push({ permanent: false, message: 'Tidak ada koneksi internet.' });
    const tx = await createTransaction(
      ctx.db,
      {
        type: 'expense',
        amountIdr: 25_000,
        categoryId: foodId,
        note: 'Kopi',
        occurredAt: new Date(ID.now(ctx)).toISOString(),
      },
      ID.now(ctx),
    );
    expect(await ctx.db.outbox.count()).toBe(1);
    expect(tx.serverUpdatedAt).toBeNull();

    await expect(ctx.engine.sync()).rejects.toThrow('Tidak ada koneksi internet.');
    expect(await ctx.db.outbox.count()).toBe(1);
    expect(ctx.backend.server.size).toBe(17); // 16 categories + 1 wallet, nothing pushed yet

    const entry = await ctx.db.outbox.get(outboxKey('transaction', tx.id));
    expect(entry?.retryCount).toBe(1);
    expect(entry?.permanent).toBe(false);

    ctx.clock.now += 10_000; // let backoff expire
    const result = await ctx.engine.sync();
    expect(result.pushed).toBe(1);
    expect(result.conflicts).toBe(0);
    expect(await ctx.db.outbox.count()).toBe(0);

    const local = await ctx.db.transactions.get(tx.id);
    expect(local?.serverUpdatedAt).toBeTruthy();
    expect(ctx.backend.pushOrder).toEqual([`transaction:${tx.id}`]);
    expect(ctx.backend.server.get(`transaction:${tx.id}`)?.id).toBe(tx.id);
  });

  it('retries an applied-but-unacknowledged push without duplicating it', async () => {
    const ctx = await setup();
    const foodId = await ctx.categoryId('Makan & Minum');
    const tx = await createTransaction(
      ctx.db,
      {
        type: 'expense',
        amountIdr: 15_000,
        categoryId: foodId,
        note: 'Roti',
        occurredAt: new Date(ID.now(ctx)).toISOString(),
      },
      ID.now(ctx),
    );

    // Server applies the insert, but the response is lost on the way back.
    ctx.backend.failures.push({ permanent: false, message: 'Network timeout' });
    ctx.backend.applyThenFail = true;
    await expect(ctx.engine.sync()).rejects.toThrow('Network timeout');
    expect(ctx.backend.server.get(`transaction:${tx.id}`)).toBeTruthy();
    expect(await ctx.db.outbox.count()).toBe(1);
    expect((await ctx.db.transactions.get(tx.id))?.serverUpdatedAt).toBeNull();

    ctx.clock.now += 10_000;
    ctx.backend.applyThenFail = false;
    const result = await ctx.engine.sync();
    expect(result.conflicts).toBe(1); // server reported the equal version
    expect(await ctx.db.outbox.count()).toBe(0);
    expect((await ctx.db.transactions.get(tx.id))?.serverUpdatedAt).toBeTruthy();
    // Still a single row on the server.
    expect(
      [...ctx.backend.server.keys()].filter((key) => key === `transaction:${tx.id}`),
    ).toHaveLength(1);
  });

  it('coalesces repeated offline edits into one queued snapshot', async () => {
    const ctx = await setup();
    const foodId = await ctx.categoryId('Makan & Minum');
    const tx = await createTransaction(
      ctx.db,
      {
        type: 'expense',
        amountIdr: 10_000,
        categoryId: foodId,
        note: 'Awal',
        occurredAt: new Date(ID.now(ctx)).toISOString(),
      },
      ID.now(ctx),
    );
    await updateTransaction(
      ctx.db,
      tx.id,
      {
        type: 'expense',
        amountIdr: 20_000,
        categoryId: foodId,
        note: 'Edit 1',
        occurredAt: tx.occurredAt,
      },
      ID.now(ctx),
    );
    const updated = await updateTransaction(
      ctx.db,
      tx.id,
      {
        type: 'expense',
        amountIdr: 30_000,
        categoryId: foodId,
        note: 'Edit 2',
        occurredAt: tx.occurredAt,
      },
      ID.now(ctx),
    );

    expect(await ctx.db.outbox.count()).toBe(1);
    const entry = await ctx.db.outbox.get(outboxKey('transaction', tx.id));
    expect(entry?.queuedUpdatedAt).toBe(updated.updatedAt);

    await ctx.engine.sync();
    expect(ctx.backend.pushOrder).toEqual([`transaction:${tx.id}`]);
    const onServer = ctx.backend.server.get(`transaction:${tx.id}`) as TransactionRow;
    expect(onServer.amountIdr).toBe(30_000);
    expect(onServer.note).toBe('Edit 2');
  });

  it('marks permanent failures without blocking unrelated items and retries on demand', async () => {
    const ctx = await setup();
    const foodId = await ctx.categoryId('Makan & Minum');
    const transportId = await ctx.categoryId('Transportasi');

    // The first transaction push will fail permanently.
    const bad = await createTransaction(
      ctx.db,
      {
        type: 'expense',
        amountIdr: 10_000,
        categoryId: foodId,
        note: 'Gagal',
        occurredAt: new Date(ID.now(ctx)).toISOString(),
      },
      ID.now(ctx),
    );
    // The fake backend fails the first push it receives; give `good` a strictly
    // later queuedAt so the push order (bad first) is deterministic.
    ctx.clock.now += 10;
    const good = await createTransaction(
      ctx.db,
      {
        type: 'expense',
        amountIdr: 20_000,
        categoryId: transportId,
        note: 'Berhasil',
        occurredAt: new Date(ID.now(ctx)).toISOString(),
      },
      ID.now(ctx),
    );

    ctx.backend.failures.push({ permanent: true, message: 'Data ditolak validasi server.' });
    const result = await ctx.engine.sync();
    expect(result.pushed).toBe(1);
    expect(await ctx.db.outbox.count()).toBe(1);

    const failed = await ctx.db.outbox.get(outboxKey('transaction', bad.id));
    expect(failed?.permanent).toBe(true);
    expect(failed?.lastError).toContain('validasi');
    expect(await ctx.db.outbox.get(outboxKey('transaction', good.id))).toBeUndefined();
    expect((await ctx.db.transactions.get(good.id))?.serverUpdatedAt).toBeTruthy();

    // Further automatic syncs skip the permanent item until retryFailed() is called.
    await ctx.engine.sync();
    expect(ctx.backend.server.has(`transaction:${bad.id}`)).toBe(false);

    await ctx.engine.retryFailed();
    const retry = await ctx.engine.sync();
    expect(retry.pushed).toBe(1);
    expect(await ctx.db.outbox.count()).toBe(0);
    expect((await ctx.db.transactions.get(bad.id))?.serverUpdatedAt).toBeTruthy();
  });

  it('pushes categories before transactions and category tombstones after them', async () => {
    const ctx = await setup();
    const foodId = await ctx.categoryId('Makan & Minum');

    const cat = await createCategory(
      ctx.db,
      { name: 'Kopi Kekinian', type: 'expense', icon: 'coffee' },
      ID.now(ctx),
    );
    const txWithNewCat = await createTransaction(
      ctx.db,
      {
        type: 'expense',
        amountIdr: 18_000,
        categoryId: cat.id,
        note: 'Latte',
        occurredAt: new Date(ID.now(ctx)).toISOString(),
      },
      ID.now(ctx),
    );

    // A synced category used by a new offline transaction, then soft-deleted offline.
    const syncedId = `00000000-0000-4000-8000-${String(
      DEFAULT_CATEGORY_SEEDS.findIndex((s) => s.name === 'Transportasi') + 1,
    ).padStart(12, '0')}`;
    const txWithDeletedCat = await createTransaction(
      ctx.db,
      {
        type: 'expense',
        amountIdr: 12_000,
        categoryId: syncedId,
        note: 'Ojek',
        occurredAt: new Date(ID.now(ctx)).toISOString(),
      },
      ID.now(ctx),
    );
    const tombstone = await deleteCategory(ctx.db, syncedId, ID.now(ctx));
    expect(tombstone).toBe('tombstoned');

    await ctx.engine.sync();
    expect(await ctx.db.outbox.count()).toBe(0);

    const order = ctx.backend.pushOrder;
    expect(order.indexOf(`category:${cat.id}`)).toBeLessThan(order.indexOf(`transaction:${txWithNewCat.id}`));
    expect(order.indexOf(`transaction:${txWithDeletedCat.id}`)).toBeLessThan(
      order.indexOf(`category:${syncedId}`),
    );

    const serverCat = ctx.backend.server.get(`category:${syncedId}`);
    expect(serverCat && 'deletedAt' in serverCat ? serverCat.deletedAt : null).toBeTruthy();
    expect(ctx.backend.server.get(`transaction:${txWithDeletedCat.id}`)).toBeTruthy();
    expect(foodId).toBeTruthy();
  });

  it('blocks deleting a never-synced category that is still used offline', async () => {
    const ctx = await setup();
    const cat = await createCategory(
      ctx.db,
      { name: 'Hobi', type: 'expense', icon: 'gamepad-2' },
      ID.now(ctx),
    );
    await createTransaction(
      ctx.db,
      {
        type: 'expense',
        amountIdr: 50_000,
        categoryId: cat.id,
        note: 'Game',
        occurredAt: new Date(ID.now(ctx)).toISOString(),
      },
      ID.now(ctx),
    );
    await expect(deleteCategory(ctx.db, cat.id, ID.now(ctx))).rejects.toThrow(/belum tersinkron/);
    expect(await ctx.db.categories.get(cat.id)).toBeTruthy();
  });

  it('removes never-synced transactions and unused categories without queueing', async () => {
    const ctx = await setup();
    const foodId = await ctx.categoryId('Makan & Minum');
    const tx = await createTransaction(
      ctx.db,
      {
        type: 'expense',
        amountIdr: 5_000,
        categoryId: foodId,
        note: 'Batal',
        occurredAt: new Date(ID.now(ctx)).toISOString(),
      },
      ID.now(ctx),
    );
    expect(await ctx.db.outbox.count()).toBe(1);
    expect(await deleteTransaction(ctx.db, tx.id, ID.now(ctx))).toBe('deleted');
    expect(await ctx.db.transactions.get(tx.id)).toBeUndefined();
    expect(await ctx.db.outbox.count()).toBe(0);

    const cat = await createCategory(ctx.db, { name: 'Sementara', type: 'income', icon: 'gift' }, ID.now(ctx));
    expect(await deleteCategory(ctx.db, cat.id, ID.now(ctx))).toBe('deleted');
    expect(await ctx.db.categories.get(cat.id)).toBeUndefined();
    expect(await ctx.db.outbox.count()).toBe(0);
  });
});

describe('SyncEngine conflict resolution and reconciliation', () => {
  it('lets the server win when it has a newer version (LWW)', async () => {
    const ctx = await setup();
    const foodId = await ctx.categoryId('Makan & Minum');
    const tx = await createTransaction(
      ctx.db,
      {
        type: 'expense',
        amountIdr: 10_000,
        categoryId: foodId,
        note: 'Lokal lama',
        occurredAt: new Date(ID.now(ctx)).toISOString(),
      },
      ID.now(ctx),
    );

    // Another device already synced a newer edit for the same transaction.
    const serverRow: TransactionRow = {
      ...tx,
      note: 'Dari perangkat lain',
      amountIdr: 99_000,
      updatedAt: new Date(ID.now(ctx) + 5_000).toISOString(),
      serverUpdatedAt: new Date(ID.now(ctx) + 6_000).toISOString(),
    };
    ctx.backend.seed('transaction', serverRow);

    const result = await ctx.engine.sync();
    expect(result.conflicts).toBe(1);
    const local = await ctx.db.transactions.get(tx.id);
    expect(local?.note).toBe('Dari perangkat lain');
    expect(local?.amountIdr).toBe(99_000);
    expect(await ctx.db.outbox.count()).toBe(0);
  });

  it('keeps the local pending edit when it is newer than the remote row during pull', async () => {
    const ctx = await setup();
    const foodId = await ctx.categoryId('Makan & Minum');
    const tx = await createTransaction(
      ctx.db,
      {
        type: 'expense',
        amountIdr: 10_000,
        categoryId: foodId,
        note: 'Lokal baru',
        occurredAt: new Date(ID.now(ctx)).toISOString(),
      },
      ID.now(ctx),
    );

    // Remote older version is visible to pull; local pending edit is newer.
    ctx.backend.seed('transaction', {
      ...tx,
      note: 'Remote lama',
      updatedAt: new Date(Date.parse(tx.updatedAt) - 5_000).toISOString(),
      serverUpdatedAt: new Date(ID.now(ctx) + 1_000).toISOString(),
    });

    const result = await ctx.engine.sync();
    expect(result.pushed).toBe(1);
    const local = await ctx.db.transactions.get(tx.id);
    expect(local?.note).toBe('Lokal baru');
    expect(await ctx.db.outbox.count()).toBe(0);
    expect((ctx.backend.server.get(`transaction:${tx.id}`) as TransactionRow).note).toBe('Lokal baru');
  });

  it('adopts a newer remote version over a pending older local edit during pull', async () => {
    const ctx = await setup();
    const foodId = await ctx.categoryId('Makan & Minum');
    const tx = await createTransaction(
      ctx.db,
      {
        type: 'expense',
        amountIdr: 10_000,
        categoryId: foodId,
        note: 'Lokal lama',
        occurredAt: new Date(ID.now(ctx)).toISOString(),
      },
      ID.now(ctx),
    );
    const remoteNewer: TransactionRow = {
      ...tx,
      note: 'Remote lebih baru',
      amountIdr: 77_000,
      updatedAt: new Date(Date.parse(tx.updatedAt) + 60_000).toISOString(),
      serverUpdatedAt: new Date(ID.now(ctx) + 60_000).toISOString(),
    };
    ctx.backend.seed('transaction', remoteNewer);

    // Make the push fail permanently so only pull's merge rule is exercised.
    ctx.backend.failures.push({ permanent: true, message: 'ditolak' });
    const result = await ctx.engine.sync();
    expect(result.pulled + result.conflicts).toBeGreaterThanOrEqual(1);
    const local = await ctx.db.transactions.get(tx.id);
    expect(local?.note).toBe('Remote lebih baru');
    expect(await ctx.db.outbox.count()).toBe(0);
  });

  it('pulls new and tombstoned rows from other devices', async () => {
    const ctx = await setup();
    const foodId = await ctx.categoryId('Makan & Minum');
    const remoteAt = new Date(BASE_TIME - 1_000).toISOString();
    const remoteTx: TransactionRow = {
      id: '33333333-3333-4333-8333-333333333333',
      walletId: WALLET_ID,
      categoryId: foodId,
      type: 'expense',
      amountIdr: 45_000,
      note: 'Dari HP',
      occurredAt: new Date(BASE_TIME).toISOString(),
      createdAt: remoteAt,
      updatedAt: remoteAt,
      deletedAt: null,
      serverUpdatedAt: new Date(BASE_TIME - 500).toISOString(),
    };
    ctx.backend.seed('transaction', remoteTx);

    await ctx.engine.sync();
    expect((await ctx.db.transactions.get(remoteTx.id))?.note).toBe('Dari HP');

    const cursor = (await ctx.db.meta.get('lastPulledAt'))?.value;
    expect(cursor).toBeTruthy();
    const deletedAt = new Date(BASE_TIME + 5_000).toISOString();
    ctx.backend.seed('transaction', {
      ...remoteTx,
      deletedAt,
      updatedAt: deletedAt,
      serverUpdatedAt: new Date(BASE_TIME + 6_000).toISOString(),
    });
    // Cursor overlap ensures the updated row is fetched again.
    await ctx.engine.sync();
    expect((await ctx.db.transactions.get(remoteTx.id))?.deletedAt).toBe(deletedAt);
  });

  it('does not lose a local edit made while a push is in flight', async () => {
    const ctx = await setup();
    const foodId = await ctx.categoryId('Makan & Minum');
    const tx = await createTransaction(
      ctx.db,
      {
        type: 'expense',
        amountIdr: 10_000,
        categoryId: foodId,
        note: 'Versi 1',
        occurredAt: new Date(ID.now(ctx)).toISOString(),
      },
      ID.now(ctx),
    );

    const originalPush = ctx.backend.push.bind(ctx.backend);
    let release: (() => void) | null = null;
    ctx.backend.push = async (entity, row) => {
      const outcome = await originalPush(entity, row);
      await new Promise<void>((resolve) => {
        release = resolve;
      });
      return outcome;
    };

    const syncPromise = ctx.engine.sync();
    await new Promise((resolve) => setTimeout(resolve, 50));
    // Edit locally while the request is still in flight.
    await updateTransaction(
      ctx.db,
      tx.id,
      {
        type: 'expense',
        amountIdr: 12_000,
        categoryId: foodId,
        note: 'Versi 2',
        occurredAt: tx.occurredAt,
      },
      ID.now(ctx),
    );
    (release as (() => void) | null)?.();
    await syncPromise;

    // The entry for version 2 must still be queued, then pushed by the next sync.
    expect(await ctx.db.outbox.count()).toBe(1);
    expect((await ctx.db.transactions.get(tx.id))?.note).toBe('Versi 2');
    ctx.backend.push = originalPush;
    await ctx.engine.sync();
    expect(await ctx.db.outbox.count()).toBe(0);
    expect((ctx.backend.server.get(`transaction:${tx.id}`) as TransactionRow).note).toBe('Versi 2');
  });
});

describe('balance mutations', () => {
  it('computes saldo from ledger: opening balance + transactions, including pending ones', async () => {
    const ctx = await setup();
    const foodId = await ctx.categoryId('Makan & Minum');
    await createTransaction(
      ctx.db,
      {
        type: 'expense',
        amountIdr: 250_000,
        categoryId: foodId,
        note: 'Belanja',
        occurredAt: new Date(ID.now(ctx)).toISOString(),
      },
      ID.now(ctx),
    );

    const adjustment = await adjustBalanceTo(ctx.db, 900_000, ID.now(ctx));
    expect(adjustment?.type).toBe('income');
    expect(adjustment?.amountIdr).toBe(150_000);
    expect(adjustment?.categoryId).toBe(await ctx.categoryId('Penyesuaian Saldo Masuk'));

    const wallet = await getPrimaryWallet(ctx.db);
    expect(wallet?.openingBalanceIdr).toBe(1_000_000);

    await setOpeningBalance(ctx.db, 1_200_000, ID.now(ctx));
    const updatedWallet = await getPrimaryWallet(ctx.db);
    expect(updatedWallet?.openingBalanceIdr).toBe(1_200_000);
    expect(await ctx.db.outbox.get(outboxKey('wallet', WALLET_ID))).toBeTruthy();

    // Target already equals current balance → no new transaction.
    const before = await ctx.db.transactions.count();
    expect(await adjustBalanceTo(ctx.db, 1_100_000, ID.now(ctx))).toBeNull();
    expect(await ctx.db.transactions.count()).toBe(before);
  });
});
