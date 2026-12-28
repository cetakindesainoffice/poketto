import { useMemo } from 'react';
import {
  formatDayLabel,
  formatSignedIDR,
  formatTimeID,
  localDateKey,
  type CategoryRow,
  type TransactionRow,
} from '@poketto/db';
import { useOutbox } from '../hooks/useLedger';
import { outboxKey } from '../lib/localDb';
import { CategoryTile } from './CategoryIcon';

interface TransactionListProps {
  transactions: readonly TransactionRow[];
  categories: readonly CategoryRow[];
  timezone: string;
  onSelect: (transaction: TransactionRow) => void;
}

/** Day-grouped activity list; rows are tappable to edit/delete. */
export function TransactionList({ transactions, categories, timezone, onSelect }: TransactionListProps) {
  const outbox = useOutbox();
  const pendingByKey = useMemo(() => new Map(outbox.map((entry) => [entry.key, entry])), [outbox]);
  const categoryById = useMemo(() => new Map(categories.map((category) => [category.id, category])), [categories]);

  const groups = useMemo(() => {
    const sorted = transactions
      .slice()
      .sort(
        (a, b) =>
          Date.parse(b.occurredAt) - Date.parse(a.occurredAt) ||
          Date.parse(b.createdAt) - Date.parse(a.createdAt) ||
          a.id.localeCompare(b.id),
      );
    const result: Array<{ key: string; label: string; items: TransactionRow[] }> = [];
    for (const tx of sorted) {
      const key = localDateKey(tx.occurredAt, timezone);
      const last = result[result.length - 1];
      if (last && last.key === key) last.items.push(tx);
      else result.push({ key, label: formatDayLabel(tx.occurredAt, timezone), items: [tx] });
    }
    return result;
  }, [transactions, timezone]);

  if (transactions.length === 0) return null;

  return (
    <div className="space-y-4">
      {groups.map((group) => (
        <div key={group.key}>
          <h3 className="mb-1 px-1 text-[11px] font-semibold uppercase tracking-wide text-ink-3">
            {group.label}
          </h3>
          <ul className="divide-y divide-line/70">
            {group.items.map((tx) => {
              const category = categoryById.get(tx.categoryId);
              const categoryDeleted = !category || Boolean(category.deletedAt);
              const categoryName = category?.name ?? 'Kategori dihapus';
              const note = tx.note.trim();
              const title = note || categoryName;
              const subtitle = note
                ? `${categoryName}${categoryDeleted ? ' (dihapus)' : ''} · ${formatTimeID(tx.occurredAt, timezone)}`
                : `${categoryDeleted ? 'Kategori dihapus · ' : ''}${formatTimeID(tx.occurredAt, timezone)}`;
              const entry = pendingByKey.get(outboxKey('transaction', tx.id));
              const failed = Boolean(entry?.permanent);

              return (
                <li key={tx.id}>
                  <button
                    type="button"
                    onClick={() => onSelect(tx)}
                    className="flex min-h-[64px] w-full items-center gap-3 rounded-2xl px-1 py-2.5 text-left transition-colors hover:bg-card-soft/60 active:bg-card-soft"
                  >
                    <CategoryTile icon={category?.icon ?? 'tag'} type={tx.type} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[14px] font-semibold text-ink">{title}</span>
                      <span className="mt-0.5 block truncate text-xs text-ink-3">{subtitle}</span>
                    </span>
                    <span className="shrink-0 text-right">
                      <span
                        className={`block whitespace-nowrap text-[14px] font-semibold tabular-nums ${
                          tx.type === 'income' ? 'text-mint-text' : 'text-rose'
                        }`}
                      >
                        {formatSignedIDR(tx.amountIdr, tx.type)}
                      </span>
                      {entry ? (
                        <span
                          className={`mt-0.5 block text-[10px] font-semibold ${
                            failed ? 'text-rose' : 'text-pending-text'
                          }`}
                        >
                          {failed ? 'Gagal sinkron' : 'Belum tersinkron'}
                        </span>
                      ) : null}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </div>
  );
}
