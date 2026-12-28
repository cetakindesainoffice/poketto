import { describe, expect, it } from 'vitest';
import type { CategoryRow, ProfileRow, TransactionRow, WalletRow } from '@poketto/db';
import {
  buildReportData,
  formatPercentID,
  sortTransactionsForReport,
} from './report';

const base = '2026-12-01T00:00:00.000Z';

function category(partial: Partial<CategoryRow> & Pick<CategoryRow, 'id' | 'name' | 'type'>): CategoryRow {
  return {
    icon: 'tag',
    isSystem: false,
    createdAt: base,
    updatedAt: base,
    deletedAt: null,
    serverUpdatedAt: base,
    ...partial,
  };
}

function tx(partial: Partial<TransactionRow> & Pick<TransactionRow, 'id'>): TransactionRow {
  return {
    walletId: 'w-1',
    categoryId: 'cat-makan',
    type: 'expense',
    amountIdr: 10_000,
    note: '',
    occurredAt: '2026-12-28T07:30:00.000Z',
    createdAt: '2026-12-28T07:30:00.000Z',
    updatedAt: '2026-12-28T07:30:00.000Z',
    deletedAt: null,
    serverUpdatedAt: null,
    ...partial,
  };
}

const profile: ProfileRow = {
  id: 'p-1',
  displayName: 'Gerry',
  currency: 'IDR',
  timezone: 'Asia/Jakarta',
  createdAt: base,
  updatedAt: base,
  serverUpdatedAt: base,
};

const wallet: WalletRow = {
  id: 'w-1',
  name: 'Saldo Utama',
  openingBalanceIdr: 1_000_000,
  createdAt: base,
  updatedAt: base,
  deletedAt: null,
  serverUpdatedAt: base,
};

const categories: CategoryRow[] = [
  category({ id: 'cat-makan', name: 'Makan & Minum', type: 'expense' }),
  category({ id: 'cat-gaji', name: 'Gaji', type: 'income' }),
  category({ id: 'cat-bonus', name: 'Bonus', type: 'income' }),
];

const transactions: TransactionRow[] = [
  tx({
    id: 'tx-bonus',
    type: 'income',
    amountIdr: 100_000,
    categoryId: 'cat-bonus',
    note: 'Bonus proyek',
    occurredAt: '2027-01-02T02:00:00.000Z',
    createdAt: '2027-01-02T02:00:00.000Z',
  }),
  tx({
    id: 'tx-makan-siang',
    amountIdr: 10_000,
    categoryId: 'cat-makan',
    note: 'Makan siang',
    occurredAt: '2026-12-28T07:30:00.000Z',
    createdAt: '2026-12-28T07:30:00.200Z',
  }),
  tx({
    id: 'tx-gaji',
    type: 'income',
    amountIdr: 5_000_000,
    categoryId: 'cat-gaji',
    note: 'Gaji Desember',
    occurredAt: '2026-12-27T01:00:00.000Z',
    createdAt: '2026-12-27T01:00:00.000Z',
  }),
  tx({
    id: 'tx-terhapus',
    amountIdr: 99_000,
    note: 'Terhapus',
    occurredAt: '2026-12-15T03:00:00.000Z',
    createdAt: '2026-12-15T03:00:00.000Z',
    deletedAt: '2026-12-16T00:00:00.000Z',
  }),
  tx({
    id: 'tx-kopi',
    amountIdr: 25_000,
    categoryId: 'cat-makan',
    note: 'Kopi & roti',
    occurredAt: '2026-12-28T07:30:00.000Z',
    createdAt: '2026-12-28T07:30:00.100Z',
  }),
  tx({
    id: 'tx-lain',
    amountIdr: 5_000,
    categoryId: 'cat-hilang',
    note: 'Parkir',
    occurredAt: '2026-12-20T03:00:00.000Z',
    createdAt: '2026-12-20T03:00:00.000Z',
  }),
];

const generatedAt = Date.parse('2026-12-28T05:35:00.000Z');

describe('report model', () => {
  it('summarises active transactions, categories and balance in the profile timezone', () => {
    const report = buildReportData(
      { profile, wallet, categories, transactions },
      'Asia/Jakarta',
      generatedAt,
    );

    expect(report.profileName).toBe('Gerry');
    expect(report.walletName).toBe('Saldo Utama');
    expect(report.generatedAtLabel).toBe('28 Des 2026 · 12.35');
    expect(report.coverageLabel).toBe('20 Des 2026 – 2 Jan 2027');
    expect(report.transactionCount).toBe(5);
    expect(report.incomeTotalIdr).toBe(5_100_000);
    expect(report.expenseTotalIdr).toBe(40_000);
    expect(report.netTotalIdr).toBe(5_060_000);
    expect(report.openingBalanceIdr).toBe(1_000_000);
    // Future-dated transactions still count toward the ledger balance.
    expect(report.currentBalanceIdr).toBe(6_060_000);

    // Chronological order, deterministic tie-breaks on the same occurredAt.
    expect(report.transactions.map((row) => row.id)).toEqual([
      'tx-lain',
      'tx-gaji',
      'tx-kopi',
      'tx-makan-siang',
      'tx-bonus',
    ]);
    expect(report.transactions.map((row) => row.note)).not.toContain('Terhapus');

    const kopi = report.transactions.find((row) => row.id === 'tx-kopi');
    expect(kopi).toMatchObject({
      dateLabel: '28 Des 2026',
      timeLabel: '14.30',
      typeLabel: 'Pengeluaran',
      categoryName: 'Makan & Minum',
      signedAmountLabel: '-Rp25.000',
    });

    const gaji = report.transactions.find((row) => row.id === 'tx-gaji');
    expect(gaji).toMatchObject({
      dateLabel: '27 Des 2026',
      timeLabel: '08.00',
      typeLabel: 'Pemasukan',
      signedAmountLabel: '+Rp5.000.000',
    });

    // Missing category falls back to a readable label.
    expect(report.transactions.find((row) => row.id === 'tx-lain')?.categoryName).toBe(
      'Kategori dihapus',
    );
  });

  it('builds category breakdowns sorted by total with shares', () => {
    const report = buildReportData(
      { profile, wallet, categories, transactions },
      'Asia/Jakarta',
      generatedAt,
    );

    expect(report.expenseByCategory).toHaveLength(2);
    expect(report.expenseByCategory[0]).toMatchObject({
      name: 'Makan & Minum',
      count: 2,
      total: 35_000,
    });
    expect(report.expenseByCategory[0]!.share).toBeCloseTo(0.875, 10);
    expect(report.expenseByCategory[1]).toMatchObject({
      name: 'Kategori dihapus',
      count: 1,
      total: 5_000,
    });
    expect(report.expenseByCategory[1]!.share).toBeCloseTo(0.125, 10);

    expect(report.incomeByCategory.map((row) => row.name)).toEqual(['Gaji', 'Bonus']);
    expect(report.incomeByCategory[0]!.total).toBe(5_000_000);
    expect(report.incomeByCategory[0]!.share).toBeCloseTo(5_000_000 / 5_100_000, 10);
    expect(report.incomeByCategory[1]!.share).toBeCloseTo(100_000 / 5_100_000, 10);
  });

  it('provides safe defaults for an empty ledger', () => {
    const report = buildReportData(
      { profile: undefined, wallet: undefined, categories: [], transactions: [] },
      'Asia/Jakarta',
      generatedAt,
    );

    expect(report.profileName).toBe('Pengguna Poketto');
    expect(report.walletName).toBe('Saldo Utama');
    expect(report.coverageLabel).toBe('Belum ada transaksi');
    expect(report.transactionCount).toBe(0);
    expect(report.incomeTotalIdr).toBe(0);
    expect(report.expenseTotalIdr).toBe(0);
    expect(report.netTotalIdr).toBe(0);
    expect(report.openingBalanceIdr).toBe(0);
    expect(report.currentBalanceIdr).toBe(0);
    expect(report.incomeByCategory).toEqual([]);
    expect(report.expenseByCategory).toEqual([]);
    expect(report.transactions).toEqual([]);
  });

  it('keeps soft-deleted rows out of the sorting helper', () => {
    const sorted = sortTransactionsForReport(transactions);
    expect(sorted.map((row) => row.id)).not.toContain('tx-terhapus');
    expect(sorted).toHaveLength(5);
  });

  it('formats percentages with Indonesian decimals', () => {
    expect(formatPercentID(0.875)).toBe('87,5%');
    expect(formatPercentID(0.980392)).toBe('98%');
    expect(formatPercentID(1)).toBe('100%');
    expect(formatPercentID(-0.5)).toBe('0%');
    expect(formatPercentID(2)).toBe('100%');
    expect(formatPercentID(Number.NaN)).toBe('0%');
  });
});
