import { useEffect, useMemo, useState } from 'react';
import { Search, X } from 'lucide-react';
import {
  dateInputToMs,
  distributionByCategory,
  filterTransactions,
  formatIDR,
  getPeriodRange,
  getTrendBuckets,
  hasActiveFilter,
  PERIOD_LABELS,
  percentLabel,
  summarizeBuckets,
  summarizePeriod,
  type PeriodKey,
  type TransactionRow,
  type TxFilter,
  type TxType,
} from '@poketto/db';
import { DonutChart } from '../components/charts/DonutChart';
import { GaugeDial } from '../components/charts/GaugeDial';
import { TrendChart } from '../components/charts/TrendChart';
import { PageHeader } from '../components/PageHeader';
import { TransactionList } from '../components/TransactionList';
import { Button } from '../components/ui/Button';
import { SegmentedControl, inputClass } from '../components/ui/Field';
import { useLedger } from '../hooks/useLedger';

interface ReportScreenProps {
  onEdit: (transaction: TransactionRow) => void;
  onAdd: () => void;
}

type GaugeMode = 'cashflow' | 'expense';
type TypeFilter = 'all' | TxType;

const PERIOD_OPTIONS = (Object.keys(PERIOD_LABELS) as PeriodKey[]).map((key) => ({
  value: key,
  label: PERIOD_LABELS[key],
}));

const GAUGE_OPTIONS: ReadonlyArray<{ value: GaugeMode; label: string }> = [
  { value: 'cashflow', label: 'Arus Kas' },
  { value: 'expense', label: 'Pengeluaran' },
];

const TYPE_OPTIONS: ReadonlyArray<{ value: TypeFilter; label: string }> = [
  { value: 'all', label: 'Semua' },
  { value: 'income', label: 'Pemasukan' },
  { value: 'expense', label: 'Pengeluaran' },
];

const PAGE_STEP = 30;

function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(1, value));
}

export function ReportScreen({ onEdit, onAdd }: ReportScreenProps) {
  const { categories, transactions, activeTransactions, timezone } = useLedger();

  const [period, setPeriod] = useState<PeriodKey>('month');
  const [gaugeMode, setGaugeMode] = useState<GaugeMode>('cashflow');

  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<TypeFilter>('all');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [visibleCount, setVisibleCount] = useState(PAGE_STEP);

  const range = useMemo(() => getPeriodRange(period, timezone), [period, timezone]);
  const summary = useMemo(
    () => summarizePeriod(transactions, range.startMs, range.endMs),
    [transactions, range],
  );
  const buckets = useMemo(() => getTrendBuckets(period, timezone), [period, timezone]);
  const trend = useMemo(() => summarizeBuckets(transactions, buckets), [transactions, buckets]);
  const slices = useMemo(
    () =>
      distributionByCategory(transactions, categories, 'expense', range.startMs, range.endMs),
    [transactions, categories, range],
  );

  // ----- Gauge values (ratio compared to income in the selected period) -----
  let ratio: number;
  if (gaugeMode === 'cashflow') {
    ratio =
      summary.income > 0
        ? clamp01(summary.net / summary.income)
        : summary.net > 0
          ? 1
          : 0;
  } else {
    ratio =
      summary.income > 0
        ? clamp01(summary.expense / summary.income)
        : summary.expense > 0
          ? 1
          : 0;
  }
  const gaugeAmount = gaugeMode === 'cashflow' ? summary.net : summary.expense;
  const gaugeDisplay =
    Math.abs(gaugeAmount) >= 10_000_000 ? formatIDR(gaugeAmount, { compact: true }) : formatIDR(gaugeAmount);
  const incomeCompact = formatIDR(summary.income, { compact: true });
  const gaugeCaption =
    gaugeMode === 'cashflow'
      ? summary.income > 0
        ? `Sisa ${percentLabel(ratio)} dari pemasukan ${incomeCompact}`
        : summary.count === 0
          ? 'Belum ada transaksi pada periode ini'
          : 'Belum ada pemasukan pada periode ini'
      : summary.income > 0
        ? `${percentLabel(ratio)} dari pemasukan ${incomeCompact}`
        : summary.expense > 0
          ? 'Pengeluaran tanpa pemasukan pada periode ini'
          : 'Belum ada pengeluaran pada periode ini';
  const gaugeBadge =
    gaugeMode === 'cashflow'
      ? summary.income > 0
        ? `${percentLabel(ratio)} sisa`
        : undefined
      : summary.income > 0
        ? percentLabel(ratio)
        : undefined;
  const gaugeTone =
    gaugeMode === 'cashflow'
      ? summary.net < 0
        ? 'rose'
        : 'plum'
      : ratio > 0.75 || (summary.income === 0 && summary.expense > 0)
        ? 'rose'
        : 'plum';

  // ----- History filters -----
  const filter = useMemo<TxFilter>(
    () => ({
      search,
      type: typeFilter,
      categoryId: categoryFilter,
      fromMs: fromDate ? dateInputToMs(fromDate, timezone, 'start') : null,
      toMs: toDate ? dateInputToMs(toDate, timezone, 'end') : null,
    }),
    [search, typeFilter, categoryFilter, fromDate, toDate, timezone],
  );
  const filtered = useMemo(() => filterTransactions(transactions, filter), [transactions, filter]);
  const filterActive = hasActiveFilter(filter);
  const invalidDateRange = Boolean(fromDate && toDate && fromDate > toDate);

  useEffect(() => {
    setVisibleCount(PAGE_STEP);
  }, [filter]);

  const resetFilters = () => {
    setSearch('');
    setTypeFilter('all');
    setCategoryFilter('all');
    setFromDate('');
    setToDate('');
  };

  const expenseCategories = useMemo(
    () => categories.filter((category) => category.type === 'expense'),
    [categories],
  );
  const incomeCategories = useMemo(
    () => categories.filter((category) => category.type === 'income'),
    [categories],
  );

  const visible = filtered.slice(0, visibleCount);
  const donutCenter =
    summary.expense >= 10_000_000 ? formatIDR(summary.expense, { compact: true }) : formatIDR(summary.expense);
  const trendTitle = period === 'week' || period === 'month' ? 'Tren Harian' : 'Tren Bulanan';

  return (
    <div>
      <PageHeader title="Laporan" subtitle="Pantau arus kas, tren, dan riwayat transaksi." />

      <SegmentedControl
        options={PERIOD_OPTIONS}
        value={period}
        onChange={setPeriod}
        ariaLabel="Periode laporan"
        className="mb-4"
      />

      <div className="space-y-4 lg:grid lg:grid-cols-[0.95fr_1.05fr] lg:items-start lg:gap-6 lg:space-y-0">
        <div className="space-y-4">
          {/* Gauge */}
          <section className="rounded-card bg-card p-5 shadow-card">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
              <div>
                <h2 className="text-base font-semibold text-ink">Laporan Keuangan</h2>
                <p className="mt-0.5 text-xs text-ink-3">{range.label}</p>
              </div>
              <SegmentedControl
                size="sm"
                options={GAUGE_OPTIONS}
                value={gaugeMode}
                onChange={setGaugeMode}
                ariaLabel="Jenis laporan"
                className="sm:w-[216px]"
              />
            </div>

            <div className="mt-5">
              <GaugeDial
                value={ratio}
                title={gaugeDisplay}
                caption={gaugeCaption}
                badge={gaugeBadge}
                tone={gaugeTone}
              />
            </div>

            <div className="mt-5 grid grid-cols-3 gap-2 rounded-2xl bg-card-soft/70 p-3 text-center">
              <div className="min-w-0">
                <p className="text-[11px] font-medium text-ink-3">Pemasukan</p>
                <p className="mt-1 break-words text-[12px] font-semibold leading-tight tabular-nums text-mint-text">
                  {formatIDR(summary.income)}
                </p>
              </div>
              <div className="min-w-0">
                <p className="text-[11px] font-medium text-ink-3">Pengeluaran</p>
                <p className="mt-1 break-words text-[12px] font-semibold leading-tight tabular-nums text-rose">
                  {formatIDR(summary.expense)}
                </p>
              </div>
              <div className="min-w-0">
                <p className="text-[11px] font-medium text-ink-3">Arus Kas</p>
                <p
                  className={`mt-1 break-words text-[12px] font-semibold leading-tight tabular-nums ${
                    summary.net < 0 ? 'text-rose' : 'text-ink'
                  }`}
                >
                  {formatIDR(summary.net, { sign: summary.net > 0 })}
                </p>
              </div>
            </div>
          </section>

          {/* Trend */}
          <section className="rounded-card bg-card p-5 shadow-card">
            <div className="flex items-baseline justify-between gap-2">
              <h2 className="text-base font-semibold text-ink">{trendTitle}</h2>
              <span className="text-xs text-ink-3">{range.label}</span>
            </div>
            <div className="mt-4">
              <TrendChart labels={buckets.map((bucket) => bucket.label)} summaries={trend} />
            </div>
          </section>

          {/* Expense distribution */}
          <section className="rounded-card bg-card p-5 shadow-card">
            <div className="flex items-baseline justify-between gap-2">
              <h2 className="text-base font-semibold text-ink">Distribusi Pengeluaran</h2>
              <span className="text-xs text-ink-3">{range.label}</span>
            </div>

            {slices.length === 0 ? (
              <div className="mt-4 flex flex-col items-center gap-3 rounded-2xl bg-card-soft/60 px-4 py-6 text-center">
                <DonutChart
                  slices={[]}
                  centerTitle="Rp0"
                  centerCaption="Belum ada data"
                  size={148}
                  thickness={20}
                />
                <p className="text-[13px] leading-relaxed text-ink-2">
                  Belum ada pengeluaran pada periode ini.
                </p>
              </div>
            ) : (
              <div className="mt-4 flex flex-col items-center gap-5 sm:flex-row sm:items-start">
                <DonutChart
                  slices={slices.map((slice) => ({ label: slice.name, value: slice.total, color: slice.color }))}
                  centerTitle={donutCenter}
                  centerCaption="Total pengeluaran"
                  size={160}
                  thickness={21}
                />
                <ul className="w-full flex-1 space-y-3">
                  {slices.map((slice) => (
                    <li key={slice.categoryId} className="flex items-start gap-2.5">
                      <span
                        className="mt-1 size-2.5 shrink-0 rounded-full"
                        style={{ backgroundColor: slice.color }}
                        aria-hidden
                      />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[13px] font-medium text-ink">{slice.name}</p>
                        <p className="text-[11px] text-ink-3">
                          {percentLabel(slice.share)} dari pengeluaran
                        </p>
                      </div>
                      <span className="shrink-0 text-right tabular-nums text-[13px] font-semibold text-ink">
                        {formatIDR(slice.total)}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </section>
        </div>

        {/* History */}
        <section className="rounded-card bg-card p-5 shadow-card">
          <div className="flex items-baseline justify-between gap-2">
            <h2 className="text-base font-semibold text-ink">Riwayat Transaksi</h2>
            <span className="text-xs tabular-nums text-ink-3">
              {filterActive ? `${filtered.length} dari ${activeTransactions.length}` : `${activeTransactions.length} transaksi`}
            </span>
          </div>

          <div className="mt-4 space-y-3">
            <div className="relative">
              <Search
                className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-ink-3"
                aria-hidden
              />
              <input
                type="search"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Cari catatan transaksi…"
                aria-label="Cari catatan transaksi"
                className={`${inputClass} pl-10`}
              />
            </div>

            <SegmentedControl
              options={TYPE_OPTIONS}
              value={typeFilter}
              onChange={setTypeFilter}
              ariaLabel="Filter tipe transaksi"
            />

            <div>
              <label htmlFor="filter-category" className="sr-only">
                Filter kategori
              </label>
              <select
                id="filter-category"
                value={categoryFilter}
                onChange={(event) => setCategoryFilter(event.target.value)}
                className={inputClass}
              >
                <option value="all">Semua kategori</option>
                <optgroup label="Pengeluaran">
                  {expenseCategories.map((category) => (
                    <option key={category.id} value={category.id}>
                      {category.name}
                      {category.deletedAt ? ' (dihapus)' : ''}
                    </option>
                  ))}
                </optgroup>
                <optgroup label="Pemasukan">
                  {incomeCategories.map((category) => (
                    <option key={category.id} value={category.id}>
                      {category.name}
                      {category.deletedAt ? ' (dihapus)' : ''}
                    </option>
                  ))}
                </optgroup>
              </select>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label htmlFor="filter-from" className="mb-1 block text-[11px] font-medium text-ink-3">
                  Dari tanggal
                </label>
                <input
                  id="filter-from"
                  type="date"
                  value={fromDate}
                  onChange={(event) => setFromDate(event.target.value)}
                  className={`${inputClass} px-3 text-[13px]`}
                />
              </div>
              <div>
                <label htmlFor="filter-to" className="mb-1 block text-[11px] font-medium text-ink-3">
                  Sampai tanggal
                </label>
                <input
                  id="filter-to"
                  type="date"
                  value={toDate}
                  onChange={(event) => setToDate(event.target.value)}
                  className={`${inputClass} px-3 text-[13px]`}
                />
              </div>
            </div>

            {invalidDateRange ? (
              <p className="text-xs font-medium text-rose">
                Tanggal “Dari” tidak boleh melebihi tanggal “Sampai”.
              </p>
            ) : null}

            {filterActive ? (
              <button
                type="button"
                onClick={resetFilters}
                className="inline-flex min-h-11 items-center gap-1.5 rounded-full px-3 text-xs font-semibold text-accent transition hover:bg-accent-soft"
              >
                <X className="size-3.5" aria-hidden />
                Reset filter
              </button>
            ) : null}
          </div>

          <div className="mt-4">
            {activeTransactions.length === 0 ? (
              <div className="rounded-2xl bg-card-soft/60 px-4 py-8 text-center">
                <p className="text-[13px] leading-relaxed text-ink-2">
                  Belum ada transaksi. Mulai catat pemasukan atau pengeluaran pertamamu.
                </p>
                <Button size="sm" className="mt-3" onClick={onAdd}>
                  Catat transaksi pertama
                </Button>
              </div>
            ) : filtered.length === 0 ? (
              <div className="rounded-2xl bg-card-soft/60 px-4 py-8 text-center">
                <p className="text-[13px] leading-relaxed text-ink-2">
                  Tidak ada transaksi yang cocok dengan filter.
                </p>
                <Button size="sm" variant="secondary" className="mt-3" onClick={resetFilters}>
                  Reset filter
                </Button>
              </div>
            ) : (
              <>
                <TransactionList
                  transactions={visible}
                  categories={categories}
                  timezone={timezone}
                  onSelect={onEdit}
                />
                {filtered.length > visibleCount ? (
                  <div className="mt-4 flex justify-center">
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => setVisibleCount((count) => count + PAGE_STEP)}
                    >
                      Tampilkan lebih banyak ({filtered.length - visibleCount} lagi)
                    </Button>
                  </div>
                ) : null}
              </>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
