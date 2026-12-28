import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Trash2 } from 'lucide-react';
import {
  formatAmountDigits,
  fromDateTimeLocalValue,
  parseAmountDigits,
  sanitizeAmountDigits,
  toDateTimeLocalValue,
  type TransactionRow,
  type TxType,
} from '@poketto/db';
import { useLedger } from '../hooks/useLedger';
import { createTransaction, deleteTransaction, updateTransaction } from '../lib/mutations';
import { useData } from '../state/DataProvider';
import { useToast } from '../state/ToastProvider';
import { CategoryIcon } from './CategoryIcon';
import { Button } from './ui/Button';
import { Field, SegmentedControl, inputClass } from './ui/Field';
import { Sheet } from './ui/Sheet';

interface TransactionSheetProps {
  open: boolean;
  onClose: () => void;
  initial: TransactionRow | null;
  defaultType: TxType;
}

const TYPE_OPTIONS: ReadonlyArray<{ value: TxType; label: string }> = [
  { value: 'expense', label: 'Pengeluaran' },
  { value: 'income', label: 'Pemasukan' },
];

export function TransactionSheet({ open, onClose, initial, defaultType }: TransactionSheetProps) {
  const { db } = useData();
  const { notify } = useToast();
  const { categories, activeCategories, timezone } = useLedger();

  const [type, setType] = useState<TxType>(defaultType);
  const [digits, setDigits] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [note, setNote] = useState('');
  const [occurredLocal, setOccurredLocal] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const editing = Boolean(initial);

  useEffect(() => {
    if (!open) return;
    const activeIds = new Set(activeCategories.map((category) => category.id));
    setType(initial?.type ?? defaultType);
    setDigits(initial ? String(initial.amountIdr) : '');
    setCategoryId(initial && activeIds.has(initial.categoryId) ? initial.categoryId : '');
    setNote(initial?.note ?? '');
    setOccurredLocal(toDateTimeLocalValue(initial?.occurredAt ?? new Date().toISOString(), timezone));
    setError(null);
    setSaving(false);
    setConfirmDelete(false);
    // Only re-initialise when the sheet opens or the edited row changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, initial, defaultType]);

  const pickable = useMemo(
    () => activeCategories.filter((category) => category.type === type && !category.isSystem),
    [activeCategories, type],
  );

  const initialCategory = initial ? categories.find((category) => category.id === initial.categoryId) : undefined;
  const currentCategoryDeleted = Boolean(
    initial && (!initialCategory || initialCategory.deletedAt),
  );

  const isFutureDate = useMemo(() => {
    const iso = fromDateTimeLocalValue(occurredLocal, timezone);
    return iso ? Date.parse(iso) > Date.now() + 60_000 : false;
  }, [occurredLocal, timezone]);

  const handleTypeChange = (next: TxType) => {
    setType(next);
    setCategoryId((current) => {
      const found = activeCategories.find((category) => category.id === current);
      return found && found.type === next && !found.isSystem ? current : '';
    });
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);

    if (!digits) {
      setError('Nominal wajib diisi.');
      return;
    }
    if (digits === '0') {
      setError('Nominal harus lebih dari 0.');
      return;
    }
    const amount = parseAmountDigits(digits);
    if (amount === null) {
      setError('Nominal terlalu besar (maksimal Rp1 triliun).');
      return;
    }
    const category = activeCategories.find(
      (item) => item.id === categoryId && item.type === type && !item.isSystem,
    );
    if (!category) {
      setError('Pilih kategori terlebih dahulu.');
      return;
    }
    const occurredAt = fromDateTimeLocalValue(occurredLocal, timezone);
    if (!occurredAt) {
      setError('Tanggal dan waktu tidak valid.');
      return;
    }

    setSaving(true);
    try {
      const input = {
        type,
        amountIdr: amount,
        categoryId: category.id,
        note: note.trim(),
        occurredAt,
      };
      if (initial) await updateTransaction(db, initial.id, input);
      else await createTransaction(db, input);
      notify(initial ? 'Perubahan transaksi disimpan.' : 'Transaksi dicatat.', 'success');
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menyimpan transaksi.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!initial) return;
    setError(null);
    setSaving(true);
    try {
      await deleteTransaction(db, initial.id);
      notify('Transaksi dihapus.', 'success');
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menghapus transaksi.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={editing ? 'Ubah Transaksi' : 'Catat Transaksi'}
      description={
        editing
          ? 'Perubahan langsung tersimpan di perangkat, lalu disinkronkan otomatis.'
          : 'Tersimpan offline dan disinkronkan otomatis saat online.'
      }
    >
      <form onSubmit={handleSubmit} className="space-y-4" noValidate>
        <SegmentedControl
          options={TYPE_OPTIONS}
          value={type}
          onChange={handleTypeChange}
          ariaLabel="Tipe transaksi"
        />

        <div>
          <label htmlFor="tx-amount" className="mb-1.5 block text-[13px] font-medium text-ink-2">
            Nominal
          </label>
          <div className="flex h-16 items-center gap-2 rounded-2xl border border-line bg-card px-4 transition focus-within:border-accent focus-within:ring-2 focus-within:ring-accent/20">
            <span className="text-lg font-semibold text-ink-3" aria-hidden>
              Rp
            </span>
            <input
              id="tx-amount"
              value={formatAmountDigits(digits)}
              onChange={(event) => setDigits(sanitizeAmountDigits(event.target.value))}
              inputMode="numeric"
              autoComplete="off"
              placeholder="0"
              autoFocus
              aria-label="Nominal dalam rupiah"
              className="h-full min-w-0 flex-1 bg-transparent text-right text-2xl font-bold tabular-nums tracking-tight text-ink outline-none placeholder:text-ink-3/60"
            />
          </div>
        </div>

        <div>
          <div className="mb-1.5 flex items-center justify-between">
            <span className="text-[13px] font-medium text-ink-2">Kategori</span>
            {currentCategoryDeleted ? (
              <span className="text-[11px] font-medium text-pending-text">Perlu kategori pengganti</span>
            ) : null}
          </div>
          {currentCategoryDeleted ? (
            <p className="mb-2 rounded-2xl bg-pending-soft px-3 py-2 text-xs leading-snug text-pending-text">
              Kategori transaksi ini sudah dihapus. Pilih kategori pengganti untuk menyimpan perubahan.
            </p>
          ) : null}
          {pickable.length === 0 ? (
            <p className="rounded-2xl bg-card-soft px-3 py-3 text-xs leading-snug text-ink-2">
              Belum ada kategori {type === 'income' ? 'pemasukan' : 'pengeluaran'} yang aktif. Tambahkan dulu di
              tab Kategori.
            </p>
          ) : (
            <div role="radiogroup" aria-label="Kategori" className="grid grid-cols-3 gap-2">
              {pickable.map((category) => {
                const selected = category.id === categoryId;
                return (
                  <button
                    key={category.id}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    onClick={() => setCategoryId(category.id)}
                    className={`flex min-h-[82px] flex-col items-center justify-center gap-1.5 rounded-2xl border px-2 py-2 text-center transition-colors ${
                      selected
                        ? 'border-accent bg-accent-soft/70 ring-1 ring-accent'
                        : 'border-line bg-card hover:bg-card-soft'
                    }`}
                  >
                    <span
                      className={`grid size-9 place-items-center rounded-xl ${
                        selected
                          ? 'bg-plum text-white'
                          : type === 'income'
                            ? 'bg-mint-soft text-mint-text'
                            : 'bg-accent-soft text-accent'
                      }`}
                    >
                      <CategoryIcon name={category.icon} className="size-[18px]" />
                    </span>
                    <span className="line-clamp-2 text-[11px] font-semibold leading-tight text-ink">
                      {category.name}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label="Tanggal & waktu" htmlFor="tx-date">
            <input
              id="tx-date"
              type="datetime-local"
              value={occurredLocal}
              onChange={(event) => setOccurredLocal(event.target.value)}
              className={inputClass}
            />
          </Field>
          <Field label="Catatan (opsional)" htmlFor="tx-note" hint={`${note.length}/280`}>
            <input
              id="tx-note"
              value={note}
              onChange={(event) => setNote(event.target.value.slice(0, 280))}
              maxLength={280}
              placeholder={type === 'income' ? 'mis. Gaji bulanan' : 'mis. Kopi pagi'}
              autoComplete="off"
              className={inputClass}
            />
          </Field>
        </div>

        {isFutureDate ? (
          <p className="rounded-2xl bg-accent-soft/70 px-3.5 py-2.5 text-xs leading-relaxed text-plum">
            Tanggal di masa depan: transaksi tetap dihitung ke Saldo Utama, tetapi baru masuk laporan dan
            ringkasan periode saat tanggalnya tiba.
          </p>
        ) : null}

        {error ? (
          <p role="alert" className="rounded-2xl bg-rose-soft px-3.5 py-3 text-[13px] font-medium leading-snug text-rose">
            {error}
          </p>
        ) : null}

        <Button type="submit" size="lg" fullWidth loading={saving} disabled={saving}>
          {editing ? 'Simpan Perubahan' : 'Catat Transaksi'}
        </Button>

        {editing && !confirmDelete ? (
          <Button
            variant="ghost"
            fullWidth
            icon={<Trash2 className="size-4" aria-hidden />}
            onClick={() => setConfirmDelete(true)}
            className="text-rose hover:bg-rose-soft"
          >
            Hapus transaksi
          </Button>
        ) : null}

        {editing && confirmDelete ? (
          <div className="rounded-2xl border border-rose/25 bg-rose-soft p-3.5">
            <p className="text-[13px] font-medium leading-snug text-ink">
              Hapus transaksi ini? Saldo akan dihitung ulang, dan penghapusan disinkronkan ke perangkat lain.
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
