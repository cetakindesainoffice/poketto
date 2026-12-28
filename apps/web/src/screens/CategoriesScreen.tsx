import { useMemo, useState } from 'react';
import { ChevronRight, Info, Lock, Plus } from 'lucide-react';
import type { CategoryRow, TxType } from '@poketto/db';
import { CategorySheet } from '../components/CategorySheet';
import { CategoryTile } from '../components/CategoryIcon';
import { PageHeader } from '../components/PageHeader';
import { Button } from '../components/ui/Button';
import { SegmentedControl } from '../components/ui/Field';
import { useLedger } from '../hooks/useLedger';

const TYPE_OPTIONS: ReadonlyArray<{ value: TxType; label: string }> = [
  { value: 'expense', label: 'Pengeluaran' },
  { value: 'income', label: 'Pemasukan' },
];

export function CategoriesScreen() {
  const { activeCategories, activeTransactions } = useLedger();
  const [type, setType] = useState<TxType>('expense');
  const [sheetOpen, setSheetOpen] = useState(false);
  const [editing, setEditing] = useState<CategoryRow | null>(null);

  const usageByCategory = useMemo(() => {
    const counts = new Map<string, number>();
    for (const tx of activeTransactions) {
      counts.set(tx.categoryId, (counts.get(tx.categoryId) ?? 0) + 1);
    }
    return counts;
  }, [activeTransactions]);

  const customCategories = useMemo(
    () =>
      activeCategories
        .filter((category) => category.type === type && !category.isSystem)
        .sort((a, b) => a.name.localeCompare(b.name, 'id-ID')),
    [activeCategories, type],
  );
  const systemCategories = useMemo(
    () => activeCategories.filter((category) => category.isSystem),
    [activeCategories],
  );

  const openCreate = () => {
    setEditing(null);
    setSheetOpen(true);
  };

  const openEdit = (category: CategoryRow) => {
    if (category.isSystem) return;
    setEditing(category);
    setSheetOpen(true);
  };

  return (
    <div>
      <PageHeader
        title="Kategori"
        subtitle="Kelola kategori pemasukan dan pengeluaran."
        action={
          <Button size="sm" icon={<Plus className="size-4" aria-hidden />} onClick={openCreate}>
            Baru
          </Button>
        }
      />

      <div className="space-y-4 lg:grid lg:grid-cols-[1.15fr_0.85fr] lg:items-start lg:gap-6 lg:space-y-0">
        <section className="rounded-card bg-card p-5 shadow-card">
          <SegmentedControl
            options={TYPE_OPTIONS}
            value={type}
            onChange={setType}
            ariaLabel="Tipe kategori"
          />
          <p className="mt-3 px-1 text-xs text-ink-3">
            {customCategories.length} kategori {type === 'expense' ? 'pengeluaran' : 'pemasukan'}
          </p>

          {customCategories.length === 0 ? (
            <div className="mt-3 flex flex-col items-center gap-3 rounded-2xl bg-card-soft/60 px-4 py-8 text-center">
              <p className="text-[13px] leading-relaxed text-ink-2">
                Belum ada kategori {type === 'expense' ? 'pengeluaran' : 'pemasukan'}. Tambahkan kategori agar
                transaksi lebih mudah dikelompokkan.
              </p>
              <Button size="sm" variant="secondary" icon={<Plus className="size-4" aria-hidden />} onClick={openCreate}>
                Tambah kategori
              </Button>
            </div>
          ) : (
            <ul className="mt-2 divide-y divide-line/70">
              {customCategories.map((category) => {
                const used = usageByCategory.get(category.id) ?? 0;
                return (
                  <li key={category.id}>
                    <button
                      type="button"
                      onClick={() => openEdit(category)}
                      className="flex min-h-[64px] w-full items-center gap-3 rounded-2xl px-1 py-2.5 text-left transition-colors hover:bg-card-soft/60 active:bg-card-soft"
                    >
                      <CategoryTile icon={category.icon} type={category.type} />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[14px] font-semibold text-ink">{category.name}</span>
                        <span className="mt-0.5 block text-xs text-ink-3">
                          {used > 0 ? `Dipakai ${used} transaksi aktif` : 'Belum dipakai transaksi'}
                        </span>
                      </span>
                      <ChevronRight className="size-4 shrink-0 text-ink-3" aria-hidden />
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <div className="space-y-4">
          <section className="rounded-card bg-card p-5 shadow-card">
            <h2 className="text-base font-semibold text-ink">Kategori Sistem</h2>
            <p className="mt-0.5 text-xs text-ink-3">
              Digunakan otomatis oleh fitur “Sesuaikan Saldo” dan tidak dapat diubah atau dihapus.
            </p>
            <ul className="mt-3 space-y-2">
              {systemCategories.length === 0 ? (
                <li className="rounded-2xl bg-card-soft/60 px-3.5 py-3 text-[13px] text-ink-2">
                  Kategori sistem belum tersedia. Coba sinkronkan ulang.
                </li>
              ) : (
                systemCategories.map((category) => (
                  <li
                    key={category.id}
                    className="flex items-center gap-3 rounded-2xl bg-card-soft/60 px-3 py-2.5"
                  >
                    <CategoryTile icon={category.icon} type={category.type} size="sm" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[13px] font-semibold text-ink">{category.name}</span>
                      <span className="block text-[11px] text-ink-3">
                        {category.type === 'income' ? 'Pemasukan' : 'Pengeluaran'}
                      </span>
                    </span>
                    <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-pill px-2 py-1 text-[10px] font-semibold text-ink-2">
                      <Lock className="size-3" aria-hidden />
                      Sistem
                    </span>
                  </li>
                ))
              )}
            </ul>
          </section>

          <section className="rounded-card bg-card p-5 shadow-card">
            <div className="flex items-start gap-3">
              <span className="grid size-10 shrink-0 place-items-center rounded-2xl bg-accent-soft text-accent">
                <Info className="size-5" aria-hidden />
              </span>
              <div className="min-w-0">
                <h2 className="text-[15px] font-semibold text-ink">Tentang penghapusan kategori</h2>
                <p className="mt-1 text-[13px] leading-relaxed text-ink-2">
                  Kategori yang dihapus tidak bisa dipilih untuk transaksi baru, tetapi transaksi lama tetap
                  tersimpan dan tetap muncul di laporan sebagai kategori dihapus.
                </p>
              </div>
            </div>
          </section>
        </div>
      </div>

      <CategorySheet
        open={sheetOpen}
        onClose={() => setSheetOpen(false)}
        initial={editing}
        defaultType={type}
      />
    </div>
  );
}
