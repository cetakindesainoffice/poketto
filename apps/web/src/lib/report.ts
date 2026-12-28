import {
  computeBalance,
  formatDateID,
  formatDateTimeID,
  formatSignedIDR,
  formatTimeID,
  type CategoryRow,
  type ProfileRow,
  type TransactionRow,
  type TxType,
  type WalletRow,
} from '@poketto/db';

export interface ExportBundle {
  profile: ProfileRow | undefined;
  wallet: WalletRow | undefined;
  categories: readonly CategoryRow[];
  transactions: readonly TransactionRow[];
}

export interface ReportTransaction {
  id: string;
  dateLabel: string;
  timeLabel: string;
  type: TxType;
  typeLabel: string;
  categoryName: string;
  note: string;
  /** Positive absolute amount in IDR. */
  amountIdr: number;
  /** e.g. `+Rp50.000` / `-Rp25.000`. */
  signedAmountLabel: string;
}

export interface ReportCategoryRow {
  name: string;
  count: number;
  total: number;
  /** Fraction of the grand total (0..1). */
  share: number;
}

export interface ReportData {
  generatedAt: number;
  generatedAtLabel: string;
  timezone: string;
  profileName: string;
  walletName: string;
  /** Date span covered by active transactions, e.g. `1 Des 2026 – 28 Des 2026`. */
  coverageLabel: string;
  openingBalanceIdr: number;
  currentBalanceIdr: number;
  transactionCount: number;
  incomeTotalIdr: number;
  expenseTotalIdr: number;
  netTotalIdr: number;
  incomeByCategory: ReportCategoryRow[];
  expenseByCategory: ReportCategoryRow[];
  transactions: ReportTransaction[];
}

export const DELETED_CATEGORY_LABEL = 'Kategori dihapus';

/** Chronological order with deterministic tie-breakers (time, creation time, id). */
export function sortTransactionsForReport(
  transactions: readonly TransactionRow[],
): TransactionRow[] {
  return transactions
    .filter((tx) => !tx.deletedAt)
    .slice()
    .sort(
      (a, b) =>
        Date.parse(a.occurredAt) - Date.parse(b.occurredAt) ||
        Date.parse(a.createdAt) - Date.parse(b.createdAt) ||
        a.id.localeCompare(b.id),
    );
}

function buildCategoryBreakdown(
  transactions: readonly ReportTransaction[],
  type: TxType,
): ReportCategoryRow[] {
  const totals = new Map<string, { name: string; count: number; total: number }>();
  let grandTotal = 0;

  for (const tx of transactions) {
    if (tx.type !== type) continue;
    const entry = totals.get(tx.categoryName);
    if (entry) {
      entry.count += 1;
      entry.total += tx.amountIdr;
    } else {
      totals.set(tx.categoryName, { name: tx.categoryName, count: 1, total: tx.amountIdr });
    }
    grandTotal += tx.amountIdr;
  }

  return [...totals.values()]
    .map((entry) => ({
      name: entry.name,
      count: entry.count,
      total: entry.total,
      share: grandTotal > 0 ? entry.total / grandTotal : 0,
    }))
    .sort((a, b) => b.total - a.total || a.name.localeCompare(b.name, 'id-ID'));
}

/** Percentage for report cells, e.g. `42,5%` (clamped to 0..100%). */
export function formatPercentID(value: number, fractionDigits = 1): string {
  const clamped = Math.max(0, Math.min(1, Number.isFinite(value) ? value : 0));
  return `${new Intl.NumberFormat('id-ID', { maximumFractionDigits: fractionDigits }).format(
    clamped * 100,
  )}%`;
}

/**
 * Builds the report model shared by the Excel and PDF exports from active
 * transactions only. Future-dated transactions are included and also count
 * toward the current balance, matching the ledger rules.
 */
export function buildReportData(
  bundle: ExportBundle,
  timezone: string,
  generatedAt: number = Date.now(),
): ReportData {
  const categoryName = new Map(bundle.categories.map((category) => [category.id, category.name]));
  const sorted = sortTransactionsForReport(bundle.transactions);

  const transactions: ReportTransaction[] = sorted.map((tx) => {
    const typeLabel = tx.type === 'income' ? 'Pemasukan' : 'Pengeluaran';
    return {
      id: tx.id,
      dateLabel: formatDateID(tx.occurredAt, timezone, 'medium'),
      timeLabel: formatTimeID(tx.occurredAt, timezone),
      type: tx.type,
      typeLabel,
      categoryName: categoryName.get(tx.categoryId) ?? DELETED_CATEGORY_LABEL,
      note: tx.note ?? '',
      amountIdr: tx.amountIdr,
      signedAmountLabel: formatSignedIDR(tx.amountIdr, tx.type),
    };
  });

  let incomeTotalIdr = 0;
  let expenseTotalIdr = 0;
  for (const tx of transactions) {
    if (tx.type === 'income') incomeTotalIdr += tx.amountIdr;
    else expenseTotalIdr += tx.amountIdr;
  }

  const openingBalanceIdr = bundle.wallet?.openingBalanceIdr ?? 0;
  const currentBalanceIdr = computeBalance(openingBalanceIdr, sorted);

  let coverageLabel = 'Belum ada transaksi';
  if (sorted.length > 0) {
    const first = formatDateID(sorted[0]!.occurredAt, timezone, 'medium');
    const last = formatDateID(sorted[sorted.length - 1]!.occurredAt, timezone, 'medium');
    coverageLabel = first === last ? first : `${first} – ${last}`;
  }

  return {
    generatedAt,
    generatedAtLabel: formatDateTimeID(generatedAt, timezone),
    timezone,
    profileName: bundle.profile?.displayName?.trim() || 'Pengguna Poketto',
    walletName: bundle.wallet?.name?.trim() || 'Saldo Utama',
    coverageLabel,
    openingBalanceIdr,
    currentBalanceIdr,
    transactionCount: transactions.length,
    incomeTotalIdr,
    expenseTotalIdr,
    netTotalIdr: incomeTotalIdr - expenseTotalIdr,
    incomeByCategory: buildCategoryBreakdown(transactions, 'income'),
    expenseByCategory: buildCategoryBreakdown(transactions, 'expense'),
    transactions,
  };
}
