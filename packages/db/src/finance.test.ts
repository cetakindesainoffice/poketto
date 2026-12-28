import { describe, expect, it } from 'vitest';
import {
  computeBalance,
  distributionByCategory,
  filterTransactions,
  summarizeBuckets,
  summarizePeriod,
} from './finance';
import {
  dateInputToMs,
  formatDateID,
  fromDateTimeLocalValue,
  getPeriodRange,
  getTrendBuckets,
  toDateTimeLocalValue,
} from './period';
import type { TxLike } from './finance';

type TestTx = TxLike & { id: string; note: string; createdAt: string };

function tx(partial: Partial<TestTx> & Pick<TxLike, 'type' | 'amountIdr' | 'occurredAt'>): TestTx {
  return {
    id: Math.random().toString(36).slice(2),
    categoryId: 'cat-1',
    deletedAt: null,
    note: '',
    createdAt: partial.occurredAt,
    ...partial,
  };
}

describe('computeBalance', () => {
  it('adds income, subtracts expense and ignores soft-deleted rows', () => {
    const balance = computeBalance(1_000_000, [
      tx({ type: 'income', amountIdr: 500_000, occurredAt: '2026-12-01T03:00:00.000Z' }),
      tx({ type: 'expense', amountIdr: 200_000, occurredAt: '2026-12-02T03:00:00.000Z' }),
      tx({
        type: 'expense',
        amountIdr: 999_000,
        occurredAt: '2026-12-03T03:00:00.000Z',
        deletedAt: '2026-12-04T03:00:00.000Z',
      }),
    ]);
    expect(balance).toBe(1_300_000);
  });

  it('can go negative', () => {
    expect(
      computeBalance(0, [tx({ type: 'expense', amountIdr: 50_000, occurredAt: '2026-12-01T03:00:00.000Z' })]),
    ).toBe(-50_000);
  });
});

describe('summarizePeriod', () => {
  const txs = [
    tx({ type: 'income', amountIdr: 10_000_000, occurredAt: '2026-12-01T03:00:00.000Z' }),
    tx({ type: 'expense', amountIdr: 150_000, occurredAt: '2026-12-15T05:00:00.000Z' }),
    // 2026-12-31T17:30Z is already 1 Jan 2027 00:30 WIB → outside December in Asia/Jakarta.
    tx({ type: 'expense', amountIdr: 75_000, occurredAt: '2026-12-31T17:30:00.000Z' }),
    // 2026-12-31T16:59Z is 31 Dec 2026 23:59 WIB → inside December.
    tx({ type: 'expense', amountIdr: 25_000, occurredAt: '2026-12-31T16:59:00.000Z' }),
  ];

  it('uses timezone-aware month boundaries', () => {
    const range = getPeriodRange('month', 'Asia/Jakarta', new Date('2026-12-28T00:00:00.000Z'));
    const summary = summarizePeriod(txs, range.startMs, range.endMs);
    expect(summary.income).toBe(10_000_000);
    expect(summary.expense).toBe(175_000);
    expect(summary.net).toBe(9_825_000);
    expect(summary.count).toBe(3);
  });
});

describe('distributionByCategory', () => {
  it('groups by category, keeps soft-deleted category names and shares sum to 1', () => {
    const categories = [
      { id: 'food', name: 'Makan & Minum', icon: 'utensils', deletedAt: null },
      { id: 'old', name: 'Kategori Lama', icon: 'tag', deletedAt: '2026-12-05T00:00:00.000Z' },
    ];
    const start = Date.parse('2026-12-01T00:00:00.000Z');
    const end = Date.parse('2027-01-01T00:00:00.000Z');
    const slices = distributionByCategory(
      [
        tx({ type: 'expense', amountIdr: 30_000, occurredAt: '2026-12-02T00:00:00.000Z', categoryId: 'food' }),
        tx({ type: 'expense', amountIdr: 10_000, occurredAt: '2026-12-03T00:00:00.000Z', categoryId: 'food' }),
        tx({ type: 'expense', amountIdr: 60_000, occurredAt: '2026-12-04T00:00:00.000Z', categoryId: 'old' }),
        tx({ type: 'expense', amountIdr: 500_000, occurredAt: '2026-12-04T00:00:00.000Z', categoryId: 'missing' }),
        tx({ type: 'income', amountIdr: 900_000, occurredAt: '2026-12-04T00:00:00.000Z', categoryId: 'food' }),
      ],
      categories,
      'expense',
      start,
      end,
    );
    expect(slices.map((s) => s.name)).toEqual(['Kategori dihapus', 'Kategori Lama', 'Makan & Minum']);
    expect(slices.reduce((sum, s) => sum + s.share, 0)).toBeCloseTo(1, 10);
    expect(slices.find((s) => s.categoryId === 'old')?.deleted).toBe(true);
  });

  it('returns empty array when there are no expenses', () => {
    expect(distributionByCategory([], [], 'expense', 0, Date.now())).toEqual([]);
  });
});

describe('filterTransactions', () => {
  const rows = [
    tx({ type: 'expense', amountIdr: 20_000, occurredAt: '2026-12-10T03:00:00.000Z', note: 'Kopi susu' }),
    tx({ type: 'income', amountIdr: 5_000_000, occurredAt: '2026-12-05T03:00:00.000Z', note: 'Gaji Desember' }),
    tx({
      type: 'expense',
      amountIdr: 40_000,
      occurredAt: '2026-12-12T03:00:00.000Z',
      note: 'Bensin',
      deletedAt: '2026-12-13T00:00:00.000Z',
    }),
  ];

  it('searches notes case-insensitively and hides tombstones', () => {
    const result = filterTransactions(rows, {
      search: 'KOPI',
      type: 'all',
      categoryId: 'all',
      fromMs: null,
      toMs: null,
    });
    expect(result).toHaveLength(1);
    expect(result[0]?.note).toBe('Kopi susu');
  });

  it('filters by type and date range', () => {
    const fromMs = dateInputToMs('2026-12-01', 'Asia/Jakarta', 'start');
    const toMs = dateInputToMs('2026-12-08', 'Asia/Jakarta', 'end');
    const result = filterTransactions(rows, {
      search: '',
      type: 'income',
      categoryId: 'all',
      fromMs,
      toMs,
    });
    expect(result.map((r) => r.note)).toEqual(['Gaji Desember']);
  });

  it('sorts newest first', () => {
    const result = filterTransactions(rows, {
      search: '',
      type: 'all',
      categoryId: 'all',
      fromMs: null,
      toMs: null,
    });
    expect(result.map((r) => r.note)).toEqual(['Kopi susu', 'Gaji Desember']);
  });
});

describe('timezone helpers', () => {
  it('converts datetime-local values in the user timezone', () => {
    const iso = fromDateTimeLocalValue('2026-12-28T14:30', 'Asia/Jakarta');
    expect(iso).toBe('2026-12-28T07:30:00.000Z');
    expect(toDateTimeLocalValue(iso!, 'Asia/Jakarta')).toBe('2026-12-28T14:30');
    expect(toDateTimeLocalValue(iso!, 'Asia/Makassar')).toBe('2026-12-28T15:30');
  });

  it('formats dates in Indonesian', () => {
    expect(formatDateID('2026-12-28T07:30:00.000Z', 'Asia/Jakarta')).toBe('28 Des 2026');
  });

  it('builds Monday-based weeks and trend buckets', () => {
    // 28 Dec 2026 is a Monday.
    const range = getPeriodRange('week', 'Asia/Jakarta', new Date('2026-12-31T10:00:00.000Z'));
    expect(formatDateID(range.startMs, 'Asia/Jakarta')).toBe('28 Des 2026');
    expect(formatDateID(range.endMs - 1, 'Asia/Jakarta')).toBe('3 Jan 2027');

    const monthRange = getPeriodRange('month', 'Asia/Jakarta', new Date('2026-12-15T00:00:00.000Z'));
    const buckets = getTrendBuckets('month', 'Asia/Jakarta', new Date('2026-12-15T00:00:00.000Z'));
    expect(buckets).toHaveLength(31);
    expect(buckets[0]?.startMs).toBe(monthRange.startMs);
    expect(buckets[30]?.endMs).toBe(monthRange.endMs);

    const summaries = summarizeBuckets(
      [tx({ type: 'expense', amountIdr: 10_000, occurredAt: '2026-12-01T05:00:00.000Z' })],
      buckets,
    );
    expect(summaries[0]?.expense).toBe(10_000);
    expect(summaries[1]?.expense).toBe(0);

    expect(getTrendBuckets('quarter', 'Asia/Jakarta', new Date('2026-11-15T00:00:00.000Z'))).toHaveLength(3);
    expect(getTrendBuckets('year', 'Asia/Jakarta', new Date('2026-11-15T00:00:00.000Z'))).toHaveLength(12);
    expect(getTrendBuckets('week', 'Asia/Jakarta', new Date('2026-12-31T00:00:00.000Z'))).toHaveLength(7);
  });
});
