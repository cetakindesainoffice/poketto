import {
  CATEGORY_ICON_IDS,
  categoryInputSchema,
  computeBalance,
  MAX_CATEGORY_NAME_LENGTH,
  openingBalanceSchema,
  profileInputSchema,
  transactionInputSchema,
  type CategoryInput,
  type CategoryRow,
  type EntityName,
  type ProfileInput,
  type ProfileRow,
  type TransactionInput,
  type TransactionRow,
  type TxType,
  type WalletRow,
} from '@poketto/db';
import { uuid } from './ids';
import { outboxKey, type LocalDb } from './localDb';

export function nowIso(now = Date.now()): string {
  return new Date(now).toISOString();
}

/** Monotonic client timestamp per row: guarantees each local edit is strictly newer. */
export function nextUpdatedAt(previous: string | null | undefined, now = Date.now()): string {
  const prevMs = previous ? Date.parse(previous) : Number.NaN;
  const candidate = Number.isFinite(prevMs) ? Math.max(now, prevMs + 1) : now;
  return new Date(candidate).toISOString();
}

function firstIssue(result: {
  success: boolean;
  error?: { issues?: Array<{ message?: string }> };
}): string {
  return result.error?.issues?.[0]?.message ?? 'Data tidak valid';
}

async function enqueue(
  db: LocalDb,
  entity: EntityName,
  entityId: string,
  updatedAt: string,
  now: number,
): Promise<void> {
  const key = outboxKey(entity, entityId);
  const existing = await db.outbox.get(key);
  await db.outbox.put({
    key,
    entity,
    entityId,
    queuedUpdatedAt: updatedAt,
    queuedAt: existing?.queuedAt ?? now,
    // A fresh local change clears previous permanent errors so it is retried automatically.
    retryCount: 0,
    lastError: null,
    permanent: false,
    nextRetryAt: null,
  });
}

export async function getPrimaryWallet(db: LocalDb): Promise<WalletRow | undefined> {
  return db.wallets.toCollection().first();
}

// ---------------------------------------------------------------------------
// Transactions
// ---------------------------------------------------------------------------

export async function createTransaction(
  db: LocalDb,
  input: TransactionInput,
  now = Date.now(),
): Promise<TransactionRow> {
  const parsed = transactionInputSchema.safeParse(input);
  if (!parsed.success) throw new Error(firstIssue(parsed));
  const data = parsed.data;

  const wallet = await getPrimaryWallet(db);
  if (!wallet || wallet.deletedAt) {
    throw new Error('Saldo Utama belum tersedia. Tunggu sinkronisasi awal selesai.');
  }
  const category = await db.categories.get(data.categoryId);
  if (!category || category.deletedAt) throw new Error('Pilih kategori yang masih aktif.');
  if (category.type !== data.type) throw new Error('Tipe transaksi tidak sesuai dengan kategori.');

  const timestamp = nowIso(now);
  const row: TransactionRow = {
    id: uuid(),
    walletId: wallet.id,
    categoryId: data.categoryId,
    type: data.type,
    amountIdr: data.amountIdr,
    note: data.note,
    occurredAt: data.occurredAt,
    createdAt: timestamp,
    updatedAt: timestamp,
    deletedAt: null,
    serverUpdatedAt: null,
  };

  await db.transaction('rw', db.transactions, db.outbox, async () => {
    await db.transactions.add(row);
    await enqueue(db, 'transaction', row.id, row.updatedAt, now);
  });
  return row;
}

export async function updateTransaction(
  db: LocalDb,
  id: string,
  input: TransactionInput,
  now = Date.now(),
): Promise<TransactionRow> {
  const parsed = transactionInputSchema.safeParse(input);
  if (!parsed.success) throw new Error(firstIssue(parsed));
  const data = parsed.data;

  const existing = await db.transactions.get(id);
  if (!existing || existing.deletedAt) throw new Error('Transaksi tidak ditemukan.');

  const category = await db.categories.get(data.categoryId);
  if (!category) throw new Error('Kategori tidak ditemukan.');
  const categoryChanged = data.categoryId !== existing.categoryId;
  const typeChanged = data.type !== existing.type;
  if ((categoryChanged || typeChanged) && category.deletedAt) {
    throw new Error('Kategori sudah dihapus. Pilih kategori lain.');
  }
  if (category.type !== data.type) {
    throw new Error('Tipe transaksi tidak sesuai dengan kategori.');
  }

  const updatedAt = nextUpdatedAt(existing.updatedAt, now);
  const row: TransactionRow = {
    ...existing,
    categoryId: data.categoryId,
    type: data.type,
    amountIdr: data.amountIdr,
    note: data.note,
    occurredAt: data.occurredAt,
    updatedAt,
  };

  await db.transaction('rw', db.transactions, db.outbox, async () => {
    await db.transactions.put(row);
    await enqueue(db, 'transaction', id, updatedAt, now);
  });
  return row;
}

/**
 * Soft-deletes synced rows (tombstone), but removes never-synced rows outright
 * so they are never sent to the server. Returns what happened.
 */
export async function deleteTransaction(
  db: LocalDb,
  id: string,
  now = Date.now(),
): Promise<'deleted' | 'tombstoned'> {
  const existing = await db.transactions.get(id);
  if (!existing) return 'deleted';

  if (!existing.serverUpdatedAt) {
    await db.transaction('rw', db.transactions, db.outbox, async () => {
      await db.transactions.delete(id);
      await db.outbox.delete(outboxKey('transaction', id));
    });
    return 'deleted';
  }

  const updatedAt = nextUpdatedAt(existing.updatedAt, now);
  await db.transaction('rw', db.transactions, db.outbox, async () => {
    await db.transactions.put({ ...existing, updatedAt, deletedAt: updatedAt });
    await enqueue(db, 'transaction', id, updatedAt, now);
  });
  return 'tombstoned';
}

// ---------------------------------------------------------------------------
// Categories
// ---------------------------------------------------------------------------

export async function createCategory(
  db: LocalDb,
  input: CategoryInput,
  now = Date.now(),
): Promise<CategoryRow> {
  const parsed = categoryInputSchema.safeParse(input);
  if (!parsed.success) throw new Error(firstIssue(parsed));
  const data = parsed.data;
  if (!(CATEGORY_ICON_IDS as readonly string[]).includes(data.icon)) {
    throw new Error('Ikon kategori tidak dikenali.');
  }

  const categories = await db.categories.toArray();
  const duplicate = categories.some(
    (c) =>
      !c.deletedAt &&
      c.type === data.type &&
      c.name.toLocaleLowerCase('id-ID') === data.name.toLocaleLowerCase('id-ID'),
  );
  if (duplicate) throw new Error('Nama kategori sudah ada untuk tipe yang sama.');

  const timestamp = nowIso(now);
  const row: CategoryRow = {
    id: uuid(),
    name: data.name,
    type: data.type,
    icon: data.icon,
    isSystem: false,
    createdAt: timestamp,
    updatedAt: timestamp,
    deletedAt: null,
    serverUpdatedAt: null,
  };

  await db.transaction('rw', db.categories, db.outbox, async () => {
    await db.categories.add(row);
    await enqueue(db, 'category', row.id, row.updatedAt, now);
  });
  return row;
}

export async function updateCategory(
  db: LocalDb,
  id: string,
  input: CategoryInput,
  now = Date.now(),
): Promise<CategoryRow> {
  const parsed = categoryInputSchema.safeParse(input);
  if (!parsed.success) throw new Error(firstIssue(parsed));
  const data = parsed.data;
  if (!(CATEGORY_ICON_IDS as readonly string[]).includes(data.icon)) {
    throw new Error('Ikon kategori tidak dikenali.');
  }

  const existing = await db.categories.get(id);
  if (!existing || existing.deletedAt) throw new Error('Kategori tidak ditemukan.');
  if (existing.isSystem) throw new Error('Kategori sistem tidak dapat diubah.');

  const categories = await db.categories.toArray();
  const duplicate = categories.some(
    (c) =>
      c.id !== id &&
      !c.deletedAt &&
      c.type === data.type &&
      c.name.toLocaleLowerCase('id-ID') === data.name.toLocaleLowerCase('id-ID'),
  );
  if (duplicate) throw new Error('Nama kategori sudah ada untuk tipe yang sama.');

  if (data.type !== existing.type) {
    const used = await db.transactions.where('categoryId').equals(id).count();
    if (used > 0) {
      throw new Error('Tipe kategori tidak dapat diubah karena sudah dipakai transaksi.');
    }
  }

  const updatedAt = nextUpdatedAt(existing.updatedAt, now);
  const row: CategoryRow = {
    ...existing,
    name: data.name.slice(0, MAX_CATEGORY_NAME_LENGTH),
    type: data.type,
    icon: data.icon,
    updatedAt,
  };

  await db.transaction('rw', db.categories, db.outbox, async () => {
    await db.categories.put(row);
    await enqueue(db, 'category', id, updatedAt, now);
  });
  return row;
}

export async function deleteCategory(
  db: LocalDb,
  id: string,
  now = Date.now(),
): Promise<'deleted' | 'tombstoned'> {
  const existing = await db.categories.get(id);
  if (!existing) return 'deleted';
  if (existing.isSystem) throw new Error('Kategori sistem tidak dapat dihapus.');

  const referencing = await db.transactions.where('categoryId').equals(id).toArray();
  const activeReferences = referencing.filter((tx) => !tx.deletedAt);

  if (!existing.serverUpdatedAt) {
    if (activeReferences.length > 0) {
      throw new Error(
        'Kategori baru ini belum tersinkron dan masih dipakai transaksi. Hapus transaksinya dulu atau tunggu sinkronisasi.',
      );
    }
    // Never-synced category: remove it and any never-synced tombstone transactions outright.
    const readyToDrop = referencing.filter((tx) => !tx.serverUpdatedAt);
    await db.transaction('rw', db.categories, db.transactions, db.outbox, async () => {
      for (const tx of readyToDrop) {
        await db.transactions.delete(tx.id);
        await db.outbox.delete(outboxKey('transaction', tx.id));
      }
      await db.categories.delete(id);
      await db.outbox.delete(outboxKey('category', id));
    });
    return 'deleted';
  }

  const updatedAt = nextUpdatedAt(existing.updatedAt, now);
  await db.transaction('rw', db.categories, db.outbox, async () => {
    await db.categories.put({ ...existing, updatedAt, deletedAt: updatedAt });
    await enqueue(db, 'category', id, updatedAt, now);
  });
  return 'tombstoned';
}

// ---------------------------------------------------------------------------
// Wallet: opening balance & balance adjustment
// ---------------------------------------------------------------------------

export async function setOpeningBalance(
  db: LocalDb,
  value: number,
  now = Date.now(),
): Promise<void> {
  const parsed = openingBalanceSchema.safeParse(value);
  if (!parsed.success) throw new Error(firstIssue(parsed));

  const wallet = await getPrimaryWallet(db);
  if (!wallet || wallet.deletedAt) {
    throw new Error('Saldo Utama belum tersedia. Tunggu sinkronisasi awal selesai.');
  }
  if (wallet.openingBalanceIdr === parsed.data) return;

  const updatedAt = nextUpdatedAt(wallet.updatedAt, now);
  await db.transaction('rw', db.wallets, db.outbox, async () => {
    await db.wallets.put({ ...wallet, openingBalanceIdr: parsed.data, updatedAt });
    await enqueue(db, 'wallet', wallet.id, updatedAt, now);
  });
}

/**
 * Sets Saldo Utama to `target` by recording a balancing transaction
 * ("Penyesuaian Saldo Masuk/Keluar"). Returns null when no adjustment is needed.
 */
export async function adjustBalanceTo(
  db: LocalDb,
  target: number,
  now = Date.now(),
): Promise<TransactionRow | null> {
  if (!Number.isInteger(target) || Math.abs(target) > 1_000_000_000_000) {
    throw new Error('Saldo target tidak valid.');
  }
  const wallet = await getPrimaryWallet(db);
  if (!wallet || wallet.deletedAt) {
    throw new Error('Saldo Utama belum tersedia. Tunggu sinkronisasi awal selesai.');
  }

  const transactions = await db.transactions.toArray();
  const current = computeBalance(wallet.openingBalanceIdr, transactions);
  const delta = target - current;
  if (delta === 0) return null;

  const type: TxType = delta > 0 ? 'income' : 'expense';
  const categories = await db.categories.toArray();
  const systemCategory = categories.find(
    (c) => !c.deletedAt && c.isSystem && c.type === type,
  );
  if (!systemCategory) {
    throw new Error('Kategori penyesuaian saldo belum tersedia. Coba sinkronkan ulang.');
  }

  return createTransaction(
    db,
    {
      type,
      amountIdr: Math.abs(delta),
      categoryId: systemCategory.id,
      note: 'Penyesuaian saldo',
      occurredAt: nowIso(now),
    },
    now,
  );
}

// ---------------------------------------------------------------------------
// Profile
// ---------------------------------------------------------------------------

export async function updateProfile(
  db: LocalDb,
  input: ProfileInput,
  now = Date.now(),
): Promise<ProfileRow> {
  const parsed = profileInputSchema.safeParse(input);
  if (!parsed.success) throw new Error(firstIssue(parsed));

  const existing = await db.profile.toCollection().first();
  if (!existing) throw new Error('Profil belum tersedia. Tunggu sinkronisasi awal selesai.');

  const updatedAt = nextUpdatedAt(existing.updatedAt, now);
  const row: ProfileRow = {
    ...existing,
    displayName: parsed.data.displayName,
    timezone: parsed.data.timezone,
    updatedAt,
  };

  await db.transaction('rw', db.profile, db.outbox, async () => {
    await db.profile.put(row);
    await enqueue(db, 'profile', row.id, updatedAt, now);
  });
  return row;
}
