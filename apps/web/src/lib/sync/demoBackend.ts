import type { EntityName, EntityRow } from '@poketto/db';
import { SyncBackendError, type PushOutcome, type SyncBackend } from './types';

/**
 * In-memory "server" used only by Demo Mode (`VITE_ENABLE_DEMO=true`).
 * Mirrors the LWW semantics of the Supabase backend: a snapshot is accepted
 * only when its updatedAt is strictly newer than the stored one.
 */
export class DemoBackend implements SyncBackend {
  private readonly store = new Map<string, EntityRow>();
  private readonly delayMs: number;

  constructor(options: { delayMs?: number } = {}) {
    this.delayMs = options.delayMs ?? 280;
  }

  private key(entity: EntityName, id: string): string {
    return `${entity}:${id}`;
  }

  private async wait(): Promise<void> {
    if (this.delayMs > 0) await new Promise((resolve) => setTimeout(resolve, this.delayMs));
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      throw new SyncBackendError('Tidak ada koneksi internet.', false);
    }
  }

  async push(entity: EntityName, row: EntityRow): Promise<PushOutcome> {
    await this.wait();
    const key = this.key(entity, row.id);
    const existing = this.store.get(key);
    if (existing && Date.parse(existing.updatedAt) >= Date.parse(row.updatedAt)) {
      return { applied: false, row: existing };
    }
    const stored = { ...row, serverUpdatedAt: new Date().toISOString() } as EntityRow;
    this.store.set(key, stored);
    return { applied: true, row: stored };
  }

  async pull(entity: EntityName, sinceIso: string | null): Promise<EntityRow[]> {
    await this.wait();
    const sinceMs = sinceIso ? Date.parse(sinceIso) : Number.NaN;
    const bound = Number.isFinite(sinceMs) ? sinceMs - 10_000 : -Infinity;
    return [...this.store.entries()]
      .filter(([key]) => key.startsWith(`${entity}:`))
      .map(([, row]) => row)
      .filter((row) => Date.parse(row.serverUpdatedAt ?? '') >= bound)
      .sort((a, b) => Date.parse(a.serverUpdatedAt ?? '') - Date.parse(b.serverUpdatedAt ?? ''));
  }
}
