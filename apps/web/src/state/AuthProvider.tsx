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
import type { Session } from '@supabase/supabase-js';
import { DEMO_USER_ID, appConfig, isSupabaseConfigured } from '../lib/config';
import { closeUserDb, deleteUserDb } from '../lib/localDb';
import { getSupabase } from '../lib/supabase';

export interface AuthUser {
  id: string;
  email: string;
}

export interface SignOutOptions {
  /**
   * Keep the per-user local database instead of deleting it. Used when the
   * outbox still has unsynced changes so they can be pushed after re-login.
   */
  keepLocalData?: boolean;
}

type AuthStatus = 'loading' | 'signed-out' | 'signed-in';

interface AuthContextValue {
  status: AuthStatus;
  user: AuthUser | null;
  isDemo: boolean;
  /** True while the local database is being cleaned up after logout. */
  signingOut: boolean;
  configOk: boolean;
  demoEnabled: boolean;
  enterDemo: () => void;
  signOut: (options?: SignOutOptions) => Promise<void>;
}

const DEMO_FLAG = 'poketto_demo_active';
const AuthContext = createContext<AuthContextValue | null>(null);

function mapSessionUser(session: Session | null): AuthUser | null {
  if (!session?.user) return null;
  return { id: session.user.id, email: session.user.email ?? '' };
}

function readDemoFlag(): boolean {
  if (!appConfig.enableDemo) return false;
  try {
    return sessionStorage.getItem(DEMO_FLAG) === '1';
  } catch {
    return false;
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const configOk = useMemo(() => isSupabaseConfigured(), []);
  const [initializing, setInitializing] = useState(configOk);
  const [sessionUser, setSessionUser] = useState<AuthUser | null>(null);
  const [demoActive, setDemoActive] = useState(readDemoFlag);
  const [signingOut, setSigningOut] = useState(false);
  const signingOutRef = useRef(false);

  useEffect(() => {
    if (!isSupabaseConfigured()) return;
    let active = true;
    const supabase = getSupabase();

    supabase.auth
      .getSession()
      .then(({ data }) => {
        if (!active) return;
        setSessionUser(mapSessionUser(data.session));
        setInitializing(false);
      })
      .catch(() => {
        if (active) setInitializing(false);
      });

    const { data: subscription } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!active) return;
      setSessionUser(mapSessionUser(session));
      setInitializing(false);
    });

    return () => {
      active = false;
      subscription.subscription.unsubscribe();
    };
  }, []);

  const enterDemo = useCallback(() => {
    try {
      sessionStorage.setItem(DEMO_FLAG, '1');
    } catch {
      // sessionStorage can be unavailable in hardened WebViews; demo still works in memory.
    }
    setDemoActive(true);
  }, []);

  const signOut = useCallback(
    async (options?: SignOutOptions) => {
      if (signingOutRef.current) return;
      signingOutRef.current = true;
      setSigningOut(true);

      const wasDemo = demoActive;
      const userId = wasDemo ? DEMO_USER_ID : (sessionUser?.id ?? null);

      // AppGate replaces the authenticated tree with a splash screen while
      // `signingOut` is true, so DataProvider and its live queries unmount
      // before the local database is closed or deleted. The next session can
      // only start after cleanup finishes, which avoids closing a database
      // that a freshly mounted DataProvider is already using.
      await new Promise((resolve) => window.setTimeout(resolve, 60));

      if (userId) {
        try {
          if (options?.keepLocalData) await closeUserDb(userId);
          else await deleteUserDb(userId);
        } catch {
          if (options?.keepLocalData) await closeUserDb(userId).catch(() => undefined);
        }
      }

      try {
        if (wasDemo) {
          try {
            sessionStorage.removeItem(DEMO_FLAG);
          } catch {
            // ignore
          }
          setDemoActive(false);
        } else if (isSupabaseConfigured()) {
          try {
            // Local scope: logout must work offline and must not wait on the network.
            await getSupabase().auth.signOut({ scope: 'local' });
          } catch {
            // Even if the client call fails, clear the local session state.
          }
          setSessionUser(null);
        } else {
          setSessionUser(null);
        }
      } finally {
        signingOutRef.current = false;
        setSigningOut(false);
      }
    },
    [demoActive, sessionUser],
  );

  const value = useMemo<AuthContextValue>(() => {
    const isDemo = demoActive;
    const user: AuthUser | null = isDemo
      ? { id: DEMO_USER_ID, email: 'demo@lokal' }
      : sessionUser;
    const status: AuthStatus = initializing && !isDemo ? 'loading' : user ? 'signed-in' : 'signed-out';
    return {
      status,
      user,
      isDemo,
      signingOut,
      configOk,
      demoEnabled: appConfig.enableDemo,
      enterDemo,
      signOut,
    };
  }, [configOk, demoActive, enterDemo, initializing, sessionUser, signOut, signingOut]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

// eslint-disable-next-line react-refresh/only-export-components
export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth harus dipakai di dalam AuthProvider.');
  return context;
}
