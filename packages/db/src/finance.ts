import { CHART_COLORS } from './constants';
import type { PeriodRange, TrendBucket } from './period';
import type { TxType } from './types';

export interface TxLike {
  type: TxType;
  amountIdr: number;
  deletedAt: string | null;
  occurredAt: string;
  categoryId: string;
}

export interface CategoryLike {
  id: string;
  name: string;
  icon: string;
}

export interface PeriodSummary {
  income: number;
  expense: number;
  net: number;
  count: number;
}

/**
 * Saldo Utama = opening balance + seluruh transaksi aktif (termasuk yang masih di outbox).
 * Transaksi bertanggal masa depan tetap dihitung ke saldo; periode laporan mengikuti tanggalnya.
 */
export function computeBalance(openingBalanceIdr: number, transactions: readonly TxLike[]): number {
  let balance = openingBalanceIdr;
  for (const tx of transactions) {
    if (tx.deletedAt) continue;
    balance += tx.type === 'income' ? tx.amountIdr : -tx.amountIdr;
  }
  return balance;
}

export function isWithinPeriod(iso: string, startMs: number, endMs: number): boolean {
  const millis = Date.parse(iso);
  return !Number.isNaN(millis) && millis >= startMs && millis < endMs;
}

export function summarizePeriod(
  transactions: readonly TxLike[],
  startMs: number,
  endMs: number,
): PeriodSummary {
  let income = 0;
  let expense = 0;
  let count = 0;
  for (const tx of transactions) {
    if (tx.deletedAt) continue;
    if (!isWithinPeriod(tx.occurredAt, startMs, endMs)) continue;
    count += 1;
    if (tx.type === 'income') income += tx.amountIdr;
    else expense += tx.amountIdr;
  }
  return { income, expense, net: income - expense, count };
}

export function summarizeRange(
  transactions: readonly TxLike[],
  range: Pick<PeriodRange, 'startMs' | 'endMs'>,
): PeriodSummary {
  return summarizePeriod(transactions, range.startMs, range.endMs);
}

export function summarizeBuckets(
  transactions: readonly TxLike[],
  buckets: readonly Pick<TrendBucket, 'startMs' | 'endMs'>[],
): PeriodSummary[] {
  return buckets.map((bucket) => summarizePeriod(transactions, bucket.startMs, bucket.endMs));
}

export interface CategorySlice {
  categoryId: string;
  name: string;
  icon: string;
  total: number;
  share: number;
  color: string;
  deleted: boolean;
}

/**
 * Distribution of income or expenses per category within a period, sorted largest first.
 * Transactions whose category was soft-deleted still count (looked up in `categories`).
 */
export function distributionByCategory(
  transactions: readonly TxLike[],
  categories: readonly (CategoryLike & { deletedAt?: string | null })[],
  type: TxType,
  startMs: number,
  endMs: number,
): CategorySlice[] {
  const totals = new Map<string, number>();
  let grandTotal = 0;

  for (const tx of transactions) {
    if (tx.deletedAt) continue;
    if (tx.type !== type) continue;
    if (!isWithinPeriod(tx.occurredAt, startMs, endMs)) continue;
    totals.set(tx.categoryId, (totals.get(tx.categoryId) ?? 0) + tx.amountIdr);
    grandTotal += tx.amountIdr;
  }

  if (grandTotal <= 0) return [];

  const categoryById = new Map(categories.map((category) => [category.id, category]));
  return [...totals.entries()]
    .map(([categoryId, total]) => {
      const category = categoryById.get(categoryId);
      return {
        categoryId,
        name: category?.name ?? 'Kategori dihapus',
        icon: category?.icon ?? 'tag',
        total,
        share: total / grandTotal,
        color: '',
        deleted: !category || Boolean(category.deletedAt),
      };
    })
    .sort((a, b) => b.total - a.total || a.name.localeCompare(b.name, 'id-ID'))
    .map((slice, index) => ({
      ...slice,
      color: CHART_COLORS[index % CHART_COLORS.length] ?? '#7D4E78',
    }));
}

export interface TxFilter {
  search: string;
  type: 'all' | TxType;
  categoryId: 'all' | string;
  fromMs: number | null;
  toMs: number | null;
}

export const EMPTY_TX_FILTER: TxFilter = {
  search: '',
  type: 'all',
  categoryId: 'all',
  fromMs: null,
  toMs: null,
};

export function hasActiveFilter(filter: TxFilter): boolean {
  return (
    filter.search.trim().length > 0 ||
    filter.type !== 'all' ||
    filter.categoryId !== 'all' ||
    filter.fromMs !== null ||
    filter.toMs !== null
  );
}

/** Filters active (non-deleted) transactions, newest `occurredAt` first. */
export function filterTransactions<T extends TxLike>(
  transactions: readonly T[],
  filter: TxFilter,
): T[] {
  const needle = filter.search.trim().toLocaleLowerCase('id-ID');
  const fromMs = filter.fromMs;
  // A date-only end filter must include the whole selected day.
  const toMs = filter.toMs;

  return transactions
    .filter((tx) => {
      if (tx.deletedAt) return false;
      if (filter.type !== 'all' && tx.type !== filter.type) return false;
      if (filter.categoryId !== 'all' && tx.categoryId !== filter.categoryId) return false;
      if (needle) {
        const note = (tx as T & { note?: string }).note ?? '';
        if (!note.toLocaleLowerCase('id-ID').includes(needle)) return false;
      }
      const millis = Date.parse(tx.occurredAt);
      if (Number.isNaN(millis)) return false;
      if (fromMs !== null && millis < fromMs) return false;
      if (toMs !== null && millis > toMs) return false;
      return true;
    })
    .sort((a, b) => {
      const diff = Date.parse(b.occurredAt) - Date.parse(a.occurredAt);
      if (diff !== 0) return diff;
      return (b as T & { createdAt?: string }).createdAt?.localeCompare(
        (a as T & { createdAt?: string }).createdAt ?? '',
      ) ?? 0;
    });
}
