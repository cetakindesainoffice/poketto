import { useEffect, useState, type FormEvent } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Eye,
  EyeOff,
  KeyRound,
  Mail,
  ShieldCheck,
  Sparkles,
  Wallet,
} from 'lucide-react';
import { DEFAULT_TIMEZONE, isValidTimeZone } from '@poketto/db';
import { Button } from '../components/ui/Button';
import { Field, inputClass } from '../components/ui/Field';
import { lookupAccount } from '../lib/accountLookup';
import {
  authErrorMessage,
  isInvalidCredentialsError,
  WRONG_PASSWORD_MESSAGE,
} from '../lib/authErrors';
import { getSupabase } from '../lib/supabase';
import { useAuth } from '../state/AuthProvider';

type AuthStep = 'login' | 'signup' | 'verify' | 'forgot' | 'reset';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MIN_PASSWORD_LENGTH = 8;
const RESEND_COOLDOWN_SECONDS = 45;

/** Device IANA timezone, used to seed the new profile (falls back to Asia/Jakarta). */
function deviceTimezone(): string {
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    return tz && isValidTimeZone(tz) ? tz : DEFAULT_TIMEZONE;
  } catch {
    return DEFAULT_TIMEZONE;
  }
}

const STEP_COPY: Record<AuthStep, { title: string; subtitle: string }> = {
  login: { title: 'Masuk', subtitle: 'Kelola keuanganmu dari perangkat mana saja.' },
  signup: { title: 'Buat Akun Baru', subtitle: 'Gratis, cukup dengan email. Data tersinkron otomatis.' },
  verify: { title: 'Verifikasi Email', subtitle: 'Masukkan 6 digit kode yang kami kirim ke email Anda.' },
  forgot: { title: 'Lupa Kata Sandi', subtitle: 'Kami akan mengirim kode verifikasi 6 digit ke email Anda.' },
  reset: {
    title: 'Atur Ulang Kata Sandi',
    subtitle: 'Masukkan kode dari email, lalu buat kata sandi baru.',
  },
};

function PasswordInput({
  id,
  value,
  onChange,
  placeholder,
  autoComplete,
  invalid,
}: {
  id: string;
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  autoComplete: string;
  invalid?: boolean;
}) {
  const [visible, setVisible] = useState(false);
  return (
    <div className="relative">
      <input
        id={id}
        type={visible ? 'text' : 'password'}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        autoComplete={autoComplete}
        aria-invalid={invalid || undefined}
        className={`${inputClass} pr-12`}
      />
      <button
        type="button"
        onClick={() => setVisible((current) => !current)}
        aria-label={visible ? 'Sembunyikan kata sandi' : 'Tampilkan kata sandi'}
        className="absolute right-1 top-1/2 grid size-11 -translate-y-1/2 place-items-center rounded-full text-ink-3 transition hover:bg-card-soft hover:text-ink"
      >
        {visible ? <EyeOff className="size-[18px]" aria-hidden /> : <Eye className="size-[18px]" aria-hidden />}
      </button>
    </div>
  );
}

function OtpInput({
  value,
  onChange,
  invalid,
}: {
  value: string;
  onChange: (value: string) => void;
  invalid?: boolean;
}) {
  return (
    <input
      id="auth-otp"
      value={value}
      onChange={(event) => onChange(event.target.value.replace(/\D/g, '').slice(0, 6))}
      inputMode="numeric"
      autoComplete="one-time-code"
      pattern="\d{6}"
      maxLength={6}
      placeholder="••••••"
      aria-label="Kode verifikasi 6 digit"
      aria-invalid={invalid || undefined}
      autoFocus
      className={`h-14 w-full rounded-2xl border border-line bg-card px-4 text-center text-2xl font-bold tracking-[0.45em] tabular-nums text-ink placeholder:text-ink-3/40 transition focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/20`}
      style={{ paddingLeft: 'calc(1rem + 0.45em)' }}
    />
  );
}

export function AuthScreen() {
  const { configOk, demoEnabled, enterDemo } = useAuth();

  const [step, setStep] = useState<AuthStep>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [otp, setOtp] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [showSignupAction, setShowSignupAction] = useState(false);
  const [busy, setBusy] = useState(false);
  const [resending, setResending] = useState(false);
  const [cooldown, setCooldown] = useState(0);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = window.setInterval(() => {
      setCooldown((current) => (current <= 1 ? 0 : current - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [cooldown]);

  const trimmedEmail = email.trim();

  const goTo = (next: AuthStep, options: { notice?: string | null; error?: string | null; keepOtp?: boolean } = {}) => {
    setStep(next);
    setError(options.error ?? null);
    setNotice(options.notice ?? null);
    setShowSignupAction(false);
    if (!options.keepOtp) setOtp('');
    setPassword('');
    setConfirmPassword('');
  };

  const validateEmail = (): string | null => {
    if (!trimmedEmail) return 'Email wajib diisi.';
    if (!EMAIL_PATTERN.test(trimmedEmail)) return 'Format email tidak valid.';
    return null;
  };

  const validateNewPassword = (): string | null => {
    if (password.length < MIN_PASSWORD_LENGTH) {
      return `Kata sandi minimal ${MIN_PASSWORD_LENGTH} karakter.`;
    }
    if (password !== confirmPassword) return 'Konfirmasi kata sandi tidak sama.';
    return null;
  };

  const handleLogin = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    setNotice(null);
    setShowSignupAction(false);
    const emailError = validateEmail();
    if (emailError) return setError(emailError);
    if (!password) return setError('Kata sandi wajib diisi.');
    if (!configOk) return setError('Supabase belum dikonfigurasi.');

    setBusy(true);
    try {
      const { error: signInError } = await getSupabase().auth.signInWithPassword({
        email: trimmedEmail,
        password,
      });
      if (signInError) {
        if (
          signInError.code === 'email_not_confirmed' ||
          signInError.message.toLowerCase().includes('email not confirmed')
        ) {
          goTo('verify', {
            notice: 'Email belum diverifikasi. Masukkan kode 6 digit dari email Anda atau kirim ulang kode.',
          });
          return;
        }
        if (isInvalidCredentialsError(signInError)) {
          // Supabase returns the same error for an unknown email and a wrong
          // password. Ask the optional RPC which one it was so a deleted/new
          // email can be guided straight to the signup form.
          const account = await lookupAccount(trimmedEmail);
          if (account === 'missing') {
            goTo('signup', {
              notice: 'Anda belum memiliki akun. Silakan daftar terlebih dahulu.',
            });
            return;
          }
          if (account === 'exists') {
            setError(WRONG_PASSWORD_MESSAGE);
            return;
          }
          // RPC not installed (or unreachable): keep a signup-friendly message
          // with a direct button to the signup form.
          setError(authErrorMessage(signInError));
          setShowSignupAction(true);
          return;
        }
        setError(authErrorMessage(signInError));
      }
      // On success the auth listener switches the app to the signed-in state.
    } catch (err) {
      setError(authErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const handleSignup = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    setNotice(null);
    const emailError = validateEmail();
    if (emailError) return setError(emailError);
    const passwordError = validateNewPassword();
    if (passwordError) return setError(passwordError);
    if (!configOk) return setError('Supabase belum dikonfigurasi.');

    setBusy(true);
    try {
      // The database trigger uses this metadata to bootstrap the profile
      // (display name falls back to the email prefix on the server).
      const displayName = (trimmedEmail.split('@')[0] || 'Pengguna').slice(0, 60);
      const { data, error: signUpError } = await getSupabase().auth.signUp({
        email: trimmedEmail,
        password,
        options: { data: { display_name: displayName, timezone: deviceTimezone() } },
      });
      if (signUpError) {
        setError(authErrorMessage(signUpError));
        return;
      }
      if (data.session) {
        // Email confirmation is disabled in this Supabase project: signed in immediately.
        return;
      }
      if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
        setError('Email sudah terdaftar. Silakan masuk.');
        return;
      }
      goTo('verify', {
        notice: `Kode verifikasi 6 digit telah dikirim ke ${trimmedEmail}.`,
      });
      setCooldown(RESEND_COOLDOWN_SECONDS);
    } catch (err) {
      setError(authErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const handleVerify = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    if (!EMAIL_PATTERN.test(trimmedEmail)) return setError('Email tidak valid. Kembali dan periksa email Anda.');
    if (otp.length !== 6) return setError('Masukkan 6 digit kode verifikasi.');
    if (!configOk) return setError('Supabase belum dikonfigurasi.');

    setBusy(true);
    try {
      const { data, error: verifyError } = await getSupabase().auth.verifyOtp({
        email: trimmedEmail,
        token: otp,
        type: 'signup',
      });
      if (verifyError) {
        setError(authErrorMessage(verifyError));
        return;
      }
      if (!data.session) {
        setError('Verifikasi belum berhasil. Coba lagi atau minta kode baru.');
      }
    } catch (err) {
      setError(authErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const handleForgot = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    setNotice(null);
    const emailError = validateEmail();
    if (emailError) return setError(emailError);
    if (!configOk) return setError('Supabase belum dikonfigurasi.');

    setBusy(true);
    try {
      const { error: resetError } = await getSupabase().auth.resetPasswordForEmail(trimmedEmail);
      if (resetError) {
        setError(authErrorMessage(resetError));
        return;
      }
      goTo('reset', {
        notice: `Kode verifikasi 6 digit telah dikirim ke ${trimmedEmail}.`,
      });
      setCooldown(RESEND_COOLDOWN_SECONDS);
    } catch (err) {
      setError(authErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const handleReset = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    if (otp.length !== 6) return setError('Masukkan 6 digit kode dari email.');
    const passwordError = validateNewPassword();
    if (passwordError) return setError(passwordError);
    if (!configOk) return setError('Supabase belum dikonfigurasi.');

    setBusy(true);
    const supabase = getSupabase();
    try {
      const { error: verifyError } = await supabase.auth.verifyOtp({
        email: trimmedEmail,
        token: otp,
        type: 'recovery',
      });
      if (verifyError) {
        setError(authErrorMessage(verifyError));
        return;
      }
      const { error: updateError } = await supabase.auth.updateUser({ password });
      if (updateError) {
        // Do not leave a half-finished recovery session active.
        await supabase.auth.signOut().catch(() => undefined);
        setError(authErrorMessage(updateError));
        return;
      }
      // The recovery session is now a fully signed-in session; listener shows the app.
    } catch (err) {
      setError(authErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const handleResend = async () => {
    if (cooldown > 0 || resending) return;
    setError(null);
    setBusy(true);
    setResending(true);
    try {
      const supabase = getSupabase();
      const { error: resendError } =
        step === 'reset'
          ? await supabase.auth.resetPasswordForEmail(trimmedEmail)
          : await supabase.auth.resend({ type: 'signup', email: trimmedEmail });
      if (resendError) {
        setError(authErrorMessage(resendError));
        return;
      }
      setNotice(`Kode baru telah dikirim ke ${trimmedEmail}.`);
      setCooldown(RESEND_COOLDOWN_SECONDS);
    } catch (err) {
      setError(authErrorMessage(err));
    } finally {
      setBusy(false);
      setResending(false);
    }
  };

  const copy = STEP_COPY[step];
  const otpMode = step === 'verify' || step === 'reset';

  return (
    <div className="relative min-h-dvh overflow-hidden">
      <div className="ambient-backdrop pointer-events-none absolute inset-x-0 top-0 h-[420px]" aria-hidden />
      <div className="relative mx-auto flex min-h-dvh w-full max-w-md flex-col justify-center px-4 py-8 pt-[calc(env(safe-area-inset-top)+24px)]">
        <div className="mb-5 flex flex-col items-center text-center">
          <span className="grid size-14 place-items-center rounded-[20px] bg-plum text-white shadow-fab">
            <Wallet className="size-7" aria-hidden />
          </span>
          <h1 className="mt-3 text-[26px] font-bold tracking-tight text-plum">Poketto</h1>
          <p className="mt-1 text-[13px] font-medium text-ink-2">Catatan keuangan harian yang tetap jalan offline.</p>
        </div>

        <div className="rounded-[28px] bg-card p-5 shadow-float sm:p-6">
          {!configOk ? (
            <div>
              <h2 className="text-lg font-semibold text-ink">Supabase belum dikonfigurasi</h2>
              <p className="mt-1.5 text-[13px] leading-relaxed text-ink-2">
                Isi <code className="rounded bg-card-soft px-1 py-0.5 text-[12px]">VITE_SUPABASE_URL</code> dan{' '}
                <code className="rounded bg-card-soft px-1 py-0.5 text-[12px]">VITE_SUPABASE_ANON_KEY</code> di{' '}
                <code className="rounded bg-card-soft px-1 py-0.5 text-[12px]">apps/web/.env.local</code>, lalu
                jalankan ulang server. Lihat README untuk panduan lengkap.
              </p>
              {demoEnabled ? (
                <>
                  <div className="my-4 flex items-center gap-3 text-[11px] font-semibold uppercase tracking-wide text-ink-3">
                    <span className="h-px flex-1 bg-line" aria-hidden />
                    atau
                    <span className="h-px flex-1 bg-line" aria-hidden />
                  </div>
                  <Button variant="secondary" size="lg" fullWidth icon={<Sparkles className="size-4" aria-hidden />} onClick={enterDemo}>
                    Coba Mode Demo
                  </Button>
                  <p className="mt-2 text-center text-[11px] text-ink-3">
                    Tanpa daftar · data lokal sementara di perangkat ini
                  </p>
                </>
              ) : null}
            </div>
          ) : (
            <>
              <div className="flex items-start gap-3">
                <span className="grid size-10 shrink-0 place-items-center rounded-2xl bg-accent-soft text-accent">
                  {step === 'login' ? (
                    <Wallet className="size-5" aria-hidden />
                  ) : step === 'forgot' || step === 'reset' ? (
                    <KeyRound className="size-5" aria-hidden />
                  ) : step === 'verify' ? (
                    <ShieldCheck className="size-5" aria-hidden />
                  ) : (
                    <Mail className="size-5" aria-hidden />
                  )}
                </span>
                <div className="min-w-0">
                  <h2 className="text-lg font-semibold leading-tight text-ink">{copy.title}</h2>
                  <p className="mt-1 text-[13px] leading-snug text-ink-2">
                    {otpMode && EMAIL_PATTERN.test(trimmedEmail) ? (
                      <>
                        {copy.subtitle.replace(/email( Anda)?\.?$/i, '').trim()}{' '}
                        <strong className="font-semibold text-ink">{trimmedEmail}</strong>.
                      </>
                    ) : (
                      copy.subtitle
                    )}
                  </p>
                </div>
              </div>

              {notice ? (
                <p role="status" className="mt-4 rounded-2xl bg-mint-soft px-3.5 py-3 text-[13px] font-medium leading-snug text-mint-text">
                  {notice}
                </p>
              ) : null}

              {step === 'login' ? (
                <form onSubmit={handleLogin} className="mt-5 space-y-4" noValidate>
                  <Field label="Email" htmlFor="auth-email">
                    <input
                      id="auth-email"
                      type="email"
                      value={email}
                      onChange={(event) => setEmail(event.target.value)}
                      placeholder="nama@email.com"
                      autoComplete="email"
                      autoCapitalize="none"
                      spellCheck={false}
                      className={inputClass}
                    />
                  </Field>
                  <Field label="Kata sandi" htmlFor="auth-password">
                    <PasswordInput
                      id="auth-password"
                      value={password}
                      onChange={setPassword}
                      placeholder="Masukkan kata sandi"
                      autoComplete="current-password"
                    />
                  </Field>
                  <div className="flex justify-end">
                    <button
                      type="button"
                      onClick={() => {
                        setOtp('');
                        goTo('forgot');
                      }}
                      className="inline-flex min-h-11 items-center rounded-full px-2 text-xs font-semibold text-accent transition hover:bg-accent-soft"
                    >
                      Lupa kata sandi?
                    </button>
                  </div>
                  {error ? (
                    <div
                      role="alert"
                      className="rounded-2xl bg-rose-soft px-3.5 py-3 text-[13px] font-medium leading-snug text-rose"
                    >
                      <p>{error}</p>
                      {showSignupAction ? (
                        <button
                          type="button"
                          onClick={() => goTo('signup')}
                          className="mt-2 inline-flex min-h-9 items-center gap-1.5 rounded-full bg-white/75 px-3.5 text-xs font-semibold text-rose transition hover:bg-white"
                        >
                          Daftar sekarang
                          <ArrowRight className="size-3.5" aria-hidden />
                        </button>
                      ) : null}
                    </div>
                  ) : null}
                  <Button type="submit" size="lg" fullWidth loading={busy}>
                    Masuk
                  </Button>
                  <p className="text-center text-[13px] text-ink-2">
                    Belum punya akun?{' '}
                    <button
                      type="button"
                      onClick={() => goTo('signup')}
                      className="inline-flex min-h-11 items-center rounded-full px-1.5 font-semibold text-accent transition hover:text-plum"
                    >
                      Daftar
                    </button>
                  </p>
                </form>
              ) : null}

              {step === 'signup' ? (
                <form onSubmit={handleSignup} className="mt-5 space-y-4" noValidate>
                  <Field label="Email" htmlFor="auth-email">
                    <input
                      id="auth-email"
                      type="email"
                      value={email}
                      onChange={(event) => setEmail(event.target.value)}
                      placeholder="nama@email.com"
                      autoComplete="email"
                      autoCapitalize="none"
                      spellCheck={false}
                      className={inputClass}
                    />
                  </Field>
                  <Field label="Kata sandi" htmlFor="auth-password" hint={`Minimal ${MIN_PASSWORD_LENGTH} karakter.`}>
                    <PasswordInput
                      id="auth-password"
                      value={password}
                      onChange={setPassword}
                      placeholder="Buat kata sandi"
                      autoComplete="new-password"
                    />
                  </Field>
                  <Field label="Ulangi kata sandi" htmlFor="auth-confirm">
                    <PasswordInput
                      id="auth-confirm"
                      value={confirmPassword}
                      onChange={setConfirmPassword}
                      placeholder="Ulangi kata sandi"
                      autoComplete="new-password"
                    />
                  </Field>
                  {error ? (
                    <p role="alert" className="rounded-2xl bg-rose-soft px-3.5 py-3 text-[13px] font-medium leading-snug text-rose">
                      {error}
                    </p>
                  ) : null}
                  <Button type="submit" size="lg" fullWidth loading={busy}>
                    Daftar &amp; Kirim Kode
                  </Button>
                  <p className="text-center text-[13px] text-ink-2">
                    Sudah punya akun?{' '}
                    <button
                      type="button"
                      onClick={() => goTo('login')}
                      className="inline-flex min-h-11 items-center rounded-full px-1.5 font-semibold text-accent transition hover:text-plum"
                    >
                      Masuk
                    </button>
                  </p>
                </form>
              ) : null}

              {otpMode ? (
                <form onSubmit={step === 'verify' ? handleVerify : handleReset} className="mt-5 space-y-4" noValidate>
                  <Field label="Kode verifikasi" htmlFor="auth-otp" hint="6 digit angka dari email.">
                    <OtpInput value={otp} onChange={setOtp} invalid={Boolean(error)} />
                  </Field>

                  {step === 'reset' ? (
                    <>
                      <Field label="Kata sandi baru" htmlFor="auth-password" hint={`Minimal ${MIN_PASSWORD_LENGTH} karakter.`}>
                        <PasswordInput
                          id="auth-password"
                          value={password}
                          onChange={setPassword}
                          placeholder="Buat kata sandi baru"
                          autoComplete="new-password"
                        />
                      </Field>
                      <Field label="Ulangi kata sandi baru" htmlFor="auth-confirm">
                        <PasswordInput
                          id="auth-confirm"
                          value={confirmPassword}
                          onChange={setConfirmPassword}
                          placeholder="Ulangi kata sandi baru"
                          autoComplete="new-password"
                        />
                      </Field>
                    </>
                  ) : null}

                  {error ? (
                    <p role="alert" className="rounded-2xl bg-rose-soft px-3.5 py-3 text-[13px] font-medium leading-snug text-rose">
                      {error}
                    </p>
                  ) : null}

                  <Button type="submit" size="lg" fullWidth loading={busy && !resending} disabled={resending}>
                    {step === 'verify' ? 'Verifikasi Email' : 'Simpan Kata Sandi'}
                  </Button>

                  <div className="flex flex-col items-center gap-1">
                    <button
                      type="button"
                      onClick={() => void handleResend()}
                      disabled={cooldown > 0 || busy}
                      className="inline-flex min-h-11 items-center rounded-full px-3 text-[13px] font-semibold text-accent transition hover:bg-accent-soft disabled:text-ink-3 disabled:hover:bg-transparent"
                    >
                      {cooldown > 0 ? `Kirim ulang kode dalam ${cooldown} detik` : 'Kirim ulang kode'}
                    </button>
                    <button
                      type="button"
                      onClick={() => goTo(step === 'verify' ? 'signup' : 'login')}
                      className="inline-flex min-h-11 items-center gap-1.5 rounded-full px-3 text-xs font-semibold text-ink-2 transition hover:bg-card-soft"
                    >
                      <ArrowLeft className="size-3.5" aria-hidden />
                      {step === 'verify' ? 'Ubah email / kembali' : 'Kembali ke halaman masuk'}
                    </button>
                  </div>
                </form>
              ) : null}

              {step === 'forgot' ? (
                <form onSubmit={handleForgot} className="mt-5 space-y-4" noValidate>
                  <Field label="Email terdaftar" htmlFor="auth-email">
                    <input
                      id="auth-email"
                      type="email"
                      value={email}
                      onChange={(event) => setEmail(event.target.value)}
                      placeholder="nama@email.com"
                      autoComplete="email"
                      autoCapitalize="none"
                      spellCheck={false}
                      className={inputClass}
                    />
                  </Field>
                  {error ? (
                    <p role="alert" className="rounded-2xl bg-rose-soft px-3.5 py-3 text-[13px] font-medium leading-snug text-rose">
                      {error}
                    </p>
                  ) : null}
                  <Button type="submit" size="lg" fullWidth loading={busy}>
                    Kirim Kode Verifikasi
                  </Button>
                  <button
                    type="button"
                    onClick={() => goTo('login')}
                    className="mx-auto flex min-h-11 items-center gap-1.5 rounded-full px-3 text-xs font-semibold text-ink-2 transition hover:bg-card-soft"
                  >
                    <ArrowLeft className="size-3.5" aria-hidden />
                    Kembali ke halaman masuk
                  </button>
                </form>
              ) : null}

              {demoEnabled ? (
                <>
                  <div className="my-5 flex items-center gap-3 text-[11px] font-semibold uppercase tracking-wide text-ink-3">
                    <span className="h-px flex-1 bg-line" aria-hidden />
                    atau
                    <span className="h-px flex-1 bg-line" aria-hidden />
                  </div>
                  <Button
                    variant="secondary"
                    size="lg"
                    fullWidth
                    icon={<Sparkles className="size-4" aria-hidden />}
                    onClick={enterDemo}
                  >
                    Coba Mode Demo
                  </Button>
                  <p className="mt-2 text-center text-[11px] text-ink-3">
                    Tanpa daftar · data lokal sementara di perangkat ini
                  </p>
                </>
              ) : null}
            </>
          )}
        </div>

        <p className="mt-5 text-center text-[11px] text-ink-3">
          Dengan masuk, kamu menyetujui data disimpan untuk sinkronisasi akunmu sendiri.
        </p>
      </div>
    </div>
  );
}
