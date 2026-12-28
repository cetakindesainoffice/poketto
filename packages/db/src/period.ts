import { DateTime } from 'luxon';
import type { PeriodKey } from './types';

const LOCALE = 'id-ID';

export interface PeriodRange {
  key: PeriodKey;
  /** Inclusive start, epoch milliseconds. */
  startMs: number;
  /** Exclusive end, epoch milliseconds. */
  endMs: number;
  /** Short human label, e.g. "Desember 2026". */
  label: string;
}

export interface TrendBucket {
  startMs: number;
  endMs: number;
  label: string;
}

export const PERIOD_LABELS: Record<PeriodKey, string> = {
  week: 'Mingguan',
  month: 'Bulanan',
  quarter: 'Kuartalan',
  year: 'Tahunan',
};

function monthShort(dt: DateTime): string {
  return dt.setLocale(LOCALE).toFormat('MMM').replace('.', '');
}

/**
 * Returns the current period boundaries in the user's timezone.
 * Weeks start on Monday (ISO), matching Luxon's default.
 */
export function getPeriodRange(
  key: PeriodKey,
  timezone: string,
  now: Date | number = new Date(),
): PeriodRange {
  const base = DateTime.fromMillis(now instanceof Date ? now.getTime() : now, { zone: timezone });
  let start: DateTime;
  let end: DateTime;
  let label: string;

  switch (key) {
    case 'week': {
      start = base.startOf('week');
      end = start.plus({ weeks: 1 });
      const last = end.minus({ days: 1 });
      label = `${start.setLocale(LOCALE).toFormat('d MMM')} – ${last.setLocale(LOCALE).toFormat('d MMM yyyy')}`;
      break;
    }
    case 'month': {
      start = base.startOf('month');
      end = start.plus({ months: 1 });
      label = start.setLocale(LOCALE).toFormat('MMMM yyyy');
      break;
    }
    case 'quarter': {
      start = base.startOf('quarter');
      end = start.plus({ quarters: 1 });
      label = `Kuartal ${Math.floor(base.quarter)} · ${base.year}`;
      break;
    }
    case 'year': {
      start = base.startOf('year');
      end = start.plus({ years: 1 });
      label = `Tahun ${base.year}`;
      break;
    }
  }

  return { key, startMs: start.toMillis(), endMs: end.toMillis(), label };
}

/** Time buckets used by the trend chart for the selected period. */
export function getTrendBuckets(
  key: PeriodKey,
  timezone: string,
  now: Date | number = new Date(),
): TrendBucket[] {
  const range = getPeriodRange(key, timezone, now);
  const start = DateTime.fromMillis(range.startMs, { zone: timezone });
  const buckets: TrendBucket[] = [];

  if (key === 'week') {
    const dayNames = ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'];
    for (let i = 0; i < 7; i += 1) {
      const from = start.plus({ days: i });
      buckets.push({
        startMs: from.toMillis(),
        endMs: from.plus({ days: 1 }).toMillis(),
        label: dayNames[i] ?? String(i + 1),
      });
    }
    return buckets;
  }

  if (key === 'month') {
    const days = start.daysInMonth ?? 30;
    for (let i = 0; i < days; i += 1) {
      const from = start.plus({ days: i });
      buckets.push({
        startMs: from.toMillis(),
        endMs: from.plus({ days: 1 }).toMillis(),
        label: String(from.day),
      });
    }
    return buckets;
  }

  if (key === 'quarter') {
    for (let i = 0; i < 3; i += 1) {
      const from = start.plus({ months: i });
      buckets.push({
        startMs: from.toMillis(),
        endMs: from.plus({ months: 1 }).toMillis(),
        label: monthShort(from),
      });
    }
    return buckets;
  }

  for (let i = 0; i < 12; i += 1) {
    const from = start.plus({ months: i });
    buckets.push({
      startMs: from.toMillis(),
      endMs: from.plus({ months: 1 }).toMillis(),
      label: monthShort(from),
    });
  }
  return buckets;
}

export function formatDateID(
  value: Date | number | string,
  timezone: string,
  style: 'short' | 'medium' | 'long' = 'medium',
): string {
  const millis =
    typeof value === 'number' ? value : value instanceof Date ? value.getTime() : Date.parse(value);
  if (Number.isNaN(millis)) return '-';
  const dt = DateTime.fromMillis(millis, { zone: timezone }).setLocale(LOCALE);
  if (style === 'short') return dt.toFormat('d MMM');
  if (style === 'long') return dt.toFormat('cccc, d MMMM yyyy');
  return dt.toFormat('d MMM yyyy');
}

export function formatTimeID(value: Date | number | string, timezone: string): string {
  const millis =
    typeof value === 'number' ? value : value instanceof Date ? value.getTime() : Date.parse(value);
  if (Number.isNaN(millis)) return '-';
  return DateTime.fromMillis(millis, { zone: timezone }).setLocale(LOCALE).toFormat('HH.mm');
}

export function formatDateTimeID(value: Date | number | string, timezone: string): string {
  return `${formatDateID(value, timezone, 'medium')} · ${formatTimeID(value, timezone)}`;
}

/** "Hari ini" / "Kemarin" / formatted date, evaluated in the user's timezone. */
export function formatDayLabel(
  value: Date | number | string,
  timezone: string,
  now: Date | number = new Date(),
): string {
  const millis =
    typeof value === 'number' ? value : value instanceof Date ? value.getTime() : Date.parse(value);
  const nowMillis = now instanceof Date ? now.getTime() : now;
  if (Number.isNaN(millis)) return '-';
  const day = DateTime.fromMillis(millis, { zone: timezone }).startOf('day');
  const today = DateTime.fromMillis(nowMillis, { zone: timezone }).startOf('day');
  const diffDays = Math.round(today.diff(day, 'days').days);
  if (diffDays === 0) return 'Hari ini';
  if (diffDays === 1) return 'Kemarin';
  return formatDateID(millis, timezone, 'medium');
}

/** Converts an ISO instant to the value of an `<input type="datetime-local">` in the user's timezone. */
export function toDateTimeLocalValue(iso: string, timezone: string): string {
  const dt = DateTime.fromISO(iso, { zone: 'utc' }).setZone(timezone);
  if (!dt.isValid) return '';
  return dt.toFormat("yyyy-MM-dd'T'HH:mm");
}

/** Interprets a `datetime-local` value as wall-clock time in the user's timezone → UTC ISO. */
export function fromDateTimeLocalValue(value: string, timezone: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(value)) return null;
  const dt = DateTime.fromISO(value, { zone: timezone });
  if (!dt.isValid) return null;
  return dt.toUTC().toISO({ suppressMilliseconds: false });
}

/** Converts a `YYYY-MM-DD` input value to the start/end-of-day epoch millis in the user's timezone. */
export function dateInputToMs(
  value: string,
  timezone: string,
  edge: 'start' | 'end',
): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const dt = DateTime.fromISO(value, { zone: timezone });
  if (!dt.isValid) return null;
  return edge === 'start' ? dt.startOf('day').toMillis() : dt.endOf('day').toMillis();
}

/** Local calendar day key (`YYYY-MM-DD`) in the user's timezone; used for day grouping. */
export function localDateKey(value: Date | number | string, timezone: string): string {
  const millis =
    typeof value === 'number' ? value : value instanceof Date ? value.getTime() : Date.parse(value);
  if (Number.isNaN(millis)) return 'invalid';
  return DateTime.fromMillis(millis, { zone: timezone }).toFormat('yyyy-MM-dd');
}

/** e.g. "28 Des 2026, 14.30" for sync metadata. */
export function formatSyncTimestamp(value: Date | number | string, timezone: string): string {
  return `${formatDateID(value, timezone, 'medium')}, ${formatTimeID(value, timezone)}`;
}

/** Current wall-clock month range in the user's timezone (used by the Home summary). */
export function getCurrentMonthRange(timezone: string, now: Date | number = new Date()): PeriodRange {
  return getPeriodRange('month', timezone, now);
}
