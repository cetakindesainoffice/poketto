import { CloudOff, RefreshCw, TriangleAlert } from 'lucide-react';
import { useData } from '../state/DataProvider';

interface BannerState {
  tone: 'error' | 'pending' | 'offline';
  message: string;
}

/** Non-intrusive banner shown only when something needs the user's attention. */
export function SyncBanner() {
  const { sync, syncNow } = useData();
  const { online, pendingCount, errorCount, lastSyncError, syncing } = sync;

  let banner: BannerState | null = null;
  if (errorCount > 0) {
    banner = {
      tone: 'error',
      message: `${errorCount} perubahan gagal disinkronkan. Buka tab Akun untuk melihat detail, lalu coba lagi.`,
    };
  } else if (pendingCount > 0 && !online) {
    banner = {
      tone: 'offline',
      message: `Anda sedang offline. ${pendingCount} perubahan tersimpan di perangkat dan akan disinkronkan otomatis saat online.`,
    };
  } else if (pendingCount > 0) {
    banner = {
      tone: 'pending',
      message: `${pendingCount} perubahan menunggu sinkronisasi.`,
    };
  } else if (online && lastSyncError) {
    banner = {
      tone: 'error',
      message: `Sinkronisasi gagal: ${lastSyncError}`,
    };
  }

  if (!banner) return null;

  const toneClass =
    banner.tone === 'error'
      ? 'border-rose/25 bg-rose-soft text-rose'
      : banner.tone === 'offline'
        ? 'border-pending/30 bg-pending-soft text-pending-text'
        : 'border-pending/30 bg-pending-soft text-pending-text';
  const Icon =
    banner.tone === 'error' ? TriangleAlert : banner.tone === 'offline' ? CloudOff : RefreshCw;

  return (
    <div
      role="status"
      className={`mb-4 flex flex-col gap-2.5 rounded-2xl border px-3.5 py-3 text-[13px] font-medium sm:flex-row sm:items-center ${toneClass}`}
    >
      <div className="flex flex-1 items-start gap-2.5">
        <Icon className={`mt-0.5 size-4 shrink-0 ${syncing && banner.tone === 'pending' ? 'animate-spin' : ''}`} aria-hidden />
        <p className="leading-snug">{banner.message}</p>
      </div>
      {banner.tone !== 'offline' ? (
        <button
          type="button"
          onClick={() => void syncNow()}
          disabled={syncing}
          className="inline-flex min-h-11 shrink-0 items-center justify-center gap-1.5 rounded-full bg-white px-3.5 text-xs font-semibold text-plum shadow-[0_2px_8px_rgba(24,20,24,0.06)] transition active:scale-[0.98] disabled:opacity-60"
        >
          <RefreshCw className={`size-3.5 ${syncing ? 'animate-spin' : ''}`} aria-hidden />
          Sinkronkan Sekarang
        </button>
      ) : null}
    </div>
  );
}
