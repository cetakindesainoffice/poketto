import {
  formatDateID,
  formatTimeID,
  type CategoryRow,
  type ProfileRow,
  type TransactionRow,
  type WalletRow,
} from '@poketto/db';

/**
 * Protects CSV cells from spreadsheet formula injection while keeping plain
 * text readable. Applied to all free-text cells (never to numeric amounts).
 */
export function csvSafeText(value: string): string {
  const text = value.replace(/\r\n?/g, '\n');
  return /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
}

function csvCell(value: string): string {
  if (/[;"\n]/.test(value)) return `"${value.replace(/"/g, '""')}"`;
  return value;
}

/**
 * CSV export for spreadsheet apps (Excel id-ID uses `;` as separator).
 * Includes UTF-8 BOM so Indonesian characters render correctly.
 */
export function buildTransactionsCSV(
  transactions: readonly TransactionRow[],
  categories: readonly CategoryRow[],
  timezone: string,
): string {
  const categoryName = new Map(categories.map((category) => [category.id, category.name]));
  const rows = transactions
    .filter((tx) => !tx.deletedAt)
    .slice()
    .sort(
      (a, b) =>
        Date.parse(a.occurredAt) - Date.parse(b.occurredAt) ||
        Date.parse(a.createdAt) - Date.parse(b.createdAt) ||
        a.id.localeCompare(b.id),
    );

  const lines = ['Tanggal;Waktu;Tipe;Kategori;Catatan;Nominal (IDR)'];
  for (const tx of rows) {
    const cells = [
      formatDateID(tx.occurredAt, timezone, 'medium'),
      formatTimeID(tx.occurredAt, timezone),
      tx.type === 'income' ? 'Pemasukan' : 'Pengeluaran',
      csvSafeText(categoryName.get(tx.categoryId) ?? 'Kategori dihapus'),
      csvSafeText(tx.note ?? ''),
      String(tx.amountIdr),
    ];
    lines.push(cells.map(csvCell).join(';'));
  }
  return `\uFEFF${lines.join('\r\n')}\r\n`;
}

export interface ExportBundle {
  profile: ProfileRow | undefined;
  wallet: WalletRow | undefined;
  categories: readonly CategoryRow[];
  transactions: readonly TransactionRow[];
}

export function buildExportJSON(bundle: ExportBundle): string {
  return JSON.stringify(
    {
      app: 'Poketto',
      schemaVersion: 1,
      exportedAt: new Date().toISOString(),
      profile: bundle.profile ?? null,
      wallet: bundle.wallet ?? null,
      categories: bundle.categories,
      transactions: bundle.transactions,
    },
    null,
    2,
  );
}
