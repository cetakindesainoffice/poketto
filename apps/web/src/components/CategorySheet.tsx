import { useEffect, useState, type FormEvent } from 'react';
import {
  CATEGORY_ICON_IDS,
  type CategoryRow,
  type TxType,
} from '@poketto/db';
import { useLedger } from '../hooks/useLedger';
import { createCategory, deleteCategory, updateCategory } from '../lib/mutations';
import { useData } from '../state/DataProvider';
import { useToast } from '../state/ToastProvider';
import { CategoryIcon } from './CategoryIcon';
import { Button } from './ui/Button';
import { Field, SegmentedControl, inputClass } from './ui/Field';
import { Sheet } from './ui/Sheet';

interface CategorySheetProps {
  open: boolean;
  onClose: () => void;
  initial: CategoryRow | null;
  defaultType: TxType;
}

const TYPE_OPTIONS: ReadonlyArray<{ value: TxType; label: string }> = [
  { value: 'expense', label: 'Pengeluaran' },
  { value: 'income', label: 'Pemasukan' },
];

export function CategorySheet({ open, onClose, initial, defaultType }: CategorySheetProps) {
  const { db } = useData();
  const { notify } = useToast();
  const { activeTransactions } = useLedger();

  const [name, setName] = useState('');
  const [type, setType] = useState<TxType>(defaultType);
  const [icon, setIcon] = useState<string>('tag');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const editing = Boolean(initial);
  const usageCount = initial
    ? activeTransactions.filter((tx) => tx.categoryId === initial.id).length
    : 0;

  useEffect(() => {
    if (!open) return;
    setName(initial?.name ?? '');
    setType(initial?.type ?? defaultType);
    setIcon(initial?.icon ?? 'tag');
    setError(null);
    setSaving(false);
    setConfirmDelete(false);
  }, [open, initial, defaultType]);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    const trimmed = name.trim();
    if (!trimmed) {
      setError('Nama kategori wajib diisi.');
      return;
    }
    if (trimmed.length > 40) {
      setError('Nama kategori maksimal 40 karakter.');
      return;
    }

    setSaving(true);
    try {
      if (initial) await updateCategory(db, initial.id, { name: trimmed, type, icon });
      else await createCategory(db, { name: trimmed, type, icon });
      notify(initial ? 'Kategori diperbarui.' : 'Kategori ditambahkan.', 'success');
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menyimpan kategori.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!initial) return;
    setError(null);
    setSaving(true);
    try {
      await deleteCategory(db, initial.id);
      notify('Kategori dihapus. Transaksi lama tetap tersimpan.', 'success');
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menghapus kategori.');
      setConfirmDelete(false);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={editing ? 'Ubah Kategori' : 'Kategori Baru'}
      description={
        editing
          ? usageCount > 0
            ? `Dipakai oleh ${usageCount} transaksi aktif.`
            : 'Belum dipakai transaksi.'
          : 'Kelompokkan transaksi agar laporan lebih mudah dibaca.'
      }
    >
      <form onSubmit={handleSubmit} className="space-y-4" noValidate>
        <div className="flex items-center gap-3 rounded-2xl bg-card-soft p-3">
          <span
            className={`grid size-12 shrink-0 place-items-center rounded-2xl ${
              type === 'income' ? 'bg-mint-soft text-mint-text' : 'bg-accent-soft text-accent'
            }`}
          >
            <CategoryIcon name={icon} className="size-6" />
          </span>
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold text-ink">{name.trim() || 'Nama kategori'}</p>
            <p className="text-xs text-ink-3">{type === 'income' ? 'Pemasukan' : 'Pengeluaran'}</p>
          </div>
        </div>

        <Field label="Nama kategori" htmlFor="category-name">
          <input
            id="category-name"
            value={name}
            onChange={(event) => setName(event.target.value.slice(0, 40))}
            maxLength={40}
            placeholder="mis. Kopi & Camilan"
            autoComplete="off"
            className={inputClass}
          />
        </Field>

        <div>
          <span className="mb-1.5 block text-[13px] font-medium text-ink-2">Tipe</span>
          <SegmentedControl options={TYPE_OPTIONS} value={type} onChange={setType} ariaLabel="Tipe kategori" />
        </div>

        <div>
          <span className="mb-1.5 block text-[13px] font-medium text-ink-2">Ikon</span>
          <div role="radiogroup" aria-label="Pilih ikon" className="grid grid-cols-6 gap-2">
            {CATEGORY_ICON_IDS.map((iconId) => {
              const selected = iconId === icon;
              return (
                <button
                  key={iconId}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  aria-label={`Ikon ${iconId}`}
                  onClick={() => setIcon(iconId)}
                  className={`grid aspect-square min-h-11 place-items-center rounded-2xl border transition-colors ${
                    selected
                      ? 'border-accent bg-plum text-white'
                      : 'border-line bg-card text-ink-2 hover:bg-card-soft'
                  }`}
                >
                  <CategoryIcon name={iconId} className="size-5" />
                </button>
              );
            })}
          </div>
        </div>

        {error ? (
          <p role="alert" className="rounded-2xl bg-rose-soft px-3.5 py-3 text-[13px] font-medium leading-snug text-rose">
            {error}
          </p>
        ) : null}

        <Button type="submit" size="lg" fullWidth loading={saving}>
          {editing ? 'Simpan Perubahan' : 'Tambah Kategori'}
        </Button>

        {editing && !confirmDelete ? (
          <Button
            variant="ghost"
            fullWidth
            disabled={saving}
            onClick={() => setConfirmDelete(true)}
            className="text-rose hover:bg-rose-soft"
          >
            Hapus kategori
          </Button>
        ) : null}

        {editing && confirmDelete ? (
          <div className="rounded-2xl border border-rose/25 bg-rose-soft p-3.5">
            <p className="text-[13px] font-medium leading-snug text-ink">
              Hapus kategori “{initial?.name}”? Kategori tidak bisa dipilih lagi, tetapi transaksi lama tetap
              tersimpan dan tetap tampil di laporan.
            </p>
            <div className="mt-3 flex gap-2">
              <Button variant="secondary" className="flex-1" onClick={() => setConfirmDelete(false)} disabled={saving}>
                Batal
              </Button>
              <Button variant="danger" className="flex-1" onClick={handleDelete} loading={saving}>
                Ya, hapus
              </Button>
            </div>
          </div>
        ) : null}
      </form>
    </Sheet>
  );
}
