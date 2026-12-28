import Dexie, { type Table } from 'dexie';
import type {
  CategoryRow,
  EntityName,
  ProfileRow,
  TransactionRow,
  WalletRow,
} from '@poketto/db';

/**
 * Local outbox entry. One row per (entity, id): repeated edits while offline
 * are coalesced into the latest snapshot of the entity table.
 */
export interface OutboxRow {
  /** `${entity}:${entityId}` */
  key: string;
  entity: EntityName;
  entityId: string;
  /** `updatedAt` of the local snapshot that must be pushed. */
  queuedUpdatedAt: string;
  /** Enqueue time (ms) for stable FIFO ordering; preserved when coalescing. */
  queuedAt: number;
  retryCount: number;
  lastError?: string | null;
  /** Permanent (non-retryable) error; requires user action or manual retry. */
  permanent?: boolean;
  /** Transient failure backoff (epoch ms). */
  nextRetryAt?: number | null;
}

export interface MetaRow {
  key: string;
  value: string;
}

export class LocalDb extends Dexie {
  profile!: Table<ProfileRow, string>;
  wallets!: Table<WalletRow, string>;
  categories!: Table<CategoryRow, string>;
  transactions!: Table<TransactionRow, string>;
  outbox!: Table<OutboxRow, string>;
  meta!: Table<MetaRow, string>;

  constructor(name: string) {
    super(name);
    this.version(1).stores({
      profile: 'id',
      wallets: 'id',
      categories: 'id, name, type',
      transactions: 'id, occurredAt, categoryId, type',
      outbox: 'key, entity, queuedAt',
      meta: 'key',
    });
  }
}

export function dbNameFor(userId: string): string {
  return `poketto_u_${userId}`;
}

const openDbs = new Map<string, LocalDb>();

/** Local database is scoped per user id so accounts on a shared device never mix. */
export function getUserDb(userId: string): LocalDb {
  const name = dbNameFor(userId);
  let db = openDbs.get(name);
  if (!db) {
    db = new LocalDb(name);
    openDbs.set(name, db);
  }
  return db;
}

export async function closeUserDb(userId: string): Promise<void> {
  const name = dbNameFor(userId);
  const db = openDbs.get(name);
  openDbs.delete(name);
  if (db) {
    db.close();
  }
}

/** Closes and permanently removes the local database (logout / account deletion). */
export async function deleteUserDb(userId: string): Promise<void> {
  const name = dbNameFor(userId);
  const db = openDbs.get(name);
  openDbs.delete(name);
  if (db) {
    db.close();
  }
  await Dexie.delete(name);
}

export function outboxKey(entity: EntityName, id: string): string {
  return `${entity}:${id}`;
}

export function tableForEntity(db: LocalDb, entity: EntityName): Table<unknown, string> {
  switch (entity) {
    case 'profile':
      return db.profile;
    case 'wallet':
      return db.wallets;
    case 'category':
      return db.categories;
    case 'transaction':
      return db.transactions;
  }
}

/** Meta keys stored in the local `meta` table. */
export const META_LAST_PULLED_AT = 'lastPulledAt';
