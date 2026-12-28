import type { EntityName, EntityRow } from '@poketto/db';

export interface PushOutcome {
  /** true when the server accepted this snapshot (insert or newer update). */
  applied: boolean;
  /** Authoritative server row after the push (the accepted row or the winning row). */
  row: EntityRow;
}

/**
 * Transport boundary between the sync engine and a backend (Supabase or the
 * in-memory demo backend). The engine only depends on this interface, which
 * keeps offline/conflict behaviour unit-testable without a real network.
 */
export interface SyncBackend {
  push(entity: EntityName, row: EntityRow): Promise<PushOutcome>;
  pull(entity: EntityName, sinceIso: string | null): Promise<EntityRow[]>;
}

export class SyncBackendError extends Error {
  readonly permanent: boolean;

  constructor(message: string, permanent: boolean) {
    super(message);
    this.name = 'SyncBackendError';
    this.permanent = permanent;
  }
}
