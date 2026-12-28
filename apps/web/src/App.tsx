import { useEffect, useState } from 'react';
import type { TransactionRow, TxType } from '@poketto/db';
import { Wallet } from 'lucide-react';
import { BalanceSheet, type BalanceMode } from './components/BalanceSheet';
import { BottomDock, type TabKey } from './components/BottomDock';
import { SyncBanner } from './components/SyncBanner';
import { TransactionSheet } from './components/TransactionSheet';
import { AccountScreen } from './screens/AccountScreen';
import { AuthScreen } from './screens/AuthScreen';
import { CategoriesScreen } from './screens/CategoriesScreen';
import { HomeScreen } from './screens/HomeScreen';
import { ReportScreen } from './screens/ReportScreen';
import { SetupScreen } from './screens/SetupScreen';
import { AuthProvider, useAuth } from './state/AuthProvider';
import { DataProvider } from './state/DataProvider';
import { ToastProvider } from './state/ToastProvider';

function SplashScreen() {
  return (
    <div className="relative flex min-h-dvh flex-col items-center justify-center overflow-hidden">
      <div className="ambient-backdrop pointer-events-none absolute inset-0" aria-hidden />
      <div className="relative flex flex-col items-center">
        <span className="grid size-14 place-items-center rounded-[20px] bg-plum text-white shadow-fab">
          <Wallet className="size-7" aria-hidden />
        </span>
        <p className="mt-3 text-lg font-bold tracking-tight text-plum">Poketto</p>
        <p className="mt-1 text-[13px] text-ink-2">Memuat…</p>
      </div>
    </div>
  );
}

function AppShell() {
  const [tab, setTab] = useState<TabKey>('home');

  const [txOpen, setTxOpen] = useState(false);
  const [txInitial, setTxInitial] = useState<TransactionRow | null>(null);
  const [txType, setTxType] = useState<TxType>('expense');

  const [balanceOpen, setBalanceOpen] = useState(false);
  const [balanceMode, setBalanceMode] = useState<BalanceMode>('adjust');

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, [tab]);

  const navigate = (next: TabKey) => setTab(next);

  const openAdd = (type: TxType) => {
    setTxInitial(null);
    setTxType(type);
    setTxOpen(true);
  };

  const openEdit = (transaction: TransactionRow) => {
    setTxInitial(transaction);
    setTxType(transaction.type);
    setTxOpen(true);
  };

  const openBalance = (mode: BalanceMode) => {
    setBalanceMode(mode);
    setBalanceOpen(true);
  };

  return (
    <div className="relative min-h-dvh">
      <div className="ambient-backdrop pointer-events-none absolute inset-x-0 top-0 h-[380px]" aria-hidden />
      <div className="relative mx-auto w-full max-w-5xl px-4 pb-36 pt-[calc(env(safe-area-inset-top)+14px)] sm:px-6">
        <SyncBanner />
        <main>
          {tab === 'home' ? (
            <HomeScreen onNavigate={navigate} onAdd={openAdd} onEdit={openEdit} onAdjust={openBalance} />
          ) : null}
          {tab === 'report' ? <ReportScreen onEdit={openEdit} onAdd={() => openAdd('expense')} /> : null}
          {tab === 'categories' ? <CategoriesScreen /> : null}
          {tab === 'account' ? <AccountScreen /> : null}
        </main>
      </div>

      <BottomDock active={tab} onNavigate={navigate} onAdd={() => openAdd('expense')} />

      <TransactionSheet
        open={txOpen}
        onClose={() => setTxOpen(false)}
        initial={txInitial}
        defaultType={txType}
      />
      <BalanceSheet open={balanceOpen} onClose={() => setBalanceOpen(false)} mode={balanceMode} />
    </div>
  );
}

function AppGate() {
  const { status, user, isDemo, signingOut, configOk, demoEnabled } = useAuth();

  // While signing out, unmount the authenticated tree first so the local
  // database can be closed or deleted without any live query still attached.
  if (status === 'loading' || signingOut) return <SplashScreen />;
  if (!configOk && !demoEnabled) return <SetupScreen />;
  if (!user) return <AuthScreen />;

  return (
    <DataProvider key={`${user.id}:${isDemo ? 'demo' : 'live'}`} user={user} isDemo={isDemo}>
      <AppShell />
    </DataProvider>
  );
}

export default function App() {
  return (
    <ToastProvider>
      <AuthProvider>
        <AppGate />
      </AuthProvider>
    </ToastProvider>
  );
}
