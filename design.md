# Design System Specification (`design.md`) — Aplikasi Pencatatan Keuangan Harian

- **Versi:** 1.0
- **Tanggal:** 28 Desember 2026
- **Referensi PRD:** `PRD.md` v0.3 + Keputusan Arsitektur (1 Wallet "Saldo Utama", `opening_balance_idr`, Ledger `transactions` sebagai *single source of truth*, *offline-first sync*)
- **Referensi Visual:** 3-screen mobile UI mockup (Home/Dashboard, Financial Report, Goals & Budget)
- **Platform Target:** Web (Browser / PWA) & Mobile (Android & iOS via Capacitor) — **100% Parity Fitur & Visual**
- **Mata Uang & Lokalisasi:** IDR (Rupiah), format angka/tanggal Indonesia (`id-ID`), zona waktu lokal (WIB/WITA/WIT)
- **Stack Terkunci:** VS Code + Supabase (PostgreSQL, Auth, RLS) + Cloudflare (Pages / Workers)

---

## 1. Ringkasan Arah Visual
Desain ini mengadopsi estetika **soft editorial fintech** dengan latar belakang bersih bernuansa *lavender-to-peach ambient glow* pada bagian atas layar, kartu putih/gading bertekstur lembut dengan sudut membulat besar, tipografi sans-serif modern yang tegas untuk nominal keuangan, serta **dock navigasi bawah mengambang** dengan tombol aksi utama **`+` (FAB)** di tengah.

Prinsip adaptasi terhadap PRD:
- **Menjaga identitas visual referensi**, namun menyesuaikan terminologi agar selaras dengan MVP **1 Saldo Utama (IDR)** (tanpa multi-dompet kompleks atau FX).
- **Mempertahankan kesetaraan penuh Web & Mobile:** Di layar lebar (browser), layout menggunakan *responsive container* (maks. lebar konten nyaman atau *split/grid* adaptif) tanpa menghilangkan alur pencatatan cepat dan dashboard.

---

## 2. Token Warna (*Color Tokens*)
> Nilai hex di bawah adalah acuan ekstraksi visual dari referensi mockup untuk diadaptasi ke tokens CSS/Tailwind.

### 2.1 Warna Permukaan & Latar
- `--bg-ambient-start`: `#D9C7E3` (ungu pastel lembut di bagian atas layar)
- `--bg-ambient-mid`: `#E9D9DF` (transisi *mauve-blush*)
- `--bg-ambient-end`: `#F4E5DC` (persik pucat di area *header* metrik)
- `--surface-canvas`: `#FAF8F9` (latar dasar konten)
- `--surface-card`: `#FFFFFF` (kartu utama, daftar transaksi, *sheet*)
- `--surface-card-soft`: `#F3ECEE` (kartu ringkasan/chip sekunder)
- `--surface-pill`: `#EAE4E6` (tab filter tidak aktif / badge netral)

### 2.2 Warna Aksen & Brand
- `--brand-primary`: `#4A2545` / `#3B1E38` (plum gelap untuk tombol FAB `+`, tab aktif, *gauge* utama)
- `--brand-accent`: `#7D4E78` (ungu terong untuk *donut chart* & *progress bar*)
- `--brand-mint`: `#2BA88A` (indikator positif / pemasukan / persentase naik)
- `--brand-rose`: `#C84B63` (indikator negatif / pengeluaran / peringatan *limit*)

### 2.3 Warna Teks & Border
- `--text-primary`: `#181418`
- `--text-secondary`: `#665E66`
- `--text-muted`: `#9A9199`
- `--border-subtle`: `#E8E0E4`

### 2.4 Warna Status Sinkronisasi (*Offline-First*)
- `--sync-synced`: `#2BA88A` (`Synced`)
- `--sync-pending`: `#C98A1E` (`Pending Sync` — antrean *outbox* lokal)
- `--sync-error`: `#C84B63` (`Sync Error` — butuh *retry*)

---

## 3. Tipografi (*Typography*)
- **Font Family:** `Inter` / `Plus Jakarta Sans` (fallback sistem: `-apple-system`, `BlinkMacSystemFont`, `Segoe UI`, `Roboto`, sans-serif).
- **Tabular Numerals:** Wajib `font-variant-numeric: tabular-nums` pada seluruh nominal IDR, tabel, dan grafik agar angka tidak bergeser saat *update* saldo.
- **Hierarki Ukuran:**
  - **Display Balance / Limit:** `32px–36px`, `font-weight: 700`, `letter-spacing: -0.02em`
  - **Page Title:** `20px`, `font-weight: 600`
  - **Section Header:** `16px–18px`, `font-weight: 600`
  - **Card Metric / Amount:** `15px–16px`, `font-weight: 600`
  - **Body / Subtitle:** `13px–14px`, `font-weight: 400–500`
  - **Micro / Caption / Badge:** `11px–12px`, `font-weight: 500`
- **Format Nominal IDR:** Gunakan `Rp10.000.000` (atau format ringkas `Rp10 jt` hanya pada label *axis* grafik sempit; tampilkan nilai penuh di *tooltip* & kartu utama).

---

## 4. Geometri, Radius, Elevasi & Spacing
- **Border Radius:**
  - Kartu utama / *bottom sheet* laporan: `24px–28px`
  - Kartu metrik / *goal card*: `18px–20px`
  - Tombol aksi kecil / *chip*: `12px` atau `9999px` (*pill*)
  - FAB `+`: `9999px` (lingkaran penuh, ukuran `56px × 56px`)
- **Spacing Grid:** Kelipatan `4px` (`8px`, `12px`, `16px`, `20px`, `24px`), *padding* horizontal layar `16px–20px`.
- **Elevasi / Bayangan:** Sangat ringan (`0 8px 24px rgba(24, 20, 24, 0.06)`), menghindari *drop shadow* berat.
- **Safe Area:** Hormati `env(safe-area-inset-top)` dan `env(safe-area-inset-bottom)` untuk *notch*/Dynamic Island iOS dan *gesture bar* Android.

---

## 5. Komponen Utama & Adaptasi PRD
1. **Header Saldo Utama & Status Sync:**
   - Menampilkan sapaan, nama profil, **Saldo Utama (IDR)** (dari `wallets.balance_idr` yang disinkronkan dari `opening_balance_idr` + ledger `transactions`), tombol cepat *Atur Saldo Awal / Sesuaikan*, serta *pill* status sinkronisasi (`Synced` / `Pending Sync` / `Sync Error`).
2. **Kartu Ringkasan Arus Kas (Adaptasi *Goal/Wallet Cards*):**
   - Di MVP (1 wallet), bagian atas menampilkan **Saldo Utama**, **Pemasukan Bulan Ini**, dan **Pengeluaran Bulan Ini** (bukan multi-dompet kompleks), dengan *quick action* `Catat Masuk` / `Catat Keluar`.
3. **Kartu Anggaran & Donut Chart (`Budgeting`):**
   - *Donut chart* dengan nominal tengah (total anggaran/pengeluaran periode) dan legenda kategori (`Makan & Minum`, `Transportasi`, `Tagihan`, `Lainnya` + kategori kustom user).
4. **Gauge / Dial Laporan Keuangan (`Financial Report`):**
   - Meteran radial/tick dengan batas bulanan opsional, *toggle* periode (`Mingguan`, `Bulanan`, `Kuartalan`, `Tahunan`), serta *toggle* `Arus Kas` / `Pengeluaran`.
5. **Daftar Aktivitas / Riwayat Transaksi (`Activity`):**
   - Ikon kategori, judul/catatan, waktu/tanggal, status *pending* kecil jika belum tersinkron, nominal IDR (`+Rp...` hijau / `-Rp...` merah/gelap), dan *tap* untuk edit/hapus (*soft delete*).
6. **Bottom Navigation Dock + FAB `+`:**
   - 5 slot navigasi konsisten di Web & Mobile: `Beranda`, `Laporan`, **`+` (Tambah Transaksi)**, `Kategori`, `Akun/Pengaturan`.
   - Menekan `+` membuka *modal/bottom sheet* pencatatan cepat yang tetap berfungsi **offline** (menghasilkan `client_tx_id` UUID dan masuk ke *outbox queue*).

---

## 6. Alur Layar & State Penting
- **Auth (Sign-up / Login / Reset Password):** Halaman bersih senada dengan *ambient gradient*, tersedia identik di browser dan aplikasi mobile.
- **Empty State:** Ilustrasi/ikon sederhana + CTA *"Catat transaksi pertama"* atau *"Atur saldo awal"*.
- **Offline Banner / Retry:** Muncul non-intrusif saat `Pending Sync > 0` atau `Sync Error`, lengkap dengan tombol *Sinkronkan Sekarang*.
- **Ekspor & Hapus Akun:** Tersedia di tab Pengaturan (ekspor CSV/JSON dan konfirmasi ganda untuk penghapusan akun permanen).

---

## 7. Responsivitas Web (Browser) vs Mobile (Android & iOS)
- **Mobile (`< 768px` & Capacitor WebView):** *Single-column layout*, *bottom dock* tetap di bawah, *swipe/sheet* natural.
- **Tablet & Desktop Browser (`>= 768px`):** Pertahankan **fitur dan navigasi yang sama**; batasi lebar *canvas* utama atau gunakan *2-column layout* (kiri: Saldo + Donut/Gauge; kanan: Riwayat Transaksi + Filter) agar tidak renggang berlebihan.

---

## 8. Aksesibilitas & Panduan Implementasi (VS Code)
- Kontras teks memenuhi standar WCAG AA (`>= 4.5:1` untuk teks normal).
- Target sentuh minimal `44px × 44px` pada tombol, *chip*, dan item transaksi.
- Simpan token sebagai CSS custom properties / Tailwind `@theme` di `apps/web` agar konsisten saat dibungkus ke Android & iOS.
- Hindari memuat aset berat di *render* awal; gunakan ikon vektor ringan (`lucide-react` atau SVG setara).
