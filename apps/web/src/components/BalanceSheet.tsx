import { useEffect, useState, type FormEvent } from 'react';
import {
  formatAmountDigits,
  formatIDR,
  MAX_AMOUNT_IDR,
  sanitizeAmountDigits,
} from '@poketto/db';
import { useLedger } from '../hooks/useLedger';
import { adjustBalanceTo, setOpeningBalance } from '../lib/mutations';
import { useData } from '../state/DataProvider';
import { useToast } from '../state/ToastProvider';
import { Button } from './ui/Button';
import { SegmentedControl } from './ui/Field';
import { Sheet } from './ui/Sheet';

export type BalanceMode = 'opening' | 'adjust';

interface BalanceSheetProps {
  open: boolean;
  onClose: () => void;
  mode: BalanceMode;
}

const MODE_OPTIONS: ReadonlyArray<{ value: BalanceMode; label: string }> = [
  { value: 'opening', label: 'Saldo Awal' },
  { value: 'adjust', label: 'Penyesuaian' },
];

export function BalanceSheet({ open, onClose, mode }: BalanceSheetProps) {
  const { db } = useData();
  const { notify } = useToast();
  const { wallet, balance } = useLedger();

  const [sheetMode, setSheetMode] = useState<BalanceMode>(mode);
  const [digits, setDigits] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const prefill = (nextMode: BalanceMode): string => {
    if (nextMode === 'opening') {
      return wallet && wallet.openingBalanceIdr >= 0 ? String(wallet.openingBalanceIdr) : '';
    }
    return balance >= 0 ? String(balance) : '';
  };

  useEffect(() => {
    if (!open) return;
    setSheetMode(mode);
    setDigits(prefill(mode));
    setError(null);
    setSaving(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, mode]);

  const handleModeChange = (next: BalanceMode) => {
    setSheetMode(next);
    setDigits(prefill(next));
    setError(null);
  };

  const parsedValue = digits === '' ? null : Number(digits);
  const delta = sheetMode === 'adjust' && parsedValue !== null ? parsedValue - balance : 0;

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);

    if (parsedValue === null || !Number.isFinite(parsedValue)) {
      setError('Masukkan nominal saldo.');
      return;
    }
    if (sheetMode === 'adjust') {
      if (parsedValue > MAX_AMOUNT_IDR) {
        setError('Saldo target terlalu besar (maksimal Rp1 triliun).');
        return;
      }
      if (Math.abs(delta) > MAX_AMOUNT_IDR) {
        setError('Selisih saldo terlalu besar untuk dicatat dalam satu penyesuaian.');
        return;
      }
    } else if (parsedValue > 10_000_000_000_000) {
      setError('Saldo awal terlalu besar.');
      return;
    }

    setSaving(true);
    try {
      if (sheetMode === 'opening') {
        await setOpeningBalance(db, parsedValue);
        notify('Saldo awal diperbarui.', 'success');
      } else {
        const tx = await adjustBalanceTo(db, Math.trunc(parsedValue));
        notify(
          tx
            ? `Saldo disesuaikan dengan ${tx.type === 'income' ? 'pemasukan' : 'pengeluaran'} ${formatIDR(tx.amountIdr)}.`
            : 'Saldo sudah sesuai, tidak ada penyesuaian.',
          tx ? 'success' : 'info',
        );
      }
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menyimpan saldo.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Atur Saldo Utama"
      description="Saldo utama = saldo awal + seluruh pemasukan − seluruh pengeluaran."
    >
      <form onSubmit={handleSubmit} className="space-y-4" noValidate>
        <div className="flex items-center justify-between rounded-2xl bg-card-soft px-4 py-3">
          <span className="text-[13px] font-medium text-ink-2">Saldo saat ini</span>
          <span className="tabular-nums text-base font-bold text-ink">{formatIDR(balance)}</span>
        </div>

        <SegmentedControl
          options={MODE_OPTIONS}
          value={sheetMode}
          onChange={handleModeChange}
          ariaLabel="Cara mengatur saldo"
        />

        <div>
          <label htmlFor="balance-target" className="mb-1.5 block text-[13px] font-medium text-ink-2">
            {sheetMode === 'opening' ? 'Saldo awal (sebelum transaksi)' : 'Saldo saat ini seharusnya'}
          </label>
          <div className="flex h-16 items-center gap-2 rounded-2xl border border-line bg-card px-4 transition focus-within:border-accent focus-within:ring-2 focus-within:ring-accent/20">
            <span className="text-lg font-semibold text-ink-3" aria-hidden>
              Rp
            </span>
            <input
              id="balance-target"
              value={formatAmountDigits(digits)}
              onChange={(event) => setDigits(sanitizeAmountDigits(event.target.value))}
              inputMode="numeric"
              autoComplete="off"
              placeholder="0"
              autoFocus
              className="h-full min-w-0 flex-1 bg-transparent text-right text-2xl font-bold tabular-nums tracking-tight text-ink outline-none placeholder:text-ink-3/60"
            />
          </div>
          <p className="mt-2 text-xs leading-relaxed text-ink-3">
            {sheetMode === 'opening'
              ? wallet && wallet.openingBalanceIdr < 0
                ? `Saldo awal saat ini ${formatIDR(wallet.openingBalanceIdr)}. Masukkan nilai baru ≥ 0.`
                : 'Mengubah saldo awal akan menghitung ulang Saldo Utama dan disinkronkan ke semua perangkat.'
              : delta > 0
                ? `Akan dicatat sebagai pemasukan penyesuaian sebesar ${formatIDR(delta)}.`
                : delta < 0
                  ? `Akan dicatat sebagai pengeluaran penyesuaian sebesar ${formatIDR(-delta)}.`
                  : 'Saldo sudah sesuai dengan target.'}
          </p>
          {sheetMode === 'adjust' ? (
            <p className="mt-1 text-xs leading-relaxed text-ink-3">
              Penyesuaian dicatat sebagai transaksi agar perubahan saldo tetap terlacak di laporan.
            </p>
          ) : null}
        </div>

        {error ? (
          <p role="alert" className="rounded-2xl bg-rose-soft px-3.5 py-3 text-[13px] font-medium leading-snug text-rose">
            {error}
          </p>
        ) : null}

        <Button type="submit" size="lg" fullWidth loading={saving}>
          {sheetMode === 'opening' ? 'Simpan Saldo Awal' : 'Sesuaikan Saldo'}
        </Button>
      </form>
    </Sheet>
  );
}
