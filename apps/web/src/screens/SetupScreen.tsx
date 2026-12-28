import { FileCode2, RefreshCw, Sparkles, TerminalSquare, Wallet } from 'lucide-react';
import { appConfig } from '../lib/config';
import { useAuth } from '../state/AuthProvider';
import { Button } from '../components/ui/Button';

const STEPS = [
  {
    icon: FileCode2,
    title: '1. Siapkan environment',
    body: (
      <>
        Salin <code className="rounded bg-card-soft px-1 py-0.5">apps/web/.env.example</code> menjadi{' '}
        <code className="rounded bg-card-soft px-1 py-0.5">apps/web/.env.local</code>, lalu isi{' '}
        <code className="rounded bg-card-soft px-1 py-0.5">VITE_SUPABASE_URL</code> dan{' '}
        <code className="rounded bg-card-soft px-1 py-0.5">VITE_SUPABASE_ANON_KEY</code> dari Supabase → Project
        Settings → API.
      </>
    ),
  },
  {
    icon: TerminalSquare,
    title: '2. Jalankan migrasi & Edge Function',
    body: (
      <>
        Terapkan <code className="rounded bg-card-soft px-1 py-0.5">supabase/migrations/20261228000000_init.sql</code>{' '}
        lalu deploy <code className="rounded bg-card-soft px-1 py-0.5">supabase functions deploy delete-account</code>.
        Panduan lengkap ada di README.md.
      </>
    ),
  },
  {
    icon: RefreshCw,
    title: '3. Muat ulang halaman',
    body: <>Hentikan lalu jalankan ulang server pengembangan (atau build ulang) agar variabel environment terbaca.</>,
  },
];

export function SetupScreen() {
  const { demoEnabled, enterDemo } = useAuth();
  const missingUrl = !/^https?:\/\/.+/.test(appConfig.supabaseUrl);
  const missingKey = appConfig.supabaseAnonKey.length <= 20;

  return (
    <div className="relative min-h-dvh overflow-hidden">
      <div className="ambient-backdrop pointer-events-none absolute inset-x-0 top-0 h-[420px]" aria-hidden />
      <div className="relative mx-auto w-full max-w-lg px-4 py-10 pt-[calc(env(safe-area-inset-top)+32px)]">
        <div className="mb-6 flex flex-col items-center text-center">
          <span className="grid size-14 place-items-center rounded-[20px] bg-plum text-white shadow-fab">
            <Wallet className="size-7" aria-hidden />
          </span>
          <h1 className="mt-3 text-[26px] font-bold tracking-tight text-plum">Poketto</h1>
          <p className="mt-1 text-[13px] font-medium text-ink-2">Konfigurasi Supabase diperlukan sebelum aplikasi bisa dipakai.</p>
        </div>

        <div className="rounded-[28px] bg-card p-5 shadow-float sm:p-6">
          <h2 className="text-lg font-semibold text-ink">Variabel yang belum terisi</h2>
          <ul className="mt-3 space-y-2 text-[13px]">
            <li className="flex items-center justify-between gap-3 rounded-2xl bg-card-soft px-3.5 py-2.5">
              <code className="text-[12px] font-semibold text-ink">VITE_SUPABASE_URL</code>
              <span className={`font-semibold ${missingUrl ? 'text-rose' : 'text-mint-text'}`}>
                {missingUrl ? 'Belum diisi' : 'Terisi'}
              </span>
            </li>
            <li className="flex items-center justify-between gap-3 rounded-2xl bg-card-soft px-3.5 py-2.5">
              <code className="text-[12px] font-semibold text-ink">VITE_SUPABASE_ANON_KEY</code>
              <span className={`font-semibold ${missingKey ? 'text-rose' : 'text-mint-text'}`}>
                {missingKey ? 'Belum diisi' : 'Terisi'}
              </span>
            </li>
          </ul>

          <ol className="mt-5 space-y-4">
            {STEPS.map(({ icon: Icon, title, body }) => (
              <li key={title} className="flex items-start gap-3">
                <span className="grid size-9 shrink-0 place-items-center rounded-2xl bg-accent-soft text-accent">
                  <Icon className="size-[18px]" aria-hidden />
                </span>
                <div className="min-w-0">
                  <h3 className="text-[14px] font-semibold text-ink">{title}</h3>
                  <p className="mt-1 text-[13px] leading-relaxed text-ink-2">{body}</p>
                </div>
              </li>
            ))}
          </ol>

          {demoEnabled ? (
            <>
              <div className="my-5 flex items-center gap-3 text-[11px] font-semibold uppercase tracking-wide text-ink-3">
                <span className="h-px flex-1 bg-line" aria-hidden />
                atau
                <span className="h-px flex-1 bg-line" aria-hidden />
              </div>
              <Button fullWidth size="lg" icon={<Sparkles className="size-4" aria-hidden />} onClick={enterDemo}>
                Coba Mode Demo
              </Button>
            </>
          ) : (
            <p className="mt-5 rounded-2xl bg-pending-soft px-3.5 py-3 text-xs leading-relaxed text-pending-text">
              Ingin mencoba tanpa Supabase? Setel <code className="font-semibold">VITE_ENABLE_DEMO=true</code> di
              environment lalu muat ulang halaman.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
