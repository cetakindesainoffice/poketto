import {
  DEFAULT_CATEGORY_SEEDS,
  DEFAULT_TIMEZONE,
  isValidTimeZone,
  type CategoryRow,
  type ProfileRow,
  type WalletRow,
} from '@poketto/db';
import { DEMO_USER_ID } from './config';
import { uuid } from './ids';
import type { LocalDb } from './localDb';
import { createTransaction, nowIso, setOpeningBalance } from './mutations';

function deviceTimezone(): string {
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    return tz && isValidTimeZone(tz) ? tz : DEFAULT_TIMEZONE;
  } catch {
    return DEFAULT_TIMEZONE;
  }
}

/**
 * Seeds a fresh local account for Demo Mode. Uses the same opening balance,
 * default categories and adjustment categories as the Supabase signup trigger.
 */
export async function seedDemoDb(db: LocalDb): Promise<void> {
  const existing = await db.profile.get(DEMO_USER_ID);
  if (existing) return;

  const timestamp = nowIso();
  const profile: ProfileRow = {
    id: DEMO_USER_ID,
    displayName: 'Mode Demo',
    currency: 'IDR',
    timezone: deviceTimezone(),
    createdAt: timestamp,
    updatedAt: timestamp,
    serverUpdatedAt: timestamp,
  };
  const wallet: WalletRow = {
    id: uuid(),
    name: 'Saldo Utama',
    openingBalanceIdr: 0,
    createdAt: timestamp,
    updatedAt: timestamp,
    deletedAt: null,
    serverUpdatedAt: timestamp,
  };
  const categories: CategoryRow[] = DEFAULT_CATEGORY_SEEDS.map((seed) => ({
    id: uuid(),
    name: seed.name,
    type: seed.type,
    icon: seed.icon,
    isSystem: seed.isSystem,
    createdAt: timestamp,
    updatedAt: timestamp,
    deletedAt: null,
    serverUpdatedAt: timestamp,
  }));

  await db.transaction('rw', db.profile, db.wallets, db.categories, async () => {
    await db.profile.put(profile);
    await db.wallets.put(wallet);
    await db.categories.bulkPut(categories);
  });
}

/**
 * Adds a small, realistic sample dataset on demand (button in Settings).
 * Everything is created through the same local mutations as real entries,
 * so it syncs through the outbox like normal user data.
 */
export async function seedDemoSampleData(db: LocalDb): Promise<void> {
  const wallet = await db.wallets.toCollection().first();
  if (!wallet) throw new Error('Saldo Utama belum tersedia.');
  if (wallet.openingBalanceIdr === 0) {
    await setOpeningBalance(db, 2_500_000);
  }

  const categories = await db.categories.toArray();
  const categoryId = (name: string, type: 'income' | 'expense') => {
    const category = categories.find((c) => c.name === name && c.type === type && !c.deletedAt);
    if (!category) throw new Error(`Kategori "${name}" tidak ditemukan.`);
    return category.id;
  };

  const now = new Date();
  const samples: Array<{
    type: 'income' | 'expense';
    amount: number;
    category: string;
    note: string;
    daysAgo: number;
    hour: number;
  }> = [
    { type: 'income', amount: 8_500_000, category: 'Gaji', note: 'Gaji bulanan', daysAgo: 26, hour: 9 },
    { type: 'expense', amount: 1_250_000, category: 'Rumah', note: 'Listrik & air', daysAgo: 24, hour: 19 },
    { type: 'expense', amount: 3_200_000, category: 'Makan & Minum', note: 'Belanja bulanan', daysAgo: 22, hour: 10 },
    { type: 'expense', amount: 120_000, category: 'Transportasi', note: 'Bensin', daysAgo: 18, hour: 8 },
    { type: 'income', amount: 750_000, category: 'Usaha', note: 'Penjualan online', daysAgo: 15, hour: 14 },
    { type: 'expense', amount: 85_000, category: 'Hiburan', note: 'Nonton bioskop', daysAgo: 12, hour: 19 },
    { type: 'expense', amount: 150_000, category: 'Kesehatan', note: 'Vitamin', daysAgo: 9, hour: 16 },
    { type: 'expense', amount: 48_000, category: 'Makan & Minum', note: 'Kopi & roti', daysAgo: 5, hour: 9 },
    { type: 'expense', amount: 250_000, category: 'Tagihan', note: 'Internet bulanan', daysAgo: 3, hour: 11 },
    { type: 'expense', amount: 35_000, category: 'Makan & Minum', note: 'Makan siang', daysAgo: 0, hour: 12 },
  ];

  for (const sample of samples) {
    const when = new Date(now.getTime() - sample.daysAgo * 86_400_000);
    when.setHours(sample.hour, 0, 0, 0);
    await createTransaction(db, {
      type: sample.type,
      amountIdr: sample.amount,
      categoryId: categoryId(sample.category, sample.type),
      note: sample.note,
      occurredAt: when.toISOString(),
    });
  }
}
