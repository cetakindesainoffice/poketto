import { useMemo } from 'react';
import {
  ArrowDownLeft,
  ArrowUpRight,
  ChevronRight,
  Pencil,
  ReceiptText,
  Sparkles,
} from 'lucide-react';
import {
  distributionByCategory,
  formatIDR,
  getPeriodRange,
  percentLabel,
  summarizePeriod,
  type TransactionRow,
  type TxType,
} from '@poketto/db';
import { DonutChart } from '../components/charts/DonutChart';
import { PageHeader } from '../components/PageHeader';
import { SyncPill } from '../components/SyncPill';
import { TransactionList } from '../components/TransactionList';
import { Button } from '../components/ui/Button';
import { useLedger } from '../hooks/useLedger';
import type { BalanceMode } from '../components/BalanceSheet';
import type { TabKey } from '../components/BottomDock';

interface HomeScreenProps {
  onNavigate: (tab: TabKey) => void;
  onAdd: (type: TxType) => void;
  onEdit: (transaction: TransactionRow) => void;
  onAdjust: (mode: BalanceMode) => void;
}

function greetingFor(timezone: string, now: Date): string {
  try {
    const hour = Number(
      new Intl.DateTimeFormat('en-US', { hour: 'numeric', hourCycle: 'h23', timeZone: timezone }).format(now),
    );
    if (hour < 11) return 'Selamat pagi';
    if (hour < 15) return 'Selamat siang';
    if (hour < 19) return 'Selamat sore';
    return 'Selamat malam';
  } catch {
    return 'Halo';
  }
}

export function HomeScreen({ onNavigate, onAdd, onEdit, onAdjust }: HomeScreenProps) {
  const { profile, wallet, categories, transactions, activeTransactions, timezone, balance } = useLedger();

  const now = new Date();
  const monthRange = useMemo(() => getPeriodRange('month', timezone, now), [timezone]);
  const monthSummary = useMemo(
    () => summarizePeriod(transactions, monthRange.startMs, monthRange.endMs),
    [transactions, monthRange],
  );
  const slices = useMemo(
    () =>
      distributionByCategory(
        transactions,
        categories,
        'expense',
        monthRange.startMs,
        monthRange.endMs,
      ),
    [transactions, categories, monthRange],
  );

  const recent = useMemo(
    () =>
      activeTransactions
        .slice()
        .sort(
          (a, b) =>
            Date.parse(b.occurredAt) - Date.parse(a.occurredAt) ||
            Date.parse(b.createdAt) - Date.parse(a.createdAt) ||
            a.id.localeCompare(b.id),
        )
        .slice(0, 6),
    [activeTransactions],
  );

  if (!wallet) {
    return (
      <div>
        <PageHeader title="Beranda" />
        <div className="rounded-card bg-card p-6 text-center shadow-card">
          <p className="text-sm font-semibold text-ink">Menyiapkan Saldo Utama…</p>
          <p className="mt-1.5 text-[13px] leading-relaxed text-ink-2">
            Data akan muncul setelah sinkronisasi awal selesai. Jika pesan gangguan muncul di atas, tekan
            “Sinkronkan Sekarang”.
          </p>
        </div>
      </div>
    );
  }

  const isNewAccount = transactions.length === 0 && wallet.openingBalanceIdr === 0;
  const donutSlices = slices.map((slice) => ({ label: slice.name, value: slice.total, color: slice.color }));
  const topSlices = slices.slice(0, 4);
  const restSlices = slices.slice(4);
  const restTotal = restSlices.reduce((sum, slice) => sum + slice.total, 0);
  const donutCenter =
    monthSummary.expense >= 10_000_000
      ? formatIDR(monthSummary.expense, { compact: true })
      : formatIDR(monthSummary.expense);

  return (
    <div>
      <div className="lg:grid lg:grid-cols-[1.05fr_0.95fr] lg:items-start lg:gap-6">
        <div className="space-y-4">
          <header className="px-1 pt-2">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-[13px] font-medium text-ink-2">{greetingFor(timezone, now)},</p>
                <h1 className="truncate text-xl font-semibold text-ink">
                  {profile?.displayName || 'Pengguna'}
                </h1>
              </div>
              <SyncPill />
            </div>

            <div className="mt-5">
              <div className="flex items-center gap-2 text-[13px] font-medium text-ink-2">
                <span className="grid size-6 place-items-center rounded-full bg-white/55 text-plum">
                  <span className="size-2 rounded-full bg-plum" aria-hidden />
                </span>
                Saldo Utama
              </div>
              <p
                className="mt-1.5 break-words text-[34px] font-bold leading-none tracking-[-0.02em] tabular-nums text-ink sm:text-[38px]"
                data-testid="balance"
              >
                {formatIDR(balance)}
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => onAdjust(isNewAccount ? 'opening' : 'adjust')}
                  className="inline-flex min-h-11 items-center gap-1.5 rounded-full bg-white/65 px-3.5 text-xs font-semibold text-plum backdrop-blur transition hover:bg-white active:scale-[0.98]"
                >
                  <Pencil className="size-3.5" aria-hidden />
                  {isNewAccount ? 'Atur Saldo Awal' : 'Sesuaikan Saldo'}
                </button>
              </div>
            </div>

            <div className="mt-5 grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => onAdd('income')}
                className="min-h-[86px] rounded-metric bg-card p-3.5 text-left shadow-card transition active:scale-[0.99] hover:shadow-float"
              >
                <span className="flex items-center gap-2 text-xs font-semibold text-mint-text">
                  <span className="grid size-7 place-items-center rounded-full bg-mint-soft">
                    <ArrowDownLeft className="size-4" aria-hidden />
                  </span>
                  Catat Masuk
                </span>
                <span className="mt-2 block tabular-nums text-[15px] font-semibold text-ink">
                  {formatIDR(monthSummary.income)}
                </span>
                <span className="text-[11px] text-ink-3">Pemasukan bulan ini</span>
              </button>
              <button
                type="button"
                onClick={() => onAdd('expense')}
                className="min-h-[86px] rounded-metric bg-card p-3.5 text-left shadow-card transition active:scale-[0.99] hover:shadow-float"
              >
                <span className="flex items-center gap-2 text-xs font-semibold text-rose">
                  <span className="grid size-7 place-items-center rounded-full bg-rose-soft">
                    <ArrowUpRight className="size-4" aria-hidden />
                  </span>
                  Catat Keluar
                </span>
                <span className="mt-2 block tabular-nums text-[15px] font-semibold text-ink">
                  {formatIDR(monthSummary.expense)}
                </span>
                <span className="text-[11px] text-ink-3">Pengeluaran bulan ini</span>
              </button>
            </div>
          </header>

          {isNewAccount ? (
            <section className="rounded-card bg-card/90 p-5 shadow-card">
              <div className="flex items-start gap-3">
                <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-accent-soft text-accent">
                  <Sparkles className="size-5" aria-hidden />
                </span>
                <div className="min-w-0">
                  <h2 className="text-base font-semibold text-ink">Mulai catat keuanganmu</h2>
                  <p className="mt-1 text-[13px] leading-relaxed text-ink-2">
                    Atur saldo awal, lalu catat pemasukan dan pengeluaran pertama. Semua data tersimpan
                    aman di perangkat dan tersinkron otomatis.
                  </p>
                </div>
              </div>
              <div className="mt-4 flex flex-col gap-2 sm:flex-row">
                <Button className="flex-1" onClick={() => onAdjust('opening')}>
                  Atur Saldo Awal
                </Button>
                <Button variant="secondary" className="flex-1" onClick={() => onAdd('expense')}>
                  Catat Pengeluaran
                </Button>
              </div>
            </section>
          ) : null}

          <section className="rounded-card bg-card p-5 shadow-card">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 className="text-base font-semibold text-ink">Pengeluaran Bulan Ini</h2>
                <p className="mt-0.5 text-xs text-ink-3">{monthRange.label}</p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('report')}
                className="inline-flex min-h-11 items-center gap-0.5 rounded-full px-2 text-xs font-semibold text-accent transition hover:bg-accent-soft"
              >
                Laporan
                <ChevronRight className="size-4" aria-hidden />
              </button>
            </div>

            {slices.length === 0 ? (
              <div className="mt-4 flex flex-col items-center gap-3 rounded-2xl bg-card-soft/60 px-4 py-6 text-center">
                <div className="relative">
                  <DonutChart
                    slices={[]}
                    centerTitle="Rp0"
                    centerCaption="Belum ada data"
                    size={148}
                    thickness={20}
                  />
                </div>
                <p className="text-[13px] leading-relaxed text-ink-2">
                  Belum ada pengeluaran bulan ini. Catat pengeluaran pertamamu agar distribusinya terlihat di
                  sini.
                </p>
                <Button size="sm" variant="secondary" onClick={() => onAdd('expense')}>
                  Catat Pengeluaran
                </Button>
              </div>
            ) : (
              <div className="mt-4 flex flex-col items-center gap-5 sm:flex-row">
                <DonutChart
                  slices={donutSlices}
                  centerTitle={donutCenter}
                  centerCaption="Total pengeluaran"
                  size={158}
                  thickness={21}
                />
                <ul className="w-full flex-1 space-y-3">
                  {topSlices.map((slice) => (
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
                  {restSlices.length > 0 ? (
                    <li className="flex items-start gap-2.5">
                      <span className="mt-1 size-2.5 shrink-0 rounded-full bg-ink-3" aria-hidden />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[13px] font-medium text-ink">
                          {restSlices.length} kategori lain
                        </p>
                      </div>
                      <span className="shrink-0 text-right tabular-nums text-[13px] font-semibold text-ink">
                        {formatIDR(restTotal)}
                      </span>
                    </li>
                  ) : null}
                </ul>
              </div>
            )}
          </section>
        </div>

        <div className="mt-4 space-y-4 lg:mt-0 lg:pt-[78px]">
          <section className="rounded-card bg-card p-5 shadow-card">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-semibold text-ink">Aktivitas Terbaru</h2>
                <p className="mt-0.5 text-xs text-ink-3">
                  {recent.length > 0 ? 'Ketuk transaksi untuk mengubah atau menghapus' : 'Transaksi terakhirmu'}
                </p>
              </div>
              {recent.length > 0 ? (
                <button
                  type="button"
                  onClick={() => onNavigate('report')}
                  className="inline-flex min-h-11 shrink-0 items-center gap-0.5 rounded-full px-2 text-xs font-semibold text-accent transition hover:bg-accent-soft"
                >
                  Lihat semua
                  <ChevronRight className="size-4" aria-hidden />
                </button>
              ) : null}
            </div>

            {recent.length === 0 ? (
              <div className="mt-3 flex flex-col items-center gap-3 rounded-2xl bg-card-soft/60 px-4 py-7 text-center">
                <span className="grid size-12 place-items-center rounded-2xl bg-card text-accent shadow-card">
                  <ReceiptText className="size-5" aria-hidden />
                </span>
                <p className="text-[13px] leading-relaxed text-ink-2">
                  Belum ada transaksi. Mulai dengan mencatat pemasukan atau pengeluaran pertamamu.
                </p>
                <Button size="sm" onClick={() => onAdd('expense')}>
                  Catat transaksi pertama
                </Button>
              </div>
            ) : (
              <div className="mt-2">
                <TransactionList
                  transactions={recent}
                  categories={categories}
                  timezone={timezone}
                  onSelect={onEdit}
                />
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
