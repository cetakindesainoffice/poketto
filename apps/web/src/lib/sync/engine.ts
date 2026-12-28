import { ENTITY_NAMES, type EntityName, type EntityRow } from '@poketto/db';
import {
  META_LAST_PULLED_AT,
  outboxKey,
  tableForEntity,
  type LocalDb,
  type OutboxRow,
} from '../localDb';
import { SyncBackendError, type PushOutcome, type SyncBackend } from './types';

export interface SyncResult {
  pushed: number;
  pulled: number;
  conflicts: number;
  skipped: number;
}

export interface SyncEngineOptions {
  now?: () => number;
  backoffBaseMs?: number;
  backoffMaxMs?: number;
}

/**
 * Push order:
 *   0 profile, 1 wallet, 2 active category, 3 active transaction,
 *   4 tombstones (deleted rows)
 * Active categories must exist before transactions that reference them, while
 * category tombstones must be sent *after* transactions: a transaction created
 * offline referencing a category that is then deleted offline must be inserted
 * while the category is still active on the server.
 */
function pushPriority(row: EntityRow): number {
  if ('deletedAt' in row && row.deletedAt) return 4;
  switch (true) {
    case 'displayName' in row:
      return 0;
    case 'openingBalanceIdr' in row:
      return 1;
    case 'isSystem' in row:
      return 2;
    default:
      return 3;
  }
}

function maxIso(a: string | null, b: string | null): string | null {
  if (!a) return b;
  if (!b) return a;
  return Date.parse(a) >= Date.parse(b) ? a : b;
}

export class SyncEngine {
  private inFlight: Promise<SyncResult> | null = null;
  private readonly now: () => number;
  private readonly backoffBaseMs: number;
  private readonly backoffMaxMs: number;

  constructor(
    private readonly db: LocalDb,
    private readonly backend: SyncBackend,
    options: SyncEngineOptions = {},
  ) {
    this.now = options.now ?? (() => Date.now());
    this.backoffBaseMs = options.backoffBaseMs ?? 2_000;
    this.backoffMaxMs = options.backoffMaxMs ?? 60_000;
  }

  /** Single-flight: concurrent callers share the same in-flight sync. */
  sync(): Promise<SyncResult> {
    if (this.inFlight) return this.inFlight;
    const run = this.run().finally(() => {
      this.inFlight = null;
    });
    this.inFlight = run;
    return run;
  }

  /** Clears permanent/transient errors so the next sync attempts every queued row again. */
  async retryFailed(): Promise<void> {
    await this.db.outbox.toCollection().modify((entry) => {
      entry.retryCount = 0;
      entry.lastError = null;
      entry.permanent = false;
      entry.nextRetryAt = null;
    });
  }

  /**
   * Clears transient backoff so queued rows are attempted immediately
   * (used when connectivity returns or the app becomes visible again).
   * Permanent errors are left untouched until the user retries explicitly.
   */
  async wake(): Promise<void> {
    await this.db.outbox.toCollection().modify((entry) => {
      if (!entry.permanent) entry.nextRetryAt = null;
    });
  }

  private async run(): Promise<SyncResult> {
    const result: SyncResult = { pushed: 0, pulled: 0, conflicts: 0, skipped: 0 };
    await this.pushOutbox(result);
    await this.pullChanges(result);
    return result;
  }

  // -------------------------------------------------------------------------
  // Push
  // -------------------------------------------------------------------------

  private async pushOutbox(result: SyncResult): Promise<void> {
    const entries = await this.db.outbox.toArray();
    const items: Array<{ entry: OutboxRow; row: EntityRow }> = [];

    for (const entry of entries) {
      const row = (await tableForEntity(this.db, entry.entity).get(entry.entityId)) as
        | EntityRow
        | undefined;
      if (!row) {
        // Entity vanished locally without an outbox entry update: drop the stale queue item.
        await this.db.outbox.delete(entry.key);
        continue;
      }
      items.push({ entry, row });
    }

    items.sort(
      (a, b) => pushPriority(a.row) - pushPriority(b.row) || a.entry.queuedAt - b.entry.queuedAt,
    );

    for (const { entry, row } of items) {
      if (entry.permanent) continue;
      if (entry.nextRetryAt && entry.nextRetryAt > this.now()) {
        result.skipped += 1;
        continue;
      }

      const pushedUpdatedAt = row.updatedAt;
      try {
        const outcome = await this.backend.push(entry.entity, row);
        await this.applyPushOutcome(entry.entity, entry.entityId, pushedUpdatedAt, outcome);
        if (outcome.applied) result.pushed += 1;
        else result.conflicts += 1;
      } catch (error) {
        const backendError =
          error instanceof SyncBackendError
            ? error
            : new SyncBackendError(
                error instanceof Error ? error.message : String(error),
                false,
              );

        const currentEntry = await this.db.outbox.get(entry.key);
        // A newer local edit superseded the snapshot that failed: ignore this stale error.
        if (!currentEntry || currentEntry.queuedUpdatedAt !== pushedUpdatedAt) continue;

        const retryCount = currentEntry.retryCount + 1;
        if (backendError.permanent) {
          await this.db.outbox.update(entry.key, {
            retryCount,
            lastError: backendError.message,
            permanent: true,
            nextRetryAt: null,
          });
          continue;
        }

        const delay = Math.min(
          this.backoffMaxMs,
          this.backoffBaseMs * 2 ** Math.min(retryCount - 1, 6),
        );
        await this.db.outbox.update(entry.key, {
          retryCount,
          lastError: backendError.message,
          permanent: false,
          nextRetryAt: this.now() + delay,
        });
        throw backendError;
      }
    }
  }

  private async applyPushOutcome(
    entity: EntityName,
    id: string,
    pushedUpdatedAt: string,
    outcome: PushOutcome,
  ): Promise<void> {
    const table = tableForEntity(this.db, entity);
    const key = outboxKey(entity, id);

    await this.db.transaction('rw', table, this.db.outbox, async () => {
      const current = (await table.get(id)) as EntityRow | undefined;
      const entry = await this.db.outbox.get(key);

      // Only clear the queue entry if it still describes the snapshot we just pushed.
      if (entry && entry.queuedUpdatedAt === pushedUpdatedAt) {
        await this.db.outbox.delete(key);
      }

      // A newer local edit happened while the request was in flight: leave it queued.
      if (!current || current.updatedAt !== pushedUpdatedAt) return;

      if (outcome.applied) {
        await table.update(id, {
          serverUpdatedAt: outcome.row.serverUpdatedAt ?? new Date(this.now()).toISOString(),
        });
        return;
      }

      // Last-write-wins: the server has a newer (or equal) version, so it wins.
      await table.put(outcome.row);
    });
  }

  // -------------------------------------------------------------------------
  // Pull
  // -------------------------------------------------------------------------

  private async pullChanges(result: SyncResult): Promise<void> {
    const meta = await this.db.meta.get(META_LAST_PULLED_AT);
    const since = meta?.value ?? null;
    let cursor = since;

    for (const entity of ENTITY_NAMES) {
      const remoteRows = await this.backend.pull(entity, since);
      for (const remote of remoteRows) {
        const applied = await this.mergeRemote(entity, remote);
        if (applied === 'remote') result.pulled += 1;
        if (applied === 'conflict') result.conflicts += 1;
        cursor = maxIso(cursor, remote.serverUpdatedAt ?? null);
      }
    }

    if (cursor && cursor !== since) {
      await this.db.meta.put({ key: META_LAST_PULLED_AT, value: cursor });
    }
  }

  private async mergeRemote(
    entity: EntityName,
    remote: EntityRow,
  ): Promise<'remote' | 'kept-local' | 'conflict' | 'ignored'> {
    const table = tableForEntity(this.db, entity);
    const key = outboxKey(entity, remote.id);

    return this.db.transaction('rw', table, this.db.outbox, async () => {
      const local = (await table.get(remote.id)) as EntityRow | undefined;
      const pending = await this.db.outbox.get(key);

      if (pending) {
        // Both sides changed. LWW by client `updatedAt`; on a tie the server row wins.
        if (!local || Date.parse(remote.updatedAt) >= Date.parse(local.updatedAt)) {
          await table.put(remote);
          await this.db.outbox.delete(key);
          return 'conflict';
        }
        return 'kept-local';
      }

      const remoteServer = remote.serverUpdatedAt ? Date.parse(remote.serverUpdatedAt) : Infinity;
      const localServer = local?.serverUpdatedAt ? Date.parse(local.serverUpdatedAt) : -Infinity;
      if (!local || remoteServer >= localServer) {
        await table.put(remote);
        return 'remote';
      }
      return 'ignored';
    });
  }
}
