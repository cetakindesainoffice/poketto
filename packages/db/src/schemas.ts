import { z } from 'zod';
import {
  MAX_AMOUNT_IDR,
  MAX_CATEGORY_NAME_LENGTH,
  MAX_DISPLAY_NAME_LENGTH,
  MAX_NOTE_LENGTH,
  MAX_OPENING_BALANCE_IDR,
  TX_TYPES,
} from './constants';

export function isIsoDateTime(value: string): boolean {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T/.test(value) && !Number.isNaN(Date.parse(value));
}

export function isValidTimeZone(timezone: string): boolean {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: timezone });
    return true;
  } catch {
    return false;
  }
}

const isoDateTime = z.string().min(1).refine(isIsoDateTime, 'Tanggal tidak valid');

const timezoneSchema = z
  .string()
  .trim()
  .min(1)
  .max(64)
  .refine(isValidTimeZone, 'Zona waktu tidak dikenali');

export const transactionInputSchema = z.object({
  type: z.enum(TX_TYPES),
  amountIdr: z
    .number()
    .int('Nominal harus bilangan bulat rupiah')
    .positive('Nominal harus lebih dari 0')
    .max(MAX_AMOUNT_IDR, 'Nominal terlalu besar'),
  categoryId: z.string().min(1, 'Pilih kategori'),
  note: z.string().trim().max(MAX_NOTE_LENGTH, `Catatan maksimal ${MAX_NOTE_LENGTH} karakter`),
  occurredAt: isoDateTime,
});

export const categoryInputSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, 'Nama kategori wajib diisi')
    .max(MAX_CATEGORY_NAME_LENGTH, `Nama maksimal ${MAX_CATEGORY_NAME_LENGTH} karakter`),
  type: z.enum(TX_TYPES),
  icon: z.string().trim().min(1).max(40),
});

export const profileInputSchema = z.object({
  displayName: z
    .string()
    .trim()
    .min(1, 'Nama wajib diisi')
    .max(MAX_DISPLAY_NAME_LENGTH, `Nama maksimal ${MAX_DISPLAY_NAME_LENGTH} karakter`),
  timezone: timezoneSchema,
});

export const openingBalanceSchema = z
  .number()
  .int('Saldo harus bilangan bulat rupiah')
  .min(-MAX_OPENING_BALANCE_IDR, 'Saldo terlalu kecil')
  .max(MAX_OPENING_BALANCE_IDR, 'Saldo terlalu besar');

export const balanceAdjustmentSchema = z.number().int().min(0).max(MAX_AMOUNT_IDR);
