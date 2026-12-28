import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  CloudOff,
  Database,
  FileJson,
  FileSpreadsheet,
  Info,
  LogOut,
  RefreshCw,
  ShieldAlert,
  Sparkles,
  TriangleAlert,
} from 'lucide-react';
import {
  DEFAULT_TIMEZONE,
  ENTITY_LABEL_ID,
  formatSyncTimestamp,
  isValidTimeZone,
  localDateKey,
  MAX_DISPLAY_NAME_LENGTH,
  TIMEZONE_OPTIONS,
} from '@poketto/db';
import { PageHeader } from '../components/PageHeader';
import { Button } from '../components/ui/Button';
import { Field, inputClass } from '../components/ui/Field';
import { Sheet } from '../components/ui/Sheet';
import { useLedger, useOutbox } from '../hooks/useLedger';
import { seedDemoSampleData } from '../lib/demo';
import { buildExportJSON, buildTransactionsCSV } from '../lib/export';
import { updateProfile } from '../lib/mutations';
import { getSupabase } from '../lib/supabase';
import { useAuth } from '../state/AuthProvider';
import { useData } from '../state/DataProvider';
import { useToast } from '../state/ToastProvider';

function deviceTimezone(): string {
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    return tz && isValidTimeZone(tz) ? tz : DEFAULT_TIMEZONE;
  } catch {
    return DEFAULT_TIMEZONE;
  }
}

function timezoneLabel(timezone: string): string {
  try {
    const offset = new Intl.DateTimeFormat('en-US', { timeZone: timezone, timeZoneName: 'shortOffset' })
      .formatToParts(new Date())
      .find((part) => part.type === 'timeZoneName')?.value;
    return offset ? `${timezone} (${offset.replace('GMT', 'UTC')})` : timezone;
  } catch {
    return timezone;
  }
}

function downloadFile(filename: string, content: string, mime: string): void {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.rel = 'noopener';
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 2000);
}

async function invokeDeleteAccount(): Promise<void> {
  const supabase = getSupabase();
  const { data, error } = await supabase.functions.invoke('delete-account', {
    method: 'POST',
    body: {},
  });
  if (error) {
    let message = error.message || 'Gagal menghapus akun.';
    const context = (error as { context?: unknown }).context;
    if (context && typeof (context as Response).json === 'function') {
      try {
        const body = (await (context as Response).json()) as { error?: string; message?: string };
        if (body?.error) message = body.error;
        else if (body?.message) message = body.message;
      } catch {
        // Response body was not JSON; keep the original message.
      }
    }
    if (
      /failed to send a request|failed to fetch|networkerror|load failed/i.test(message)
    ) {
      message = 'Tidak dapat terhubung ke server. Periksa koneksi internet Anda.';
    }
    throw new Error(message);
  }
  const payload = data as { error?: string } | null;
  if (payload && typeof payload === 'object' && payload.error) {
    throw new Error(payload.error);
  }
}

const SYNC_STATUS_META = {
  synced: { label: 'Synced', className: 'bg-mint-soft text-mint-text' },
  pending: { label: 'Pending Sync', className: 'bg-pending-soft text-pending-text' },
  error: { label: 'Sync Error', className: 'bg-rose-soft text-rose' },
} as const;

export function AccountScreen() {
  const { user, isDemo, db, sync, syncNow } = useData();
  const { signOut } = useAuth();
  const { notify } = useToast();
  const { profile, wallet, categories, transactions, activeTransactions, timezone } = useLedger();
  const outbox = useOutbox();

  // ----- Profile form -----
  const [displayName, setDisplayName] = useState('');
  const [profileTimezone, setProfileTimezone] = useState(DEFAULT_TIMEZONE);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [savingProfile, setSavingProfile] = useState(false);

  useEffect(() => {
    if (!profile) return;
    setDisplayName(profile.displayName);
    setProfileTimezone(profile.timezone);
  }, [profile?.id, profile?.updatedAt]);

  const timezoneOptions = useMemo(() => {
    const options = [...TIMEZONE_OPTIONS];
    const device = deviceTimezone();
    if (!options.some((option) => option.value === device)) {
      options.push({ value: device, label: `Zona perangkat — ${timezoneLabel(device)}` });
    }
    return options;
  }, []);

  const trimmedName = displayName.trim();
  const profileDirty = Boolean(
    profile && (trimmedName !== profile.displayName || profileTimezone !== profile.timezone),
  );

  const handleSaveProfile = async (event: FormEvent) => {
    event.preventDefault();
    setProfileError(null);
    if (!trimmedName) {
      setProfileError('Nama tampilan wajib diisi.');
      return;
    }
    if (trimmedName.length > MAX_DISPLAY_NAME_LENGTH) {
      setProfileError(`Nama tampilan maksimal ${MAX_DISPLAY_NAME_LENGTH} karakter.`);
      return;
    }
    if (!isValidTimeZone(profileTimezone)) {
      setProfileError('Zona waktu tidak dikenali.');
      return;
    }
    setSavingProfile(true);
    try {
      await updateProfile(db, { displayName: trimmedName, timezone: profileTimezone });
      notify('Profil diperbarui.', 'success');
    } catch (error) {
      setProfileError(error instanceof Error ? error.message : 'Gagal menyimpan profil.');
    } finally {
      setSavingProfile(false);
    }
  };

  // ----- Export -----
  const handleExportCSV = () => {
    const csv = buildTransactionsCSV(transactions, categories, timezone);
    const stamp = localDateKey(Date.now(), timezone);
    downloadFile(`poketto-transaksi-${stamp}.csv`, csv, 'text/csv;charset=utf-8');
    notify(`${activeTransactions.length} transaksi diekspor ke CSV.`, 'success');
  };

  const handleExportJSON = () => {
    const json = buildExportJSON({ profile, wallet, categories, transactions });
    const stamp = localDateKey(Date.now(), timezone);
    downloadFile(`poketto-cadangan-${stamp}.json`, json, 'application/json;charset=utf-8');
    notify('Semua data diekspor ke JSON.', 'success');
  };

  // ----- Demo sample -----
  const [seedingDemo, setSeedingDemo] = useState(false);
  const handleSeedDemo = async () => {
    setSeedingDemo(true);
    try {
      await seedDemoSampleData(db);
      notify('Contoh data ditambahkan.', 'success');
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Gagal menambah contoh data.', 'error');
    } finally {
      setSeedingDemo(false);
    }
  };

  // ----- Logout -----
  const [logoutOpen, setLogoutOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);

  const performLogout = async () => {
    if (loggingOut) return;
    setLoggingOut(true);
    try {
      // `signOut` unmounts the data layer first, then closes the local database
      // (or deletes it when the outbox is empty) before showing the login screen.
      await signOut({ keepLocalData: sync.pendingCount > 0 });
    } finally {
      setLoggingOut(false);
      setLogoutOpen(false);
    }
  };

  // ----- Delete account -----
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteText, setDeleteText] = useState('');
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);

  const openDelete = () => {
    setDeleteText('');
    setDeleteError(null);
    setDeleteOpen(true);
  };

  const handleDeleteAccount = async () => {
    if (deleteText !== 'HAPUS' || deleting) return;
    setDeleteError(null);
    setDeleting(true);
    try {
      if (!isDemo) await invokeDeleteAccount();
      // The account (and all server rows) is gone, so always wipe local data too.
      await signOut({ keepLocalData: false });
      setDeleteOpen(false);
    } catch (error) {
      setDeleteError(error instanceof Error ? error.message : 'Gagal menghapus akun.');
    } finally {
      setDeleting(false);
    }
  };

  // ----- Sync details -----
  const issues = useMemo(
    () => outbox.filter((entry) => entry.lastError).sort((a, b) => a.queuedAt - b.queuedAt),
    [outbox],
  );
  const pendingChanges = sync.pendingCount;
  const statusMeta = SYNC_STATUS_META[sync.status];
  const lastError = sync.lastSyncError ?? issues[0]?.lastError ?? null;

  return (
    <div>
      <PageHeader title="Akun" subtitle="Profil, sinkronisasi, ekspor data, dan keamanan akun." />

      <div className="space-y-4 lg:grid lg:grid-cols-2 lg:items-start lg:gap-6 lg:space-y-0">
        <div className="space-y-4">
          {/* Demo banner */}
          {isDemo ? (
            <section className="rounded-card border border-accent/20 bg-accent-soft/70 p-4">
              <div className="flex items-start gap-3">
                <span className="grid size-10 shrink-0 place-items-center rounded-2xl bg-white/70 text-accent">
                  <Sparkles className="size-5" aria-hidden />
                </span>
                <div className="min-w-0 flex-1">
                  <h2 className="text-[15px] font-semibold text-plum">Mode Demo</h2>
                  <p className="mt-0.5 text-[13px] leading-relaxed text-ink-2">
                    Data hanya tersimpan di perangkat ini dan tidak dikirim ke server. Semua fitur bisa dicoba
                    dengan bebas.
                  </p>
                  {activeTransactions.length === 0 ? (
                    <Button
                      size="sm"
                      variant="secondary"
                      className="mt-3"
                      loading={seedingDemo}
                      icon={<Sparkles className="size-4" aria-hidden />}
                      onClick={() => void handleSeedDemo()}
                    >
                      Isi Contoh Data
                    </Button>
                  ) : null}
                </div>
              </div>
            </section>
          ) : null}

          {/* Profile */}
          <section className="rounded-card bg-card p-5 shadow-card">
            <h2 className="text-base font-semibold text-ink">Profil</h2>
            <p className="mt-0.5 text-xs text-ink-3">
              Nama tampilan dan zona waktu dipakai untuk sapaan serta batas periode laporan.
            </p>
            <form onSubmit={handleSaveProfile} className="mt-4 space-y-4" noValidate>
              <Field label="Email" htmlFor="account-email">
                <input
                  id="account-email"
                  value={user.email || (isDemo ? 'Demo lokal' : '—')}
                  readOnly
                  disabled
                  className={inputClass}
                />
              </Field>
              <Field label="Nama tampilan" htmlFor="account-name" hint={`${trimmedName.length}/${MAX_DISPLAY_NAME_LENGTH}`}>
                <input
                  id="account-name"
                  value={displayName}
                  onChange={(event) => setDisplayName(event.target.value.slice(0, MAX_DISPLAY_NAME_LENGTH))}
                  maxLength={MAX_DISPLAY_NAME_LENGTH}
                  placeholder="mis. Gerry"
                  autoComplete="name"
                  className={inputClass}
                />
              </Field>
              <Field
                label="Zona waktu"
                htmlFor="account-timezone"
                hint="Minggu dimulai hari Senin; tanggal mengikuti zona waktu ini."
              >
                <select
                  id="account-timezone"
                  value={profileTimezone}
                  onChange={(event) => setProfileTimezone(event.target.value)}
                  className={inputClass}
                >
                  {timezoneOptions.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </Field>

              {profileError ? (
                <p role="alert" className="rounded-2xl bg-rose-soft px-3.5 py-3 text-[13px] font-medium leading-snug text-rose">
                  {profileError}
                </p>
              ) : null}

              <Button type="submit" fullWidth loading={savingProfile} disabled={!profile || !profileDirty}>
                Simpan Profil
              </Button>
            </form>
          </section>

          {/* Export */}
          <section className="rounded-card bg-card p-5 shadow-card">
            <h2 className="text-base font-semibold text-ink">Ekspor Data</h2>
            <p className="mt-0.5 text-[13px] leading-relaxed text-ink-2">
              Unduh salinan data pribadimu kapan saja. CSV cocok untuk Excel (pemisah titik koma), JSON untuk
              cadangan lengkap.
            </p>
            <div className="mt-4 grid gap-2 sm:grid-cols-2">
              <Button
                variant="secondary"
                icon={<FileSpreadsheet className="size-4" aria-hidden />}
                onClick={handleExportCSV}
              >
                Ekspor CSV
              </Button>
              <Button
                variant="secondary"
                icon={<FileJson className="size-4" aria-hidden />}
                onClick={handleExportJSON}
              >
                Ekspor JSON
              </Button>
            </div>
            <p className="mt-3 text-[11px] text-ink-3">
              {activeTransactions.length} transaksi aktif · {categories.filter((category) => !category.deletedAt).length} kategori aktif
            </p>
          </section>
        </div>

        <div className="space-y-4">
          {/* Sync */}
          <section className="rounded-card bg-card p-5 shadow-card">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 className="text-base font-semibold text-ink">Sinkronisasi</h2>
                <p className="mt-0.5 text-xs text-ink-3">
                  {isDemo
                    ? 'Mode demo menyinkronkan ke server tiruan di memori perangkat.'
                    : 'Perubahan disimpan lokal dulu, lalu dikirim otomatis saat online.'}
                </p>
              </div>
              <span className={`inline-flex min-h-7 shrink-0 items-center rounded-full px-2.5 py-1 text-[11px] font-semibold ${statusMeta.className}`}>
                {statusMeta.label}
              </span>
            </div>

            <dl className="mt-4 divide-y divide-line/70 rounded-2xl bg-card-soft/60 px-4 text-[13px]">
              <div className="flex items-center justify-between gap-3 py-2.5">
                <dt className="text-ink-2">Koneksi</dt>
                <dd className={`inline-flex items-center gap-1.5 font-semibold ${sync.online ? 'text-mint-text' : 'text-pending-text'}`}>
                  {sync.online ? (
                    <>
                      <span className="size-2 rounded-full bg-mint" aria-hidden /> Online
                    </>
                  ) : (
                    <>
                      <CloudOff className="size-3.5" aria-hidden /> Offline
                    </>
                  )}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-3 py-2.5">
                <dt className="text-ink-2">Menunggu sinkronisasi</dt>
                <dd className="font-semibold tabular-nums text-ink" data-testid="pending-count">
                  {pendingChanges} perubahan
                </dd>
              </div>
              <div className="flex items-center justify-between gap-3 py-2.5">
                <dt className="text-ink-2">Gagal permanen</dt>
                <dd className={`font-semibold tabular-nums ${sync.errorCount > 0 ? 'text-rose' : 'text-ink'}`}>
                  {sync.errorCount} perubahan
                </dd>
              </div>
              <div className="flex items-center justify-between gap-3 py-2.5">
                <dt className="text-ink-2">Terakhir sinkron</dt>
                <dd className="text-right font-medium text-ink">
                  {sync.lastSyncedAt ? formatSyncTimestamp(sync.lastSyncedAt, timezone) : 'Belum pernah'}
                </dd>
              </div>
            </dl>

            {issues.length > 0 ? (
              <div className="mt-4">
                <p className="flex items-center gap-1.5 text-[13px] font-semibold text-ink">
                  <TriangleAlert className="size-4 text-rose" aria-hidden />
                  Perubahan bermasalah
                </p>
                <ul className="mt-2 space-y-2">
                  {issues.slice(0, 6).map((entry) => (
                    <li
                      key={entry.key}
                      className={`rounded-2xl border px-3.5 py-2.5 text-xs leading-snug ${
                        entry.permanent
                          ? 'border-rose/25 bg-rose-soft text-rose'
                          : 'border-pending/30 bg-pending-soft text-pending-text'
                      }`}
                    >
                      <span className="block font-semibold">
                        {ENTITY_LABEL_ID[entry.entity] ?? entry.entity} · {entry.entityId.slice(0, 8)}
                        {entry.permanent ? ' · gagal permanen' : ` · percobaan ke-${entry.retryCount}`}
                      </span>
                      <span className="mt-0.5 block break-words">{entry.lastError}</span>
                    </li>
                  ))}
                </ul>
                {issues.length > 6 ? (
                  <p className="mt-2 text-[11px] text-ink-3">dan {issues.length - 6} perubahan lainnya.</p>
                ) : null}
              </div>
            ) : lastError ? (
              <p role="alert" className="mt-4 rounded-2xl bg-rose-soft px-3.5 py-3 text-[13px] font-medium leading-snug text-rose">
                {lastError}
              </p>
            ) : null}

            <Button
              fullWidth
              className="mt-4"
              variant="secondary"
              loading={sync.syncing}
              icon={<RefreshCw className={`size-4 ${sync.syncing ? 'animate-spin' : ''}`} aria-hidden />}
              onClick={() => void syncNow()}
            >
              {sync.errorCount > 0 ? 'Coba Lagi & Sinkronkan' : 'Sinkronkan Sekarang'}
            </Button>
          </section>

          {/* Device info */}
          <section className="rounded-card bg-card p-5 shadow-card">
            <div className="flex items-start gap-3">
              <span className="grid size-10 shrink-0 place-items-center rounded-2xl bg-accent-soft text-accent">
                <Database className="size-5" aria-hidden />
              </span>
              <div className="min-w-0">
                <h2 className="text-[15px] font-semibold text-ink">Penyimpanan Lokal</h2>
                <p className="mt-1 text-[13px] leading-relaxed text-ink-2">
                  Data akun ini tersimpan di database lokal perangkat (IndexedDB) yang terpisah dari akun lain.
                  Saat keluar, database lokal dihapus bila tidak ada perubahan tertunda; bila masih ada,
                  perubahan disimpan dan disinkronkan saat kamu masuk kembali.
                </p>
              </div>
            </div>
          </section>

          {/* Session & danger zone */}
          <section className="rounded-card bg-card p-5 shadow-card">
            <h2 className="text-base font-semibold text-ink">Sesi & Keamanan</h2>
            <Button
              variant="secondary"
              fullWidth
              className="mt-4"
              icon={<LogOut className="size-4" aria-hidden />}
              loading={loggingOut && !deleting}
              disabled={deleting}
              onClick={() => {
                if (sync.pendingCount > 0) setLogoutOpen(true);
                else void performLogout();
              }}
            >
              Keluar dari Akun
            </Button>

            <div className="mt-4 rounded-2xl border border-rose/25 bg-rose-soft/60 p-4">
              <div className="flex items-start gap-3">
                <ShieldAlert className="mt-0.5 size-5 shrink-0 text-rose" aria-hidden />
                <div className="min-w-0">
                  <h3 className="text-[14px] font-semibold text-ink">Hapus Akun Permanen</h3>
                  <p className="mt-1 text-xs leading-relaxed text-ink-2">
                    Seluruh data akun di server dan perangkat ini akan dihapus dan tidak dapat dikembalikan.
                    Ekspor data terlebih dahulu bila masih dibutuhkan.
                  </p>
                  <Button
                    variant="soft-danger"
                    size="sm"
                    className="mt-3"
                    disabled={deleting}
                    onClick={openDelete}
                  >
                    Hapus Akun
                  </Button>
                </div>
              </div>
            </div>
          </section>

          <p className="flex items-center justify-center gap-1.5 px-2 text-center text-[11px] text-ink-3">
            <Info className="size-3.5" aria-hidden />
            Poketto v0.1.0 · Offline-first · Mata uang IDR
          </p>
        </div>
      </div>

      {/* Logout confirmation when pending changes exist */}
      <Sheet
        open={logoutOpen}
        onClose={() => {
          if (!loggingOut) setLogoutOpen(false);
        }}
        title="Keluar dengan perubahan tertunda?"
        description={`Masih ada ${sync.pendingCount} perubahan yang belum tersinkron.`}
      >
        <div className="space-y-4">
          <p className="text-[13px] leading-relaxed text-ink-2">
            Perubahan tersebut tetap disimpan di perangkat ini dan akan tersinkron otomatis saat kamu masuk
            kembali ke akun yang sama. Jangan hapus aplikasi atau data situs sebelum sinkronisasi selesai.
          </p>
          <div className="flex gap-2">
            <Button variant="secondary" className="flex-1" onClick={() => setLogoutOpen(false)} disabled={loggingOut}>
              Batal
            </Button>
            <Button className="flex-1" loading={loggingOut} onClick={() => void performLogout()}>
              Ya, keluar
            </Button>
          </div>
        </div>
      </Sheet>

      {/* Delete account confirmation */}
      <Sheet
        open={deleteOpen}
        onClose={() => {
          if (!deleting) setDeleteOpen(false);
        }}
        title="Hapus Akun Permanen"
        description="Tindakan ini tidak dapat dibatalkan."
      >
        <div className="space-y-4">
          <div className="rounded-2xl border border-rose/25 bg-rose-soft p-3.5 text-[13px] leading-relaxed text-ink">
            {isDemo ? (
              <>
                Semua data demo di perangkat ini akan dihapus dan kamu keluar dari mode demo.
              </>
            ) : (
              <>
                Akun <strong className="font-semibold">{user.email}</strong>, profil, saldo, kategori, dan seluruh
                transaksi akan dihapus permanen dari server dan perangkat ini.
              </>
            )}
          </div>
          <Field label="Ketik HAPUS untuk mengonfirmasi" htmlFor="delete-confirm">
            <input
              id="delete-confirm"
              value={deleteText}
              onChange={(event) => setDeleteText(event.target.value.toUpperCase())}
              placeholder="HAPUS"
              autoComplete="off"
              autoCapitalize="characters"
              spellCheck={false}
              className={inputClass}
            />
          </Field>

          {deleteError ? (
            <p role="alert" className="rounded-2xl bg-rose-soft px-3.5 py-3 text-[13px] font-medium leading-snug text-rose">
              {deleteError}
            </p>
          ) : null}

          <div className="flex gap-2">
            <Button variant="secondary" className="flex-1" onClick={() => setDeleteOpen(false)} disabled={deleting}>
              Batal
            </Button>
            <Button
              variant="danger"
              className="flex-1"
              loading={deleting}
              disabled={deleteText !== 'HAPUS'}
              onClick={() => void handleDeleteAccount()}
            >
              Hapus Permanen
            </Button>
          </div>
        </div>
      </Sheet>
    </div>
  );
}
