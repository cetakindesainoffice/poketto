import type { SupabaseClient } from '@supabase/supabase-js';
import {
  SYNC_OVERLAP_MS,
  type CategoryRow,
  type EntityName,
  type EntityRow,
  type ProfileRow,
  type TransactionRow,
  type WalletRow,
} from '@poketto/db';
import { SyncBackendError, type PushOutcome, type SyncBackend } from './types';

const TABLE_BY_ENTITY: Record<EntityName, string> = {
  profile: 'profiles',
  wallet: 'wallets',
  category: 'categories',
  transaction: 'transactions',
};

const PAGE_SIZE = 500;

type ServerRow = Record<string, unknown>;

interface PostgrestLikeError {
  message?: string;
  code?: string;
  details?: string;
}

/** Postgres error classes that will never succeed on retry without changing data/schema. */
const PERMANENT_PG_PREFIXES = ['22', '23'];
const PERMANENT_CODES = new Set([
  '42501', // insufficient privilege / RLS violation
  '42P01', // undefined table
  '42703', // undefined column
  '42883', // undefined function
  'PGRST100',
  'PGRST102',
  'PGRST106',
  'PGRST202',
  'PGRST204',
  'PGRST205',
]);

function toBackendError(error: PostgrestLikeError | null | undefined): SyncBackendError {
  const code = error?.code ?? '';
  const raw = error?.message?.trim() || 'Gagal menghubungi server.';
  const permanent =
    PERMANENT_CODES.has(code) || PERMANENT_PG_PREFIXES.some((prefix) => code.startsWith(prefix));

  let message = raw;
  if (code === '23505') {
    message = 'Data yang sama sudah ada di server (konflik unik).';
  } else if (code === '23503') {
    message = 'Data referensi tidak ditemukan di server.';
  } else if (code === '23514') {
    message = `Data ditolak validasi server: ${raw}`;
  } else if (code === '42501') {
    message = `Akses ditolak oleh kebijakan keamanan (RLS): ${raw}`;
  } else if (code === '22P02' || code === '22003') {
    message = `Format data tidak valid: ${raw}`;
  } else if (code.startsWith('PGRST') && permanent) {
    message = `Skema server belum sesuai (${code}): ${raw}`;
  }
  if (code && !message.includes(code)) message = `${message} [${code}]`;
  return new SyncBackendError(message, permanent);
}

function toIso(value: unknown): string {
  if (typeof value === 'string') return value;
  if (value instanceof Date) return value.toISOString();
  return new Date(String(value)).toISOString();
}

function nullableIso(value: unknown): string | null {
  return value === null || value === undefined ? null : toIso(value);
}

function fromServerRow(entity: EntityName, raw: ServerRow): EntityRow {
  const id = String(raw.id);
  const serverUpdatedAt = raw.server_updated_at ? toIso(raw.server_updated_at) : null;

  switch (entity) {
    case 'profile': {
      const row: ProfileRow = {
        id,
        displayName: String(raw.display_name ?? ''),
        currency: 'IDR',
        timezone: String(raw.timezone ?? 'Asia/Jakarta'),
        createdAt: toIso(raw.created_at),
        updatedAt: toIso(raw.updated_at),
        serverUpdatedAt,
      };
      return row;
    }
    case 'wallet': {
      const row: WalletRow = {
        id,
        name: String(raw.name ?? 'Saldo Utama'),
        openingBalanceIdr: Number(raw.opening_balance_idr ?? 0),
        createdAt: toIso(raw.created_at),
        updatedAt: toIso(raw.updated_at),
        deletedAt: nullableIso(raw.deleted_at),
        serverUpdatedAt,
      };
      return row;
    }
    case 'category': {
      const row: CategoryRow = {
        id,
        name: String(raw.name ?? ''),
        type: raw.type === 'income' ? 'income' : 'expense',
        icon: String(raw.icon ?? 'tag'),
        isSystem: Boolean(raw.is_system),
        createdAt: toIso(raw.created_at),
        updatedAt: toIso(raw.updated_at),
        deletedAt: nullableIso(raw.deleted_at),
        serverUpdatedAt,
      };
      return row;
    }
    case 'transaction': {
      const row: TransactionRow = {
        id,
        walletId: String(raw.wallet_id),
        categoryId: String(raw.category_id),
        type: raw.type === 'income' ? 'income' : 'expense',
        amountIdr: Number(raw.amount_idr ?? 0),
        note: String(raw.note ?? ''),
        occurredAt: toIso(raw.occurred_at),
        createdAt: toIso(raw.created_at),
        updatedAt: toIso(raw.updated_at),
        deletedAt: nullableIso(raw.deleted_at),
        serverUpdatedAt,
      };
      return row;
    }
  }
}

function toServerPayload(entity: EntityName, row: EntityRow, userId: string): ServerRow {
  switch (entity) {
    case 'profile': {
      const p = row as ProfileRow;
      return {
        id: p.id,
        display_name: p.displayName,
        currency: 'IDR',
        timezone: p.timezone,
        created_at: p.createdAt,
        updated_at: p.updatedAt,
      };
    }
    case 'wallet': {
      const w = row as WalletRow;
      return {
        id: w.id,
        user_id: userId,
        name: w.name,
        opening_balance_idr: w.openingBalanceIdr,
        created_at: w.createdAt,
        updated_at: w.updatedAt,
        deleted_at: w.deletedAt,
      };
    }
    case 'category': {
      const c = row as CategoryRow;
      return {
        id: c.id,
        user_id: userId,
        name: c.name,
        type: c.type,
        icon: c.icon,
        is_system: c.isSystem,
        created_at: c.createdAt,
        updated_at: c.updatedAt,
        deleted_at: c.deletedAt,
      };
    }
    case 'transaction': {
      const t = row as TransactionRow;
      return {
        id: t.id,
        user_id: userId,
        wallet_id: t.walletId,
        category_id: t.categoryId,
        type: t.type,
        amount_idr: t.amountIdr,
        note: t.note,
        occurred_at: t.occurredAt,
        created_at: t.createdAt,
        updated_at: t.updatedAt,
        deleted_at: t.deletedAt,
      };
    }
  }
}

async function wrap<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (error) {
    if (error instanceof SyncBackendError) throw error;
    throw new SyncBackendError(
      error instanceof Error ? error.message : 'Gagal menghubungi server.',
      false,
    );
  }
}

export class SupabaseBackend implements SyncBackend {
  constructor(
    private readonly client: SupabaseClient,
    private readonly userId: string,
  ) {}

  async push(entity: EntityName, row: EntityRow): Promise<PushOutcome> {
    return wrap(async () => {
      const table = TABLE_BY_ENTITY[entity];
      const payload = toServerPayload(entity, row, this.userId);

      // The BEFORE UPDATE trigger silently skips writes whose updated_at is not
      // newer (returns NULL → zero returned rows). An empty representation
      // therefore means "server has a newer or equal version".
      const { data, error } = await this.client
        .from(table)
        .upsert(payload, { onConflict: 'id' })
        .select('*');

      if (error) throw toBackendError(error);
      const appliedRow = Array.isArray(data) && data.length > 0 ? (data[0] as ServerRow) : null;
      if (appliedRow) {
        return { applied: true, row: fromServerRow(entity, appliedRow) };
      }

      const { data: current, error: fetchError } = await this.client
        .from(table)
        .select('*')
        .eq('id', row.id)
        .maybeSingle();
      if (fetchError) throw toBackendError(fetchError);
      if (!current) {
        throw new SyncBackendError(
          'Data tidak dapat dibaca kembali dari server. Periksa kebijakan RLS dan migrasi Supabase.',
          true,
        );
      }
      return { applied: false, row: fromServerRow(entity, current as ServerRow) };
    });
  }

  async pull(entity: EntityName, sinceIso: string | null): Promise<EntityRow[]> {
    return wrap(async () => {
      const table = TABLE_BY_ENTITY[entity];
      const sinceMs = sinceIso ? Date.parse(sinceIso) : Number.NaN;
      const sinceBound = Number.isFinite(sinceMs)
        ? new Date(sinceMs - SYNC_OVERLAP_MS).toISOString()
        : null;

      const collected: EntityRow[] = [];
      for (let from = 0; ; from += PAGE_SIZE) {
        let query = this.client
          .from(table)
          .select('*')
          .order('server_updated_at', { ascending: true })
          .order('id', { ascending: true })
          .range(from, from + PAGE_SIZE - 1);
        query = entity === 'profile' ? query.eq('id', this.userId) : query.eq('user_id', this.userId);
        if (sinceBound) query = query.gte('server_updated_at', sinceBound);

        const { data, error } = await query;
        if (error) throw toBackendError(error);
        const rows = (data ?? []) as ServerRow[];
        for (const raw of rows) collected.push(fromServerRow(entity, raw));
        if (rows.length < PAGE_SIZE) break;
      }
      return collected;
    });
  }
}
