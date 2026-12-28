function readError(error: unknown): { message: string; code: string } {
  const raw =
    typeof error === 'string'
      ? error
      : error && typeof error === 'object' && 'message' in error
        ? String((error as { message?: unknown }).message ?? '')
        : '';
  const code =
    error && typeof error === 'object' && 'code' in error
      ? String((error as { code?: unknown }).code ?? '')
      : '';
  return { message: raw.trim(), code };
}

export const INVALID_CREDENTIALS_MESSAGE =
  'Email atau kata sandi salah. Jika Anda belum memiliki akun, silakan daftar terlebih dahulu.';

export const WRONG_PASSWORD_MESSAGE =
  'Kata sandi salah. Periksa kembali kata sandi Anda, atau gunakan opsi "Lupa kata sandi?".';

/** True when Supabase rejected the email/password pair (unknown email OR wrong password). */
export function isInvalidCredentialsError(error: unknown): boolean {
  const { message, code } = readError(error);
  return code.toLowerCase() === 'invalid_credentials' || message.toLowerCase().includes('invalid login credentials');
}

/** Maps Supabase Auth / network errors to friendly Indonesian messages. */
export function authErrorMessage(error: unknown): string {
  const { message, code } = readError(error);
  const lower = message.toLowerCase();

  if (isInvalidCredentialsError(error)) return INVALID_CREDENTIALS_MESSAGE;
  if (lower.includes('email not confirmed') || code === 'email_not_confirmed') {
    return 'Email belum diverifikasi. Masukkan kode verifikasi yang dikirim ke email Anda.';
  }
  if (!message) return 'Terjadi kesalahan. Silakan coba lagi.';
  if (lower.includes('user already registered') || lower.includes('already been registered')) {
    return 'Email sudah terdaftar. Silakan masuk.';
  }
  if (lower.includes('token has expired') || lower.includes('invalid token') || lower.includes('otp')) {
    if (lower.includes('expired') && !lower.includes('invalid')) {
      return 'Kode sudah kedaluwarsa. Minta kode baru.';
    }
    return 'Kode verifikasi salah atau sudah kedaluwarsa. Periksa kembali 6 digit kode di email Anda atau minta kode baru.';
  }
  if (lower.includes('password should be at least') || code === 'weak_password') {
    return 'Kata sandi minimal 8 karakter.';
  }
  if (
    lower.includes('rate limit') ||
    lower.includes('too many requests') ||
    code.includes('rate_limit') ||
    lower.includes('over_email_send_rate_limit')
  ) {
    return 'Terlalu banyak percobaan. Tunggu beberapa menit lalu coba lagi.';
  }
  if (/only request this after (\d+)/.test(lower)) {
    return 'Tunggu beberapa detik sebelum meminta kode lagi.';
  }
  if (lower.includes('for security purposes')) {
    return 'Tunggu beberapa detik sebelum mencoba lagi.';
  }
  if (lower.includes('signups not allowed') || lower.includes('signup is disabled')) {
    return 'Pendaftaran akun sedang dinonaktifkan di server.';
  }
  if (lower.includes('email address is invalid') || lower.includes('unable to validate email')) {
    return 'Format email tidak valid.';
  }
  if (
    lower.includes('failed to fetch') ||
    lower.includes('networkerror') ||
    lower.includes('network request failed') ||
    lower.includes('fetch failed') ||
    lower.includes('load failed')
  ) {
    return 'Tidak dapat terhubung ke server. Periksa koneksi internet Anda.';
  }
  if (lower.includes('email address not authorized')) {
    return 'Email ini tidak diizinkan oleh konfigurasi server.';
  }
  if (lower.includes('provider is not enabled')) {
    return 'Metode masuk ini belum diaktifkan di server.';
  }
  return message;
}
