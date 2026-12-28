import { describe, expect, it } from 'vitest';
import type { Cell, CellObject, Row } from 'write-excel-file/browser';
import type { CategoryRow, ProfileRow, TransactionRow, WalletRow } from '@poketto/db';
import { createExcelBlob, buildExcelSheets, type ExcelSheet } from './exportExcel';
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
  openingBalanceIdr: 100_000,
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

const transactions: TransactionRow[] = [
  {
    id: 'tx-1',
    walletId: 'w-1',
    categoryId: 'cat-makan',
    type: 'expense',
    amountIdr: 25_000,
    note: 'Kopi; "enak"\nbaris 2',
    occurredAt: '2026-12-28T07:30:00.000Z',
    createdAt: '2026-12-28T07:30:00.000Z',
    updatedAt: '2026-12-28T07:30:00.000Z',
    deletedAt: null,
    serverUpdatedAt: null,
  },
  {
    id: 'tx-2',
    walletId: 'w-1',
    categoryId: 'cat-gaji',
    type: 'income',
    amountIdr: 500_000,
    note: '=Gaji bulanan',
    occurredAt: '2026-12-27T01:00:00.000Z',
    createdAt: '2026-12-27T01:00:00.000Z',
    updatedAt: '2026-12-27T01:00:00.000Z',
    deletedAt: null,
    serverUpdatedAt: null,
  },
  {
    id: 'tx-3',
    walletId: 'w-1',
    categoryId: 'cat-makan',
    type: 'expense',
    amountIdr: 99_000,
    note: 'Terhapus',
    occurredAt: '2026-12-26T01:00:00.000Z',
    createdAt: '2026-12-26T01:00:00.000Z',
    updatedAt: '2026-12-26T01:00:00.000Z',
    deletedAt: '2026-12-29T00:00:00.000Z',
    serverUpdatedAt: null,
  },
];

function readCell(cell: Cell): unknown {
  if (cell && typeof cell === 'object' && !(cell instanceof Date)) {
    return (cell as CellObject).value ?? null;
  }
  return cell;
}

function sheetRows(sheet: ExcelSheet): unknown[][] {
  const data = (sheet as { data: Row[] }).data;
  return data.map((row) => row.map(readCell));
}

function findRow(rows: unknown[][], firstCell: unknown): unknown[] | undefined {
  return rows.find((row) => row[0] === firstCell);
}

const report = buildReportData(
  { profile, wallet, categories, transactions },
  'Asia/Jakarta',
  Date.parse('2026-12-28T05:35:00.000Z'),
);

describe('Excel report', () => {
  it('creates a summary sheet with meta, totals and category breakdowns', () => {
    const sheets = buildExcelSheets(report);
    expect(sheets.map((sheet) => sheet.sheet)).toEqual(['Ringkasan', 'Transaksi']);

    const rows = sheetRows(sheets[0]!);
    expect(rows[0]?.[0]).toBe('Laporan Keuangan Poketto');
    expect(findRow(rows, 'Profil')?.[1]).toBe('Gerry');
    expect(findRow(rows, 'Dompet')?.[1]).toBe('Saldo Utama');
    expect(findRow(rows, 'Cakupan Data')?.[1]).toBe('27 Des 2026 – 28 Des 2026');
    expect(findRow(rows, 'Dibuat')?.[1]).toBe('28 Des 2026 · 12.35 · Asia/Jakarta');

    expect(findRow(rows, 'Saldo Awal')?.[1]).toBe(100_000);
    expect(findRow(rows, 'Total Pemasukan')?.[1]).toBe(500_000);
    expect(findRow(rows, 'Total Pengeluaran')?.[1]).toBe(25_000);
    expect(findRow(rows, 'Arus Kas Bersih')?.[1]).toBe(475_000);
    expect(findRow(rows, 'Saldo Utama Saat Ini')?.[1]).toBe(575_000);
    expect(findRow(rows, 'Jumlah Transaksi')?.[1]).toBe('2 transaksi');

    const expenseRow = findRow(rows, 'Makan & Minum');
    expect(expenseRow?.slice(1, 4)).toEqual([25_000, 1, 1]);
    expect(findRow(rows, 'Total Pengeluaran')?.[1]).toBe(25_000);

    const incomeRow = findRow(rows, 'Gaji');
    expect(incomeRow?.slice(1, 4)).toEqual([500_000, 1, 1]);
    expect(findRow(rows, 'Total Pemasukan')?.[1]).toBe(500_000);

    // Section headers and table headers exist.
    expect(rows.flat()).toContain('Ringkasan');
    expect(rows.flat()).toContain('Pengeluaran per Kategori');
    expect(rows.flat()).toContain('Pemasukan per Kategori');
  });

  it('creates a transaction sheet with headers, active rows and totals', () => {
    const sheets = buildExcelSheets(report);
    const second = sheets[1] as {
      data: Row[];
      stickyRowsCount?: number;
      autoFilter?: unknown;
      columns?: Array<{ width?: number }>;
    };
    const rows = sheetRows(sheets[1]!);

    expect(rows[0]).toEqual([
      'Tanggal',
      'Waktu',
      'Tipe',
      'Kategori',
      'Catatan',
      'Pemasukan (IDR)',
      'Pengeluaran (IDR)',
    ]);
    // header + 2 active rows + total row
    expect(rows).toHaveLength(4);

    const income = rows[1]!;
    expect(income.slice(0, 7)).toEqual([
      '27 Des 2026',
      '08.00',
      'Pemasukan',
      'Gaji',
      '=Gaji bulanan',
      500_000,
      null,
    ]);
    const expense = rows[2]!;
    expect(expense.slice(0, 7)).toEqual([
      '28 Des 2026',
      '14.30',
      'Pengeluaran',
      'Makan & Minum',
      'Kopi; "enak"\nbaris 2',
      null,
      25_000,
    ]);
    expect(rows.flat()).not.toContain('Terhapus');

    // "=Gaji bulanan" is stored as a plain string value, never as a formula.
    const incomeSheet = (sheets[1] as { data: Row[] }).data;
    const noteCell = incomeSheet[1]![4] as CellObject;
    expect(noteCell.value).toBe('=Gaji bulanan');
    expect('formula' in noteCell).toBe(false);

    const total = rows[3]!;
    expect(total[0]).toBe('Total');
    expect(total[5]).toBe(500_000);
    expect(total[6]).toBe(25_000);

    expect(second.stickyRowsCount).toBe(1);
    expect(second.autoFilter).toEqual({
      from: { row: 1, column: 1 },
      to: { row: 3, column: 7 },
    });
    expect(second.columns?.map((column) => column.width)).toEqual([14, 9, 14, 26, 50, 17, 17]);
  });

  it('handles an empty ledger without auto-filter and with empty-state rows', () => {
    const empty = buildReportData(
      { profile: undefined, wallet: undefined, categories: [], transactions: [] },
      'Asia/Jakarta',
    );
    const sheets = buildExcelSheets(empty);
    const summary = sheetRows(sheets[0]!);
    expect(summary.flat()).toContain('Belum ada pengeluaran pada data ini.');
    expect(summary.flat()).toContain('Belum ada pemasukan pada data ini.');
    expect(summary.flat()).toContain('0 transaksi');

    const txnSheet = sheets[1] as { data: Row[]; autoFilter?: unknown };
    const rows = sheetRows(sheets[1]!);
    expect(rows).toHaveLength(2);
    expect(rows[1]?.[0]).toBe('Belum ada transaksi aktif.');
    expect(txnSheet.autoFilter).toBeUndefined();
  });

  it('renders a valid .xlsx zip blob', async () => {
    const blob = await createExcelBlob(report);
    expect(blob.size).toBeGreaterThan(2000);
    const bytes = new Uint8Array(await blob.arrayBuffer());
    expect(String.fromCharCode(bytes[0]!, bytes[1]!)).toBe('PK');
  });
});
