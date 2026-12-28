import { describe, expect, it } from 'vitest';
import type { CategoryRow, ProfileRow, TransactionRow, WalletRow } from '@poketto/db';
import { createPdfBlob, createPdfDocument, pdfSafeText } from './exportPdf';
import { buildReportData } from './report';

const base = '2026-12-01T00:00:00.000Z';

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
  {
    id: 'cat-makan',
    name: 'Makan & Minum',
    type: 'expense',
    icon: 'utensils',
    isSystem: false,
    createdAt: base,
    updatedAt: base,
    deletedAt: null,
    serverUpdatedAt: base,
  },
  {
    id: 'cat-gaji',
    name: 'Gaji',
    type: 'income',
    icon: 'banknote',
    isSystem: false,
    createdAt: base,
    updatedAt: base,
    deletedAt: null,
    serverUpdatedAt: base,
  },
];

function makeTx(index: number): TransactionRow {
  const isIncome = index % 5 === 0;
  const occurredAt = new Date(Date.UTC(2026, 11, 1 + (index % 27), 3 + (index % 10), 15)).toISOString();
  return {
    id: `tx-${index}`,
    walletId: 'w-1',
    categoryId: isIncome ? 'cat-gaji' : 'cat-makan',
    type: isIncome ? 'income' : 'expense',
    amountIdr: isIncome ? 750_000 + index * 1_000 : 12_500 + index * 500,
    note:
      index % 7 === 0
        ? `Catatan panjang untuk menguji pembungkusan baris — dengan tanda “kutip” dan emoji 🚀 nomor ${index}`
        : `Transaksi contoh nomor ${index}`,
    occurredAt,
    createdAt: occurredAt,
    updatedAt: occurredAt,
    deletedAt: null,
    serverUpdatedAt: null,
  };
}

describe('PDF report', () => {
  it('normalises text for the built-in WinAnsi fonts', () => {
    expect(pdfSafeText('Kopi — “enak” 😀\r\nbaris\u00A02')).toBe('Kopi - "enak"\nbaris 2');
    expect(pdfSafeText('Rp1.000 – Rp2.000…')).toBe('Rp1.000 - Rp2.000...');
    expect(pdfSafeText('=SUM(A1:A2)')).toBe('=SUM(A1:A2)');
  });

  it('produces a valid single-page PDF for a small report', () => {
    const report = buildReportData(
      { profile, wallet, categories, transactions: [makeTx(1), makeTx(2), makeTx(5)] },
      'Asia/Jakarta',
      Date.parse('2026-12-28T05:35:00.000Z'),
    );
    const doc = createPdfDocument(report);
    expect(doc.getNumberOfPages()).toBe(1);

    const bytes = new Uint8Array(doc.output('arraybuffer'));
    expect(String.fromCharCode(...bytes.slice(0, 5))).toBe('%PDF-');
    expect(bytes.length).toBeGreaterThan(3000);
  });

  it('paginates long transaction lists and repeats page chrome', () => {
    const transactions = Array.from({ length: 140 }, (_, index) => makeTx(index + 1));
    const report = buildReportData(
      { profile, wallet, categories, transactions },
      'Asia/Jakarta',
      Date.parse('2026-12-28T05:35:00.000Z'),
    );
    const doc = createPdfDocument(report);
    expect(doc.getNumberOfPages()).toBeGreaterThan(2);
    const blob = createPdfBlob(report);
    expect(blob.size).toBeGreaterThan(5000);
  });

  it('handles an empty ledger gracefully', () => {
    const empty = buildReportData(
      { profile: undefined, wallet: undefined, categories: [], transactions: [] },
      'Asia/Jakarta',
      Date.parse('2026-12-28T05:35:00.000Z'),
    );
    const doc = createPdfDocument(empty);
    expect(doc.getNumberOfPages()).toBe(1);
    const bytes = new Uint8Array(doc.output('arraybuffer'));
    expect(String.fromCharCode(...bytes.slice(0, 5))).toBe('%PDF-');
  });
});
