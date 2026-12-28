import { Check, RefreshCw, TriangleAlert } from 'lucide-react';
import { useData } from '../state/DataProvider';

const STATUS_STYLES = {
  synced: { label: 'Synced', className: 'bg-mint-soft text-mint-text', Icon: Check },
  pending: { label: 'Pending Sync', className: 'bg-pending-soft text-pending-text', Icon: RefreshCw },
  error: { label: 'Sync Error', className: 'bg-rose-soft text-rose', Icon: TriangleAlert },
} as const;

export function SyncPill() {
  const { sync, syncNow } = useData();
  const { status, syncing, pendingCount } = sync;
  const style = STATUS_STYLES[status];
  const Icon = style.Icon;
  const showCount = pendingCount > 1 && status !== 'synced';
  const label = syncing && status === 'pending' ? 'Menyinkronkan' : style.label;

  const content = (
    <>
      {status === 'synced' ? (
        <Icon className="size-3.5" aria-hidden />
      ) : (
        <Icon className={`size-3.5 ${syncing ? 'animate-spin' : ''}`} aria-hidden />
      )}
      <span>{label}</span>
      {showCount ? (
        <span className="rounded-full bg-white/60 px-1.5 text-[10px] font-bold tabular-nums">{pendingCount}</span>
      ) : null}
    </>
  );

  if (status === 'synced') {
    return (
      <span
        className={`inline-flex min-h-8 shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-semibold ${style.className}`}
      >
        {content}
      </span>
    );
  }

  return (
    <button
      type="button"
      onClick={() => void syncNow()}
      disabled={syncing}
      title="Klik untuk menyinkronkan sekarang"
      aria-label={`Status sinkronisasi: ${label}. Klik untuk menyinkronkan sekarang.`}
      className={`inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-semibold transition active:scale-[0.98] disabled:opacity-70 ${style.className}`}
    >
      {content}
    </button>
  );
}
