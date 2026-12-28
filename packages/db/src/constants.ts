export const TX_TYPES = ['income', 'expense'] as const;

export const ENTITY_NAMES = ['profile', 'wallet', 'category', 'transaction'] as const;

export const MAX_AMOUNT_IDR = 1_000_000_000_000; // Rp1 triliun
export const MAX_OPENING_BALANCE_IDR = 1_000_000_000_000_000; // Rp1 kuadriliun
export const MAX_NOTE_LENGTH = 280;
export const MAX_CATEGORY_NAME_LENGTH = 40;
export const MAX_DISPLAY_NAME_LENGTH = 60;
export const MAX_WALLET_NAME_LENGTH = 40;

export const SYNC_OVERLAP_MS = 10_000;

export const DEFAULT_TIMEZONE = 'Asia/Jakarta';

/** Indonesian time zones offered in settings (plus the device zone when different). */
export const TIMEZONE_OPTIONS: ReadonlyArray<{ value: string; label: string }> = [
  { value: 'Asia/Jakarta', label: 'WIB — Jakarta (UTC+7)' },
  { value: 'Asia/Makassar', label: 'WITA — Makassar (UTC+8)' },
  { value: 'Asia/Jayapura', label: 'WIT — Jayapura (UTC+9)' },
];

/** Icon identifiers that both the SQL seed and the web icon map understand. */
export const CATEGORY_ICON_IDS = [
  'tag',
  'utensils',
  'coffee',
  'bus',
  'car',
  'fuel',
  'receipt',
  'shopping-bag',
  'shopping-cart',
  'film',
  'gamepad-2',
  'heart-pulse',
  'pill',
  'graduation-cap',
  'book-open',
  'house',
  'zap',
  'droplets',
  'wifi',
  'smartphone',
  'banknote',
  'briefcase',
  'gift',
  'trending-up',
  'store',
  'piggy-bank',
  'plane',
  'shirt',
  'dumbbell',
  'baby',
  'paw-print',
  'wrench',
  'scale',
  'more-horizontal',
] as const;

export type CategoryIconId = (typeof CATEGORY_ICON_IDS)[number];

/** Muted editorial palette used by charts (donut slices, trend bars). */
export const CHART_COLORS = [
  '#7D4E78',
  '#2BA88A',
  '#C98A1E',
  '#C84B63',
  '#6B5FB5',
  '#3F8FA3',
  '#B0763A',
  '#9C6B8F',
  '#4F8A6B',
  '#A65E7A',
] as const;

export const ENTITY_LABEL_ID: Record<string, string> = {
  profile: 'Profil',
  wallet: 'Saldo',
  category: 'Kategori',
  transaction: 'Transaksi',
};

export interface DefaultCategorySeed {
  name: string;
  type: 'income' | 'expense';
  icon: CategoryIconId;
  isSystem: boolean;
}

/** Mirrors the seed in `supabase/migrations/*_init.sql` (used by demo mode and tests). */
export const DEFAULT_CATEGORY_SEEDS: readonly DefaultCategorySeed[] = [
  { name: 'Makan & Minum', type: 'expense', icon: 'utensils', isSystem: false },
  { name: 'Transportasi', type: 'expense', icon: 'bus', isSystem: false },
  { name: 'Tagihan', type: 'expense', icon: 'receipt', isSystem: false },
  { name: 'Belanja', type: 'expense', icon: 'shopping-bag', isSystem: false },
  { name: 'Hiburan', type: 'expense', icon: 'film', isSystem: false },
  { name: 'Kesehatan', type: 'expense', icon: 'heart-pulse', isSystem: false },
  { name: 'Pendidikan', type: 'expense', icon: 'graduation-cap', isSystem: false },
  { name: 'Rumah', type: 'expense', icon: 'house', isSystem: false },
  { name: 'Lainnya', type: 'expense', icon: 'more-horizontal', isSystem: false },
  { name: 'Gaji', type: 'income', icon: 'banknote', isSystem: false },
  { name: 'Bonus', type: 'income', icon: 'gift', isSystem: false },
  { name: 'Usaha', type: 'income', icon: 'store', isSystem: false },
  { name: 'Investasi', type: 'income', icon: 'trending-up', isSystem: false },
  { name: 'Pemasukan Lainnya', type: 'income', icon: 'piggy-bank', isSystem: false },
  { name: 'Penyesuaian Saldo Masuk', type: 'income', icon: 'scale', isSystem: true },
  { name: 'Penyesuaian Saldo Keluar', type: 'expense', icon: 'scale', isSystem: true },
];
