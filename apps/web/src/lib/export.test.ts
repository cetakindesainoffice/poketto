import { describe, expect, it } from 'vitest';
import type { CategoryRow, TransactionRow } from '@poketto/db';
import { buildTransactionsCSV, csvSafeText } from './export';

const category: CategoryRow = {
  id: 'cat-1',
  name: 'Makan & Minum',
  type: 'expense',
  icon: 'utensils',
  isSystem: false,
  createdAt: '2026-12-01T00:00:00.000Z',
  updatedAt: '2026-12-01T00:00:00.000Z',
  deletedAt: null,
  serverUpdatedAt: '2026-12-01T00:00:00.000Z',
};

function tx(partial: Partial<TransactionRow>): TransactionRow {
  return {
    id: 'tx-1',
    walletId: 'w-1',
    categoryId: 'cat-1',
    type: 'expense',
    amountIdr: 25_000,
    note: '',
    occurredAt: '2026-12-28T07:30:00.000Z',
    createdAt: '2026-12-28T07:30:00.000Z',
    updatedAt: '2026-12-28T07:30:00.000Z',
    deletedAt: null,
    serverUpdatedAt: null,
    ...partial,
  };
}

describe('CSV export', () => {
  it('neutralises formula injection in free-text cells', () => {
    expect(csvSafeText('=SUM(A1:A2)')).toBe("'=SUM(A1:A2)");
    expect(csvSafeText('+62812')).toBe("'+62812");
    expect(csvSafeText('-hadiah')).toBe("'-hadiah");
    expect(csvSafeText('@user')).toBe("'@user");
    expect(csvSafeText('Kopi; "enak"')).toBe('Kopi; "enak"');
  });

  it('exports active rows with BOM, semicolon separator and escaped notes', () => {
    const csv = buildTransactionsCSV(
      [
        tx({ note: 'Kopi; "enak"\nbaris 2' }),
        tx({ id: 'tx-2', type: 'income', amountIdr: 5_000_000, note: '=Gaji', occurredAt: '2026-12-27T01:00:00.000Z' }),
        tx({ id: 'tx-3', deletedAt: '2026-12-29T00:00:00.000Z', note: 'Terhapus' }),
      ],
      [category],
      'Asia/Jakarta',
    );

    expect(csv.startsWith('\uFEFF')).toBe(true);
    const lines = csv.replace('\uFEFF', '').trimEnd().split('\r\n');
    expect(lines[0]).toBe('Tanggal;Waktu;Tipe;Kategori;Catatan;Nominal (IDR)');
    expect(lines).toHaveLength(3); // header + 2 active rows, sorted chronologically
    expect(lines[1]).toBe('27 Des 2026;08.00;Pemasukan;Makan & Minum;\'=Gaji;5000000');
    expect(lines[2]).toContain('Pengeluaran');
    expect(lines[2]).toContain('"Kopi; ""enak""\nbaris 2"');
    expect(csv).not.toContain('Terhapus');
  });

  it('orders rows with the same occurred time deterministically by creation time', () => {
    const sameTime = '2026-12-28T07:30:00.000Z';
    const rows = [
      tx({ id: 'tx-b', note: 'Kedua', createdAt: '2026-12-28T07:30:00.500Z', occurredAt: sameTime }),
      tx({ id: 'tx-a', note: 'Pertama', createdAt: '2026-12-28T07:30:00.100Z', occurredAt: sameTime }),
    ];
    const csv = buildTransactionsCSV(rows, [category], 'Asia/Jakarta');
    const lines = csv.replace('\uFEFF', '').trimEnd().split('\r\n');
    expect(lines[1]).toContain(';Pertama;');
    expect(lines[2]).toContain(';Kedua;');
  });
});
