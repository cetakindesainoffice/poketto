import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { seedDemoDb } from '../lib/demo';
import { getUserDb, type LocalDb, type OutboxRow } from '../lib/localDb';
import { getSupabase } from '../lib/supabase';
import { DemoBackend } from '../lib/sync/demoBackend';
import { SyncEngine } from '../lib/sync/engine';
import { SupabaseBackend } from '../lib/sync/supabaseBackend';
import type { SyncBackend } from '../lib/sync/types';
import type { AuthUser } from './AuthProvider';

export type SyncStatus = 'synced' | 'pending' | 'error';

type SyncMode = 'normal' | 'force' | 'wake';

export interface SyncInfo {
  status: SyncStatus;
  syncing: boolean;
  online: boolean;
  pendingCount: number;
  errorCount: number;
  lastSyncedAt: number | null;
  lastSyncError: string | null;
}

interface DataContextValue {
  db: LocalDb;
  user: AuthUser;
  isDemo: boolean;
  sync: SyncInfo;
  /** Manual retry: clears errors/backoff and syncs everything now. */
  syncNow: () => Promise<void>;
}

const DataContext = createContext<DataContextValue | null>(null);

const POLL_INTERVAL_MS = 5_000;
const DEBOUNCE_PUSH_MS = 500;

export function DataProvider({ user, isDemo, children }: { user: AuthUser; isDemo: boolean; children: ReactNode }) {
  const db = useMemo(() => getUserDb(user.id), [user.id]);

  const demoBackend = useMemo(() => (isDemo ? new DemoBackend() : null), [isDemo, user.id]);
  const backend = useMemo<SyncBackend>(
    () => demoBackend ?? new SupabaseBackend(getSupabase(), user.id),
    [demoBackend, user.id],
  );
  const engine = useMemo(() => new SyncEngine(db, backend), [db, backend]);

  const [ready, setReady] = useState(!isDemo);
  const [syncing, setSyncing] = useState(false);
  const [online, setOnline] = useState(() => (typeof navigator === 'undefined' ? true : navigator.onLine));
  const [lastSyncedAt, setLastSyncedAt] = useState<number | null>(null);
  const [lastSyncError, setLastSyncError] = useState<string | null>(null);

  const syncingRef = useRef(false);
  const rerunRef = useRef(false);
  const engineRef = useRef(engine);
  engineRef.current = engine;

  const outboxRows: OutboxRow[] = useLiveQuery(
    () => db.outbox.toArray(),
    [db],
    [] as OutboxRow[],
  );
  const outboxRef = useRef(outboxRows);
  outboxRef.current = outboxRows;

  const runSyncRef = useRef<(mode: SyncMode) => Promise<void>>(async () => undefined);

  const runSync = useCallback(async (mode: SyncMode) => {
    if (syncingRef.current) {
      // A local change or reconnect arrived mid-sync: run once more when this pass ends.
      rerunRef.current = true;
      return;
    }
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      setOnline(false);
      return;
    }
    syncingRef.current = true;
    setSyncing(true);
    try {
      if (mode === 'force') await engineRef.current.retryFailed();
      else if (mode === 'wake') await engineRef.current.wake();
      await engineRef.current.sync();
      setLastSyncedAt(Date.now());
      setLastSyncError(null);
    } catch (error) {
      setLastSyncError(error instanceof Error ? error.message : 'Sinkronisasi gagal.');
    } finally {
      syncingRef.current = false;
      setSyncing(false);
      if (rerunRef.current) {
        rerunRef.current = false;
        window.setTimeout(() => void runSyncRef.current('normal'), 0);
      }
    }
  }, []);
  runSyncRef.current = runSync;

  // Initial load: seed demo account (if needed), then run the first sync.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (isDemo) {
        try {
          await seedDemoDb(db);
        } catch (error) {
          if (!cancelled) {
            setLastSyncError(error instanceof Error ? error.message : 'Gagal menyiapkan mode demo.');
          }
        }
        if (cancelled) return;
        setReady(true);
      }
      await runSync('normal');
    })();
    return () => {
      cancelled = true;
    };
  }, [db, isDemo, runSync]);

  // Connectivity changes.
  useEffect(() => {
    const handleOnline = () => {
      setOnline(true);
      void runSync('wake');
    };
    const handleOffline = () => setOnline(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [runSync]);

  // Returning to the app (tab focus / Capacitor foreground) triggers a wake sync.
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState !== 'visible') return;
      const isOnline = navigator.onLine;
      setOnline(isOnline);
      if (isOnline) void runSync('wake');
    };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', onVisible);
    return () => {
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', onVisible);
    };
  }, [runSync]);

  // Auto-push shortly after a local change (debounced, coalesced edits included).
  const actionableSignature = outboxRows
    .filter((entry) => !entry.permanent)
    .map((entry) => `${entry.key}@${entry.queuedUpdatedAt}`)
    .join('|');

  useEffect(() => {
    if (!ready || !online || !actionableSignature) return;
    const timer = window.setTimeout(() => {
      void runSync('normal');
    }, DEBOUNCE_PUSH_MS);
    return () => window.clearTimeout(timer);
  }, [actionableSignature, online, ready, runSync]);

  // Periodic retry for entries whose backoff has elapsed.
  useEffect(() => {
    const timer = window.setInterval(() => {
      if (!ready || !navigator.onLine) return;
      const now = Date.now();
      const due = outboxRef.current.some(
        (entry) => !entry.permanent && (!entry.nextRetryAt || entry.nextRetryAt <= now),
      );
      if (due) void runSync('normal');
    }, POLL_INTERVAL_MS);
    return () => window.clearInterval(timer);
  }, [ready, runSync]);

  const syncNow = useCallback(async () => {
    await runSync('force');
  }, [runSync]);

  const errorCount = outboxRows.filter((entry) => entry.permanent).length;
  const pendingCount = outboxRows.length;
  const status: SyncStatus = errorCount > 0 ? 'error' : pendingCount > 0 ? 'pending' : 'synced';

  const value = useMemo<DataContextValue>(
    () => ({
      db,
      user,
      isDemo,
      sync: { status, syncing, online, pendingCount, errorCount, lastSyncedAt, lastSyncError },
      syncNow,
    }),
    [db, user, isDemo, status, syncing, online, pendingCount, errorCount, lastSyncedAt, lastSyncError, syncNow],
  );

  if (!ready) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-canvas text-sm text-ink-3">
        Menyiapkan data lokal…
      </div>
    );
  }

  return <DataContext.Provider value={value}>{children}</DataContext.Provider>;
}

// eslint-disable-next-line react-refresh/only-export-components
export function useData(): DataContextValue {
  const context = useContext(DataContext);
  if (!context) throw new Error('useData harus dipakai di dalam DataProvider.');
  return context;
}
