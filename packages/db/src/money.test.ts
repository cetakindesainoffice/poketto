import { describe, expect, it } from 'vitest';
import {
  formatAmountDigits,
  formatIDR,
  formatSignedIDR,
  parseAmountDigits,
  sanitizeAmountDigits,
} from './money';
import { categoryInputSchema, profileInputSchema, transactionInputSchema } from './schemas';

describe('formatIDR', () => {
  it('formats rupiah with dot separators without space', () => {
    expect(formatIDR(10_000_000)).toBe('Rp10.000.000');
    expect(formatIDR(0)).toBe('Rp0');
    expect(formatIDR(-25_000)).toBe('-Rp25.000');
  });

  it('supports signed and compact formats', () => {
    expect(formatSignedIDR(25_000, 'income')).toBe('+Rp25.000');
    expect(formatSignedIDR(25_000, 'expense')).toBe('-Rp25.000');
    expect(formatIDR(10_000_000, { compact: true })).toBe('Rp10 jt');
    expect(formatIDR(1_500_000, { compact: true })).toBe('Rp1,5 jt');
    expect(formatIDR(500_000, { compact: true })).toBe('Rp500 rb');
    expect(formatIDR(15_000_000_000, { compact: true })).toBe('Rp15 M');
    expect(formatIDR(2_000_000_000_000, { compact: true })).toBe('Rp2 T');
    expect(formatIDR(950, { compact: true })).toBe('Rp950');
  });
});

describe('amount input helpers', () => {
  it('sanitizes and groups digits', () => {
    expect(sanitizeAmountDigits('Rp 010.000')).toBe('10000');
    expect(sanitizeAmountDigits('000')).toBe('0');
    expect(formatAmountDigits('10000')).toBe('10.000');
    expect(parseAmountDigits('10000')).toBe(10_000);
  });

  it('rejects empty, zero and over-limit amounts', () => {
    expect(parseAmountDigits('')).toBeNull();
    expect(parseAmountDigits('0')).toBeNull();
    expect(parseAmountDigits('10000000000000')).toBeNull(); // 13 digits > Rp1 triliun
    expect(sanitizeAmountDigits('123456789012345')).toBe('1234567890123');
  });
});

describe('zod schemas', () => {
  it('validates transactions', () => {
    const ok = transactionInputSchema.safeParse({
      type: 'expense',
      amountIdr: 25_000,
      categoryId: 'cat',
      note: '  Kopi  ',
      occurredAt: '2026-12-28T07:30:00.000Z',
    });
    expect(ok.success).toBe(true);
    if (ok.success) expect(ok.data.note).toBe('Kopi');

    for (const amountIdr of [0, -1, 1.5, 2_000_000_000_000]) {
      expect(
        transactionInputSchema.safeParse({
          type: 'expense',
          amountIdr,
          categoryId: 'cat',
          note: '',
          occurredAt: '2026-12-28T07:30:00.000Z',
        }).success,
      ).toBe(false);
    }
    expect(
      transactionInputSchema.safeParse({
        type: 'expense',
        amountIdr: 1000,
        categoryId: 'cat',
        note: 'x'.repeat(281),
        occurredAt: '2026-12-28T07:30:00.000Z',
      }).success,
    ).toBe(false);
  });

  it('validates categories and profiles', () => {
    expect(categoryInputSchema.safeParse({ name: '  Kopi  ', type: 'expense', icon: 'coffee' }).success).toBe(true);
    expect(categoryInputSchema.safeParse({ name: '   ', type: 'expense', icon: 'coffee' }).success).toBe(false);
    expect(categoryInputSchema.safeParse({ name: 'Kopi', type: 'transfer', icon: 'coffee' }).success).toBe(false);
    expect(profileInputSchema.safeParse({ displayName: 'Gerry', timezone: 'Asia/Jakarta' }).success).toBe(true);
    expect(profileInputSchema.safeParse({ displayName: 'Gerry', timezone: 'Mars/Olympus' }).success).toBe(false);
  });
});
