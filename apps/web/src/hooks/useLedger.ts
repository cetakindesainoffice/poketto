import { useMemo } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  computeBalance,
  DEFAULT_TIMEZONE,
  type CategoryRow,
  type ProfileRow,
  type TransactionRow,
  type WalletRow,
} from '@poketto/db';
import type { OutboxRow } from '../lib/localDb';
import { useData } from '../state/DataProvider';

export interface Ledger {
  profile: ProfileRow | undefined;
  wallet: WalletRow | undefined;
  categories: CategoryRow[];
  transactions: TransactionRow[];
  activeTransactions: TransactionRow[];
  activeCategories: CategoryRow[];
  timezone: string;
  balance: number;
}

/** Reactive snapshot of the local ledger (source of truth for the UI, works offline). */
export function useLedger(): Ledger {
  const { db } = useData();
  const profile = useLiveQuery(() => db.profile.toCollection().first(), [db]);
  const wallets = useLiveQuery(() => db.wallets.toArray(), [db], [] as WalletRow[]);
  const categories = useLiveQuery(() => db.categories.toArray(), [db], [] as CategoryRow[]);
  const transactions = useLiveQuery(() => db.transactions.toArray(), [db], [] as TransactionRow[]);

  return useMemo<Ledger>(() => {
    const wallet = wallets.find((w) => !w.deletedAt) ?? wallets[0];
    const activeTransactions = transactions.filter((tx) => !tx.deletedAt);
    const activeCategories = categories.filter((category) => !category.deletedAt);
    return {
      profile,
      wallet,
      categories,
      transactions,
      activeTransactions,
      activeCategories,
      timezone: profile?.timezone ?? DEFAULT_TIMEZONE,
      balance: computeBalance(wallet?.openingBalanceIdr ?? 0, transactions),
    };
  }, [categories, profile, transactions, wallets]);
}

export function useOutbox(): OutboxRow[] {
  const { db } = useData();
  return useLiveQuery(() => db.outbox.toArray(), [db], [] as OutboxRow[]);
}
