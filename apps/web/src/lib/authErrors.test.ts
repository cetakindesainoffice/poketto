import { describe, expect, it } from 'vitest';
import {
  authErrorMessage,
  INVALID_CREDENTIALS_MESSAGE,
  isInvalidCredentialsError,
  WRONG_PASSWORD_MESSAGE,
} from './authErrors';

describe('auth error messages', () => {
  it('points unknown-email/wrong-password failures to the signup form', () => {
    expect(INVALID_CREDENTIALS_MESSAGE).toBe(
      'Email atau kata sandi salah. Jika Anda belum memiliki akun, silakan daftar terlebih dahulu.',
    );
    expect(authErrorMessage({ code: 'invalid_credentials', message: 'Invalid login credentials' })).toBe(
      INVALID_CREDENTIALS_MESSAGE,
    );
    expect(authErrorMessage({ message: 'Invalid login credentials' })).toBe(INVALID_CREDENTIALS_MESSAGE);
    expect(authErrorMessage({ code: 'invalid_credentials', message: '' })).toBe(INVALID_CREDENTIALS_MESSAGE);
  });

  it('detects the invalid_credentials code with or without the English message', () => {
    expect(
      isInvalidCredentialsError({ code: 'invalid_credentials', status: 400, message: 'Invalid login credentials' }),
    ).toBe(true);
    expect(isInvalidCredentialsError({ message: 'Invalid login credentials' })).toBe(true);
    expect(isInvalidCredentialsError({ code: 'invalid_credentials' })).toBe(true);
    expect(isInvalidCredentialsError({ code: 'email_not_confirmed', message: 'Email not confirmed' })).toBe(false);
    expect(isInvalidCredentialsError({ message: 'Email not confirmed' })).toBe(false);
    expect(isInvalidCredentialsError(null)).toBe(false);
    expect(isInvalidCredentialsError('Failed to fetch')).toBe(false);
  });

  it('keeps a distinct wrong-password message that suggests password recovery', () => {
    expect(WRONG_PASSWORD_MESSAGE).toMatch(/^Kata sandi salah\./);
    expect(WRONG_PASSWORD_MESSAGE).toContain('Lupa kata sandi');
    expect(WRONG_PASSWORD_MESSAGE).not.toContain('belum memiliki akun');
  });

  it('maps other common Supabase auth errors to Indonesian', () => {
    expect(authErrorMessage({ message: 'Email not confirmed' })).toMatch(/belum diverifikasi/);
    expect(authErrorMessage({ code: 'email_not_confirmed', message: '' })).toMatch(/belum diverifikasi/);
    expect(authErrorMessage({ message: 'User already registered' })).toBe('Email sudah terdaftar. Silakan masuk.');
    expect(authErrorMessage(new TypeError('Failed to fetch'))).toMatch(/Tidak dapat terhubung ke server/);
    expect(authErrorMessage({ code: 'weak_password', message: 'Password should be at least 8 characters.' })).toBe(
      'Kata sandi minimal 8 karakter.',
    );
    expect(authErrorMessage({ code: 'over_email_send_rate_limit', message: 'Email rate limit exceeded' })).toMatch(
      /Terlalu banyak percobaan/,
    );
    expect(authErrorMessage('')).toMatch(/Terjadi kesalahan/);
    expect(authErrorMessage('Token has expired or is invalid')).toMatch(/Kode verifikasi salah/);
  });
});
