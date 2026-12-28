import { MAX_AMOUNT_IDR } from './constants';

const groupFormatter = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 0 });
const singleDecimalFormatter = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 1 });

/**
 * Formats an IDR integer using the Indonesian convention, e.g. `Rp10.000`.
 * Compact mode is only meant for chart axes/labels: `Rp10 jt`, `Rp2,5 jt`.
 */
export function formatIDR(
  amount: number,
  options: { sign?: boolean; compact?: boolean } = {},
): string {
  const safe = Number.isFinite(amount) ? Math.round(amount) : 0;
  const negative = safe < 0;
  const abs = Math.abs(safe);

  let body: string;
  if (options.compact && abs >= 1_000) {
    const units: Array<[number, string]> = [
      [1_000_000_000_000, 'T'],
      [1_000_000_000, 'M'],
      [1_000_000, 'jt'],
      [1_000, 'rb'],
    ];
    const unit = units.find(([threshold]) => abs >= threshold) ?? [1, ''];
    body = `Rp${singleDecimalFormatter.format(abs / unit[0])}${unit[1] ? ` ${unit[1]}` : ''}`;
  } else {
    body = `Rp${groupFormatter.format(abs)}`;
  }

  if (negative) return `-${body}`;
  if (options.sign && abs > 0) return `+${body}`;
  return body;
}

/** Signed display for transaction rows: `+Rp25.000` / `-Rp25.000`. */
export function formatSignedIDR(amount: number, type: 'income' | 'expense'): string {
  return `${type === 'income' ? '+' : '-'}${formatIDR(Math.abs(amount))}`;
}

/** Keeps only digits, trims leading zeros and caps the length to 13 digits (Rp1 triliun). */
export function sanitizeAmountDigits(raw: string): string {
  const digits = raw.replace(/\D/g, '').replace(/^0+(?=\d)/, '').slice(0, 13);
  return digits;
}

/** Formats raw digit input as grouped thousands for the amount field, e.g. `10.000`. */
export function formatAmountDigits(digits: string): string {
  if (!digits) return '';
  return groupFormatter.format(Number(digits));
}

/** Parses sanitized amount digits into a positive integer, or null when empty/too large. */
export function parseAmountDigits(digits: string): number | null {
  if (!digits) return null;
  const value = Number(digits);
  if (!Number.isSafeInteger(value) || value <= 0 || value > MAX_AMOUNT_IDR) return null;
  return value;
}

export function percentLabel(value: number): string {
  const clamped = Math.max(0, Math.min(1, Number.isFinite(value) ? value : 0));
  return `${new Intl.NumberFormat('id-ID', { maximumFractionDigits: 0 }).format(clamped * 100)}%`;
}
