export type TxType = 'income' | 'expense';

export type PeriodKey = 'week' | 'month' | 'quarter' | 'year';

export type EntityName = 'profile' | 'wallet' | 'category' | 'transaction';

/**
 * Local rows (camelCase). Every synced row carries:
 * - `updatedAt`: client-authored logical timestamp used for last-write-wins.
 * - `serverUpdatedAt`: server clock, used only as an incremental pull cursor.
 */
export interface ProfileRow {
  id: string;
  displayName: string;
  currency: 'IDR';
  timezone: string;
  createdAt: string;
  updatedAt: string;
  serverUpdatedAt?: string | null;
}

export interface WalletRow {
  id: string;
  name: string;
  openingBalanceIdr: number;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
  serverUpdatedAt?: string | null;
}

export interface CategoryRow {
  id: string;
  name: string;
  type: TxType;
  icon: string;
  isSystem: boolean;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
  serverUpdatedAt?: string | null;
}

export interface TransactionRow {
  id: string;
  walletId: string;
  categoryId: string;
  type: TxType;
  amountIdr: number;
  note: string;
  occurredAt: string;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
  serverUpdatedAt?: string | null;
}

export type EntityRowMap = {
  profile: ProfileRow;
  wallet: WalletRow;
  category: CategoryRow;
  transaction: TransactionRow;
};

export type EntityRow = ProfileRow | WalletRow | CategoryRow | TransactionRow;

export interface TransactionInput {
  type: TxType;
  amountIdr: number;
  categoryId: string;
  note: string;
  occurredAt: string;
}

export interface CategoryInput {
  name: string;
  type: TxType;
  icon: string;
}

export interface ProfileInput {
  displayName: string;
  timezone: string;
}
