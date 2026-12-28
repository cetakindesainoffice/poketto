import { formatIDR, type PeriodSummary } from '@poketto/db';

interface TrendChartProps {
  labels: readonly string[];
  summaries: readonly PeriodSummary[];
}

export function TrendChart({ labels, summaries }: TrendChartProps) {
  const max = Math.max(
    1,
    ...summaries.flatMap((summary) => [summary.income, summary.expense]),
  );
  const hasData = summaries.some((summary) => summary.income > 0 || summary.expense > 0);
  const count = summaries.length;
  // Sparse x labels for dense buckets (e.g. 31 days in a month).
  const labelStep = count > 14 ? 5 : 1;

  return (
    <div>
      <div className="relative flex h-36 items-stretch gap-[3px]" aria-hidden={!hasData}>
        {summaries.map((summary, index) => {
          const incomeHeight = summary.income > 0 ? Math.max((summary.income / max) * 100, 3) : 0;
          const expenseHeight = summary.expense > 0 ? Math.max((summary.expense / max) * 100, 3) : 0;
          return (
            <div key={index} className="flex h-full flex-1 items-end justify-center gap-[2px]">
              <div
                title={`${labels[index] ?? ''} · Pemasukan ${formatIDR(summary.income)}`}
                className="w-full max-w-[7px] rounded-t-[3px] bg-mint/80 transition-[height] duration-500"
                style={{ height: `${incomeHeight}%` }}
              />
              <div
                title={`${labels[index] ?? ''} · Pengeluaran ${formatIDR(summary.expense)}`}
                className="w-full max-w-[7px] rounded-t-[3px] bg-accent transition-[height] duration-500"
                style={{ height: `${expenseHeight}%` }}
              />
            </div>
          );
        })}
        {!hasData ? (
          <div className="absolute inset-0 flex items-center justify-center rounded-2xl bg-card/60 text-xs text-ink-3">
            Belum ada transaksi pada periode ini
          </div>
        ) : null}
      </div>
      <div className="mt-2 flex gap-[3px]">
        {summaries.map((_, index) => (
          <span
            key={index}
            className="flex-1 text-center text-[10px] font-medium tabular-nums text-ink-3"
          >
            {index % labelStep === 0 || index === count - 1 ? (labels[index] ?? '') : ''}
          </span>
        ))}
      </div>
      <div className="mt-3 flex items-center gap-4 text-[11px] font-medium text-ink-2">
        <span className="inline-flex items-center gap-1.5">
          <span className="size-2 rounded-full bg-mint" /> Pemasukan
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="size-2 rounded-full bg-accent" /> Pengeluaran
        </span>
      </div>
    </div>
  );
}
