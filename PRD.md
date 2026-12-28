# Product Requirements Document (PRD) — Aplikasi Pencatatan Keuangan Harian

- **Versi:** 0.3
- **Tanggal:** 26 Desember 2026
- **Status:** Draft Siap Patokan (Tech Stack Locked)
- **Mata Uang:** IDR (Rupiah)
- **Model Biaya:** 100% Gratis untuk semua pendaftar
- **Platform Target:** Web (Browser) & Mobile (Android & iOS) — **Kesetaraan Fitur Penuh**
- **Stack Terkunci:** VS Code + Supabase (PostgreSQL, Auth, RLS) + Cloudflare (Pages / Workers)

---

## 1. Ringkasan Produk
Aplikasi pencatatan keuangan harian lintas platform yang memungkinkan siapa saja mendaftar menggunakan email, mencatat pemasukan/pengeluaran, memantau saldo utama, dan melihat dashboard analitik. Isi dan fitur antara website dan aplikasi mobile **identik (100% setara)**; perbedaannya hanya cara akses (dibuka di browser atau diinstal di HP).

---

## 2. Tujuan & Prinsip Utama
1. **Parity Penuh (Web = Mobile):** Mencatat transaksi, mengelola kategori, mengedit/menghapus data, dan melihat dashboard tersedia di kedua platform.
2. **Offline-First & Auto Sync:** Transaksi tetap bisa disimpan saat tidak ada koneksi internet, lalu disinkronkan otomatis saat online tanpa duplikasi.
3. **Gratis & Terbuka:** Registrasi email terbuka untuk umum tanpa biaya berlangganan.
4. **Isolasi Data Ketat:** Setiap pengguna hanya dapat membaca dan mengubah datanya sendiri.

---

## 3. Cakupan Fitur (MVP)
### 3.1 Autentikasi & Akun
- Sign-up dan login menggunakan **email** (verifikasi email & reset password) di Web maupun Mobile.
- Profil dasar pengguna & pengaturan preferensi ringan (mis. format tanggal/angka IDR).
- Ekspor data pribadi (CSV/JSON) dan penghapusan akun permanen.

### 3.2 Saldo Utama & Transaksi
- Inisialisasi **Saldo Utama** (IDR) saat akun dibuat atau disesuaikan secara eksplisit.
- Pencatatan transaksi: tipe (`income` / `expense`), nominal IDR, kategori, tanggal/waktu, catatan singkat.
- Daftar riwayat transaksi dengan filter tanggal, tipe, kategori, dan pencarian catatan.
- Edit dan hapus transaksi dengan pembaruan saldo yang konsisten.

### 3.3 Kategori
- Kategori bawaan (makan/minum, transportasi, tagihan, gaji, dll.) + CRUD kategori kustom per pengguna.

### 3.4 Dashboard Keuangan
- Ringkasan saldo utama, total pemasukan, total pengeluaran, dan arus kas bersih periode berjalan.
- Visualisasi tren harian/bulanan dan distribusi pengeluaran per kategori.

### 3.5 Offline-First & Sinkronisasi
- Penyimpanan lokal di perangkat (IndexedDB pada browser; SQLite/storage lokal pada wrapper mobile).
- Antrean keluar (*outbox queue*) dengan `client_tx_id` (UUID) untuk pengiriman *idempotent*.
- Indikator status sinkronisasi (`Synced`, `Pending Sync`, `Sync Error` + tombol retry manual).
- Resolusi konflik dasar menggunakan *timestamp* (`updated_at`) / *last-write-wins* dengan log perubahan yang aman.

---

## 4. Non-Goals (Di luar Cakupan Awal)
- Multi-mata uang (FX conversion) selain IDR.
- Multi-dompet/rekening kompleks, investasi/saham, kartu kredit otomatis, atau integrasi open banking.
- Fitur berbayar, tim/kolaborasi keluarga, atau notifikasi AI lanjutan.

---

## 5. Arsitektur Teknis & Stack Terkunci
- **IDE:** Visual Studio Code (VS Code).
- **Frontend & Mobile Parity:** Satu *codebase* aplikasi web responsif (PWA) yang dibungkus untuk Android & iOS (mis. Capacitor) agar UI dan fitur identik.
- **Hosting & Edge:** Cloudflare Pages (web/PWA) dan opsional Cloudflare Workers (endpoint/webhook tambahan jika diperlukan).
- **Database & Auth:** Supabase (PostgreSQL + Supabase Auth + Row Level Security).

---

## 6. Draf Skema Database Awal (Supabase / PostgreSQL)
- `profiles`: `id` (PK, ref `auth.users`), `display_name`, `currency` (`'IDR'`), `created_at`
- `wallets`: `id` (PK), `user_id` (FK), `name` (`'Saldo Utama'`), `balance_idr` (BIGINT), `updated_at`
- `categories`: `id` (PK), `user_id` (FK), `name`, `type` (`'income' | 'expense'`), `created_at`, `deleted_at`
- `transactions`: `id` (PK), `user_id` (FK), `wallet_id` (FK), `category_id` (FK), `client_tx_id` (UUID UNIQUE), `type`, `amount_idr` (BIGINT), `note`, `occurred_at`, `updated_at`, `deleted_at`
- `sync_logs` (opsional/lokal di klien): `client_tx_id`, `status`, `retry_count`, `last_error`

> Catatan keamanan: Aktifkan **RLS** pada seluruh tabel domain dengan kebijakan `auth.uid() = user_id`. Jangan pernah mengekspos `service_role_key` di sisi klien.

---

## 7. Workflow Pengembangan di VS Code & Cloudflare
1. **Struktur Repo:** Pisahkan `apps/web` (UI + PWA + Capacitor shell), `packages/db` (tipe/skema & validasi), dan `supabase/` (migrasi SQL + RLS).
2. **Ekstensi VS Code:** ESLint, Prettier, Tailwind CSS IntelliSense, GitLens, SQL/Supabase tooling, serta Wrangler CLI.
3. **CI/CD & Deploy:** Push ke Git -> validasi lint/typecheck/build -> deploy ke Cloudflare Pages; jalankan migrasi SQL Supabase secara terkontrol.

---

## 8. Metrik Keberhasilan & Kriteria Rilis
- Sign-up, login, CRUD transaksi, dan dashboard berfungsi identik di Web, Android, dan iOS.
- Transaksi yang dibuat saat offline 100% tersimpan lokal dan tersinkronisasi tanpa duplikasi setelah kembali online.
- Zero kebocoran data lintas pengguna pada pengujian RLS.
- Waktu muat awal dashboard responsif di jaringan seluler standar.
