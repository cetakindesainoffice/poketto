# Poketto

Aplikasi pencatatan keuangan harian **offline-first** untuk Web/PWA dan Android/iOS (satu basis kode React + Capacitor), dengan backend Supabase (PostgreSQL, Auth, RLS) dan hosting Cloudflare Pages. Mengacu pada `PRD.md` v0.3 dan `design.md` v1.0.

Fitur utama:

- **Saldo Utama** (IDR) tunggal yang dihitung dari saldo awal + seluruh transaksi aktif (termasuk transaksi bertanggal masa depan dan perubahan yang masih di antrean).
- **Transaksi** pemasukan/pengeluaran: tambah, ubah, hapus (soft-delete), filter tanggal/tipe/kategori, pencarian catatan, riwayat lengkap.
- **Laporan**: ringkasan pemasukan/pengeluaran/arus kas per periode (Mingguan, Bulanan, Kuartalan, Tahunan), gauge arus kas, tren harian/bulanan, distribusi pengeluaran per kategori (termasuk kategori yang sudah dihapus).
- **Kategori** bawaan + kustom (ikon, tipe), soft-delete; riwayat tetap menampilkan nama kategori yang dihapus.
- **Offline-first**: semua perubahan disimpan lebih dulu di IndexedDB perangkat, lalu disinkronkan otomatis dengan antrean keluar (outbox), idempotensi UUID, dan resolusi konflik last-write-wins (LWW).
- **Akun**: login/daftar dengan email + kode OTP 6 digit, lupa kata sandi, profil & zona waktu, ekspor laporan Excel/PDF, keluar akun, dan hapus akun permanen.
- **Mode Demo** opsional tanpa Supabase (data lokal di perangkat).

---

## 1. Struktur Repositori

```
poketto/
├─ apps/
│  └─ web/                    # Aplikasi React 19 + Vite + Tailwind v4 + PWA + Capacitor
│     ├─ src/
│     │  ├─ components/       # Komponen UI (sheet, grafik, dock, form transaksi, dll.)
│     │  ├─ hooks/            # useLedger, useOutbox (live query Dexie)
│     │  ├─ lib/              # localDb (Dexie), mutations, sync engine, ekspor, config, authErrors
│     │  ├─ screens/          # Home, Report, Categories, Account, Auth, Setup
│     │  └─ state/            # AuthProvider, DataProvider, ToastProvider
│     ├─ public/              # favicon, ikon PWA
│     ├─ scripts/             # generate-icons.mjs
│     ├─ capacitor.config.ts
│     └─ vite.config.ts
├─ packages/
│  └─ db/                     # @poketto/db: tipe, skema zod, uang, periode, fungsi keuangan murni
├─ supabase/
│  ├─ migrations/
│  │  ├─ 20261228000000_init.sql
│  │  ├─ 20261228000001_delete_my_account.sql
│  │  └─ 20261228000002_account_exists.sql
│  └─ functions/delete-account/index.ts   # opsional (fallback)
├─ PRD.md
├─ design.md
└─ package.json               # npm workspaces + skrip root
```

`@poketto/db` dikonsumsi langsung sebagai sumber TypeScript (tanpa langkah build terpisah), sehingga tipe dan validasi dipakai bersama oleh UI, mesin sinkronisasi, dan pengujian.

---

## 2. Prasyarat

- **Node.js 22+** (disarankan 22 LTS atau lebih baru) dan **npm**.
- Akun **Supabase** (untuk mode produksi).
- Opsional: **Supabase CLI** (`npx supabase ...`) untuk menerapkan migrasi & (bila perlu) mendeploy Edge Function.
- Opsional untuk mobile: **Android Studio** (Android) dan **macOS + Xcode + CocoaPods** (iOS).

---

## 3. Menjalankan Lokal (Quick Start)

```powershell
# dari root repo
npm install

# siapkan variabel lingkungan
Copy-Item apps\web\.env.example apps\web\.env.local
# lalu edit apps\web\.env.local dan isi URL + anon key Supabase Anda

npm run dev
```

Buka `http://localhost:5173`.

Jika `apps/web/.env.local` belum diisi (atau masih berisi placeholder), aplikasi menampilkan layar **Setup** berisi petunjuk — tidak ada permintaan jaringan ke Supabase. Jika `VITE_ENABLE_DEMO=true`, tombol **Coba Mode Demo** tetap tersedia.

### Variabel Lingkungan (`apps/web/.env.local`)

| Variabel | Wajib | Keterangan |
| --- | --- | --- |
| `VITE_SUPABASE_URL` | Ya (real mode) | URL proyek, mis. `https://abcdefgh.supabase.co` (Supabase → Project Settings → API). |
| `VITE_SUPABASE_ANON_KEY` | Ya (real mode) | Anon/publishable key publik. **Jangan pernah** memakai `service_role`/secret key di sini. |
| `VITE_ENABLE_DEMO` | Tidak | `true` untuk menampilkan tombol **Coba Mode Demo** di layar masuk. Default `false`. |

> Vite menanamkan nilai `VITE_*` saat build. Setelah mengubah `.env.local`, jalankan ulang `npm run dev` atau build ulang untuk production/mobile.

---

## 4. Menyiapkan Supabase

### 4.1 Terapkan migrasi database

1. Buat proyek Supabase baru (region terdekat, mis. Singapore).
2. Buka **SQL Editor** → jalankan file migrasi secara berurutan:
   1. tempel seluruh isi `supabase/migrations/20261228000000_init.sql` → **Run**;
   2. tempel seluruh isi `supabase/migrations/20261228000001_delete_my_account.sql` → **Run**;
   3. tempel seluruh isi `supabase/migrations/20261228000002_account_exists.sql` → **Run**.
   Atau lewat Supabase CLI (ketiga file diterapkan sekaligus):

   ```powershell
   npx supabase login
   npx supabase link --project-ref <PROJECT_REF>
   npx supabase db push
   ```

   > **Proyek yang sudah berjalan** (mis. sudah menjalankan `init.sql` sebelumnya): cukup jalankan file migrasi baru yang belum pernah diterapkan di SQL Editor — `20261228000001_delete_my_account.sql` dan `20261228000002_account_exists.sql` — masing-masing sekali. Jangan edit atau menjalankan ulang `init.sql` yang lama.

Skrip migrasi membuat:

- Ekstensi `pgcrypto`.
- Tabel `profiles`, `wallets`, `categories`, `transactions` beserta indeks, constraint, dan komposit FK `(id, user_id)`.
- Trigger `sync_before_write` / `sync_before_write_profile`: LWW berdasarkan `updated_at` klien dan pengisian `server_updated_at` dari jam server.
- Trigger penjaga domain: kategori sistem tidak dapat diubah, tipe kategori tidak dapat diubah bila sudah dipakai transaksi, validasi transaksi (tipe kategori harus cocok, kategori aktif untuk transaksi baru, transaksi lama tetap bisa diedit/dihapus walau kategorinya sudah dihapus).
- Trigger `on_auth_user_created` → `handle_new_user()`: otomatis membuat profil, dompet `Saldo Utama` (saldo awal 0), dan 16 kategori bawaan (termasuk 2 kategori sistem `Penyesuaian Saldo Masuk/Keluar`).
- RLS aktif di keempat tabel dengan policy `SELECT/INSERT/UPDATE` hanya untuk baris milik `auth.uid()`. **Tidak ada policy DELETE** — penghapusan oleh klien selalu berupa tombstone (`deleted_at`), hard delete hanya terjadi lewat cascade dari `auth.users` (hapus akun).
- Grant: `authenticated` hanya `select, insert, update` pada keempat tabel; `anon` dicabut.
- Fungsi `public.delete_my_account()` (`security definer`) untuk menghapus akun pemanggil sendiri (lihat §4.3).
- Fungsi `public.account_exists(p_email text)` (`security definer`, `stable`) yang mengembalikan `true` bila email terdaftar di `auth.users` — dipakai layar masuk untuk membedakan email belum terdaftar dari kata sandi salah (lihat §7.3). `EXECUTE` diberikan ke `anon` dan `authenticated` karena layar masuk berjalan sebelum ada sesi; fungsi ini hanya mengembalikan boolean, tanpa data akun lain. Bila tidak diinginkan, lewati migrasi ini — aplikasi tetap berfungsi dengan pesan gabungan yang mengarahkan ke pendaftaran.

Migrasi ini aman dijalankan sekali pada proyek baru. Untuk proyek yang sudah berjalan, buat migrasi baru (jangan edit yang sudah diterapkan).

### 4.2 Pengaturan Auth (email + OTP 6 digit)

Alur aplikasi memakai **kode OTP 6 digit di dalam aplikasi** (bukan tautan ajaib), agar identik di Web dan WebView Capacitor.

> **Nama menu di dashboard Supabase (versi 2026).** Di dashboard terbaru, menu **Authentication** di sidebar berisi: *Users, Policies, Sign In / Providers, Sessions, Rate Limits, Emails, URL Configuration, Hooks, Multi-Factor Auth, Attack Protection*. Panduan lama menyebut "Authentication → Providers" atau "Project Settings → Authentication"; itu sudah dipindah. Tautan langsung di bawah memakai `_` sebagai proyek yang sedang terbuka — atau ganti `_` dengan **Project Ref** (lihat di URL dashboard `supabase.com/dashboard/project/<ref>`).

**Urutan pengerjaan (penting untuk proyek baru):**

1. **Atur SMTP kustom lebih dulu** — buka **Authentication → Emails → SMTP Settings** ([tautan langsung](https://supabase.com/dashboard/project/_/auth/smtp)). Aktifkan **Enable Custom SMTP**, lalu isi Host, Port, Username, Password, Sender email, dan Sender name dari penyedia (Resend, Brevo, Amazon SES, Postmark, dll.).

   - Di paket **Free**, proyek yang dibuat **sejak 3 Juni 2026** tidak bisa mengubah template email selama masih memakai layanan email bawaan Supabase (halaman template menampilkan pemberitahuan / error `entitlement_required`). Jadi SMTP harus diaktifkan dulu.
   - Layanan email bawaan Supabase juga hanya mengirim ke alamat anggota tim proyek (maks. 2 email/jam), sehingga tidak bisa dipakai untuk pengguna umum.

2. **Aktifkan Confirm email + minimal sandi 8** — buka **Authentication → Sign In / Providers** ([tautan langsung](https://supabase.com/dashboard/project/_/auth/providers)) → klik kartu **Email** → pastikan provider Email aktif → aktifkan **Confirm email** → di bagian **Password requirements** setel **Minimum password length** ke `8` (aplikasi juga memvalidasi minimal 8 karakter) → **Save**.

   - Jika **Confirm email** dimatikan, pendaftaran langsung masuk tanpa OTP (aplikasi menangani cabang ini), tetapi lupa kata sandi tetap butuh email.

3. **Ubah template email agar mengirim `{{ .Token }}` (wajib)** — buka **Authentication → Emails → Templates** ([tautan langsung](https://supabase.com/dashboard/project/_/auth/templates)) → tab **Confirm sign up** dan **Reset password**. Template bawaan Supabase hanya mengirim tautan `{{ .ConfirmationURL }}` tanpa angka, sehingga kolom **Kode verifikasi 6 digit** di aplikasi tidak akan pernah bisa diisi. Ganti isi **kedua** template dengan HTML di [Isi template email](#isi-template-email) di bawah, lalu klik **Save** di masing-masing tab. Jangan hapus `{{ .Token }}` — variabel itulah yang menghasilkan kode 6 digit.

4. **URL Configuration** — buka **Authentication → URL Configuration** ([tautan langsung](https://supabase.com/dashboard/project/_/auth/url-configuration)). Isi Site URL (mis. `https://poketto.pages.dev`) dan tambahkan ke Redirect URLs: domain produksi, `http://localhost:5173`, `capacitor://localhost`, dan `https://localhost` (untuk aplikasi mobile). Alur OTP tidak bergantung pada redirect, tetapi konfigurasi ini tetap diperlukan untuk email/tautan bawaan dan pemulihan.

5. Biarkan **Email OTP Expiration** (default 3600 detik) dan **Email OTP Length** = 6.

#### Pilihan penyedia SMTP (belum punya akun?)

Kredensial SMTP didapat dengan mendaftar ke layanan pengirim email. Pilihan yang masuk akal:

| Opsi | Biaya | Cocok untuk | Yang perlu disiapkan |
| --- | --- | --- | --- |
| **Gmail Anda sendiri** | Gratis (±500 email/hari) | Pemakaian pribadi/keluarga, uji coba tercepat | Akun Gmail + Verifikasi 2 Langkah + **App Password** 16 karakter (bukan kata sandi Gmail biasa) |
| **Brevo** | Gratis 300 email/hari | Beberapa pengguna, tanpa domain sendiri | Daftar di brevo.com, verifikasi alamat pengirim, buat **SMTP key** |
| **Resend** | Gratis 3.000 email/bulan | Produksi dengan domain sendiri | Domain terverifikasi (DNS); tanpa domain hanya bisa mengirim ke email Anda sendiri |
| **Amazon SES / Postmark / SendGrid** | Berbayar (ada trial) | Produksi skala besar | Domain terverifikasi + konfigurasi DKIM/SPF |

**A. Gmail (paling cepat, tanpa daftar layanan baru)**

1. Aktifkan **2-Step Verification** di [myaccount.google.com/security](https://myaccount.google.com/security).
2. Buka [myaccount.google.com/apppasswords](https://myaccount.google.com/apppasswords) → buat app password bernama `Poketto` → salin 16 karakter yang muncul.
3. Isi di Supabase **Authentication → Emails → SMTP Settings**:
   - Host: `smtp.gmail.com`, Port: `587`
   - Username: alamat Gmail lengkap
   - Password: 16 karakter app password (tanpa spasi)
   - Sender email: alamat Gmail yang sama, Sender name: `Poketto`
4. Simpan, lalu uji daftar/lupa sandi. Jika menu **App passwords** tidak muncul, 2FA belum aktif atau akun Workspace/sekolah memblokirnya — pakai Brevo.

**B. Brevo (gratis 300/hari)**

1. Daftar di [brevo.com](https://www.brevo.com) (tanpa kartu kredit), selesaikan aktivasi akun.
2. Tambah & **verifikasi pengirim**: **Settings → Senders, Domains, IPs → Senders → Add a sender** ([app.brevo.com/senders](https://app.brevo.com/senders)) → isi From name & From email → **Save** → Brevo mengirim **kode 6 digit** ke alamat pengirim tersebut → masukkan kode itu di Brevo lalu klik **Verify sender**. Status di daftar Senders harus **Verified**; kalau belum, Brevo akan menolak pengiriman.
   - Sender `@gmail.com` boleh dipakai setelah diverifikasi, tetapi domain gratis tidak bisa di-authenticate (DKIM/DMARC), jadi email lebih mudah masuk Spam. Untuk produksi, gunakan domain sendiri.
3. Ambil kredensial: **Transactional → Settings → SMTP & API → tab SMTP** (atau [app.brevo.com/settings/keys/smtp](https://app.brevo.com/settings/keys/smtp)). Catat **SMTP server** `smtp-relay.brevo.com`, **port** `587`, **SMTP login** (email akun Brevo Anda atau alamat `...@smtp-brevo.com`), lalu buat **SMTP key** (bukan API key).
4. Isi di Supabase: aktifkan **Enable Custom SMTP**, Host `smtp-relay.brevo.com`, Port `587`, Username = SMTP login, Password = SMTP key, Sender email = alamat yang sudah **Verified** di Brevo, Sender name `Poketto` → **Save**.

**C. Resend (jika punya domain sendiri)**

1. Daftar di [resend.com](https://resend.com), tambahkan domain di **Domains** dan salin record DNS (SPF/DKIM) ke pengelola DNS domain (mis. Cloudflare).
2. Buat **API key** di **API Keys**.
3. Isi di Supabase: Host `smtp.resend.com`, Port `587` (atau `465`), Username `resend`, Password = API key, Sender email `no-reply@domainanda.com`, Sender name `Poketto`.

#### Isi template email

**Confirm sign up** — Subject: `Kode verifikasi Poketto`

```html
<h2>Verifikasi email Poketto</h2>
<p>Masukkan kode 6 digit berikut di aplikasi Poketto:</p>
<p style="font-size: 30px; font-weight: 700; letter-spacing: 6px">{{ .Token }}</p>
<p>Kode ini bersifat rahasia. Jika Anda tidak merasa mendaftar, abaikan email ini.</p>
```

**Reset password** — Subject: `Kode atur ulang kata sandi Poketto`

```html
<h2>Atur ulang kata sandi Poketto</h2>
<p>Masukkan kode 6 digit berikut di aplikasi Poketto untuk membuat kata sandi baru:</p>
<p style="font-size: 30px; font-weight: 700; letter-spacing: 6px">{{ .Token }}</p>
<p>Jika Anda tidak meminta pengaturan ulang kata sandi, abaikan email ini.</p>
```

Template lain (Invite, Magic Link, Change Email, Reauthentication) tidak dipakai alur aplikasi ini. **Email OTP Length** (default 6) dan **Email OTP Expiration** (default 3600 detik) tidak perlu diubah selama masih default.

Setelah semuanya disimpan, uji dengan mendaftar memakai email Anda sendiri: email harus berisi 6 digit angka, dan angka itu dimasukkan ke layar **Verifikasi Email** di aplikasi.

### 4.3 Hapus akun permanen (`delete_my_account`)

Fitur hapus akun memakai fungsi database `public.delete_my_account()` dari migrasi `20261228000001_delete_my_account.sql` — **tidak perlu deploy Edge Function**.

- Setelah pengguna mengetik `HAPUS`, aplikasi memanggil `supabase.rpc('delete_my_account')`.
- Fungsi berjalan dengan hak pemiliknya (`security definer`), mengambil identitas dari `auth.uid()` (JWT yang sudah diverifikasi), lalu menghapus baris `auth.users` milik pemanggil. Semua data domain ikut terhapus lewat `ON DELETE CASCADE`.
- `EXECUTE` hanya diberikan ke role `authenticated`; `public` dan `anon` dicabut sehingga pengguna tanpa sesi tidak dapat memanggilnya.
- Bila fungsi RPC belum ada (proyek lama), aplikasi otomatis mencoba Edge Function opsional `delete-account` sebagai fallback. Edge Function ini memverifikasi JWT pemanggil (`auth.getUser()`) lalu memanggil `auth.admin.deleteUser` memakai service role di server:

  ```powershell
  npx supabase link --project-ref <PROJECT_REF>
  npx supabase functions deploy delete-account
  ```

  Runtime Edge Function menyuntikkan `SUPABASE_URL`, `SUPABASE_ANON_KEY`, dan `SUPABASE_SERVICE_ROLE_KEY`. Jika fungsi mengembalikan `Server is not configured`, buka **Edge Functions → Secrets** (atau `npx supabase secrets set ...`) dan pastikan ketiganya terisi. Untuk proyek dengan API key model baru, isi `SUPABASE_ANON_KEY` dengan publishable key dan `SUPABASE_SERVICE_ROLE_KEY` dengan secret/service key.
- Jika RPC maupun Edge Function belum tersedia, aplikasi menampilkan pesan “Fitur hapus akun belum tersedia di server. Pastikan migrasi database terbaru sudah dijalankan.” Jalankan migrasi `20261228000001_delete_my_account.sql`.

---

## 5. Mode Demo

Aktifkan dengan `VITE_ENABLE_DEMO=true` di `apps/web/.env.local` (atau variabel build). Di layar masuk akan muncul tombol **Coba Mode Demo**.

- Mode demo memakai user virtual `00000000-0000-4000-8000-000000000001` dan **backend tiruan di memori** (`DemoBackend`) — tidak ada permintaan jaringan ke Supabase dan tidak perlu kredensial.
- Data tetap tersimpan di IndexedDB perangkat pada database `poketto_u_<userId>` seperti akun asli, sehingga tetap berfungsi offline dan bertahan saat dimuat ulang di tab yang sama (flag sesi disimpan di `sessionStorage`).
- Di layar **Akun** tersedia tombol **Isi Contoh Data** bila belum ada transaksi aktif.
- Keluar dari mode demo menghapus database lokal demo (kecuali masih ada perubahan tertunda, yang akan disinkronkan saat masuk kembali).
- Jangan aktifkan di produksi jika tidak ingin pengunjung memakai mode demo.

---

## 6. Skrip npm

Dari root repo:

| Perintah | Fungsi |
| --- | --- |
| `npm run dev` | Server pengembangan Vite di `http://localhost:5173`. |
| `npm run build` | Typecheck + build produksi PWA ke `apps/web/dist` (termasuk service worker Workbox). |
| `npm run preview` | Menyajikan hasil build di `http://localhost:4173`. |
| `npm run typecheck` | `tsc --noEmit` untuk `@poketto/db` dan `@poketto/web`. |
| `npm test` | Menjalankan seluruh unit test Vitest (`packages/db`, ekspor, mesin sinkronisasi). |
| `npm run test:watch` | Vitest mode watch. |

Dari workspace web (`npm run <skrip> -w @poketto/web`):

| Perintah | Fungsi |
| --- | --- |
| `npm run icons -w @poketto/web` | Membuat ulang ikon PWA (`public/icons/*.png`) dari vektor di `scripts/generate-icons.mjs` (sharp). |
| `npm run cap:sync -w @poketto/web` | Build lalu `cap sync` (menyalin `dist` ke proyek native). |
| `npm run cap:android -w @poketto/web` | Build, `cap sync android`, lalu buka Android Studio. |
| `npm run cap:ios -w @poketto/web` | Build, `cap sync ios`, lalu buka Xcode (hanya macOS). |

---

## 7. Arsitektur & Keputusan Desain

### 7.1 Model data & saldo

- **Satu dompet** per pengguna: `wallets` (`name = 'Saldo Utama'`, unik per `user_id`) dengan `opening_balance_idr`.
- **Buku besar `transactions` adalah satu-satunya sumber kebenaran**. Saldo tidak pernah disimpan sebagai kolom agregat; saldo selalu dihitung:

  ```
  saldo = wallets.opening_balance_idr
        + Σ amount(income, deleted_at IS NULL)
        - Σ amount(expense, deleted_at IS NULL)
  ```

  Perhitungan dilakukan di klien atas data lokal (termasuk transaksi yang belum tersinkron) dan konsisten setelah pull.
- **Atur saldo awal** mengubah `wallets.opening_balance_idr`.
- **Sesuaikan saldo** membuat transaksi penyesuaian memakai kategori sistem `Penyesuaian Saldo Masuk` (income) atau `Penyesuaian Saldo Keluar` (expense) sebesar selisih; kategori sistem tidak dapat diedit/dihapus pengguna.
- **Transaksi bertanggal masa depan** tetap dihitung dalam saldo, tetapi tidak masuk ringkasan periode/laporan sampai tanggalnya tiba (laporan memfilter berdasarkan `occurred_at` dalam rentang periode; riwayat lengkap tetap menampilkannya).
- **Zona waktu**: setiap profil menyimpan `timezone` IANA (default `Asia/Jakarta`; saat pendaftaran diisi dari zona waktu perangkat). Batas hari/minggu (mulai Senin)/bulan/kuartal/tahun mengikuti zona waktu profil. Format angka & tanggal terkunci `id-ID` (IDR).
- **Batas validasi**: nominal transaksi `> 0` dan `≤ Rp1 triliun`; saldo awal `±Rp1 kuadriliun`; catatan `≤ 280`; nama kategori `≤ 40`; nama tampilan `≤ 60`.

### 7.2 Sinkronisasi offline-first

**Penyimpanan lokal** (`apps/web/src/lib/localDb.ts`, Dexie/IndexedDB):

- Satu database per pengguna: `poketto_u_<userId>` (isolasi antar akun di perangkat yang sama).
- Tabel: `profile`, `wallets`, `categories`, `transactions`, `outbox`, `meta`.
- ID entitas dibuat di klien (UUID v4) sehingga pengiriman ulang bersifat idempoten.

**Antrean keluar (`outbox`)**:

- Setiap mutasi lokal menulis baris + entri outbox (`key = entity:id`) dengan `queuedUpdatedAt` (snapshot `updatedAt` baris saat diantrekan). Edit beruntun memadatkan antrean menjadi satu entri dengan snapshot terbaru.
- **Urutan push**: `profile → wallet → kategori aktif → transaksi aktif → tombstone`; tombstone kategori dikirim setelah transaksi agar transaksi offline yang merujuk kategori yang kemudian dihapus tetap dapat masuk saat kategori masih aktif di server.
- **Idempotensi**: server memakai PK UUID + `upsert(onConflict: 'id')`.
- **Klasifikasi error** (`supabaseBackend.ts`):
  - *Permanen* (ditandai per item, tidak memblokir item lain): kelas PostgreSQL `22`/`23` (kecuali ditangani), `42501`, error skema `42xxx`/`PGRST1xx/2xx`. Tetap di antrean sampai pengguna menekan **Coba Lagi & Sinkronkan** (atau mengubah datanya).
  - *Sementara* (jaringan, 5xx, rate limit): retry dengan exponential backoff (2 dtk → 60 dtk) dan dihentikan sementara untuk item itu; item lain tetap diproses. Pull dilewati pada putaran itu lalu dicoba lagi.
- **Penarik (pull)**: per entitas, `server_updated_at >= cursor − 10 detik` (overlap `SYNC_OVERLAP_MS`) diurutkan `server_updated_at, id` dengan paging 500 baris. Cursor disimpan di `meta.lastPulledAt`.
- **Resolusi konflik (LWW)**:
  - Saat push: trigger server mengabaikan update dengan `updated_at <= updated_at` server (PostgREST mengembalikan 0 baris); klien lalu membaca baris server dan memakainya sebagai pemenang.
  - Saat pull: bila ada perubahan lokal tertunda untuk baris yang sama, `updatedAt` klien dibandingkan dengan `updatedAt` server; bila server lebih baru atau sama, baris server menang dan entri outbox dihapus. Bila tidak ada perubahan tertunda, baris server dengan `serverUpdatedAt` lebih baru (atau sama) menimpa lokal.
- **Pemicu sinkronisasi** (`DataProvider`): sinkronisasi awal saat mount, debounce 500 ms setelah perubahan lokal, event `online`, `focus`/`visibilitychange`, polling 5 detik untuk backoff yang sudah jatuh tempo, serta tombol manual **Sinkronkan Sekarang**. Bila perubahan datang saat sinkronisasi sedang berjalan, satu putaran tambahan dijadwalkan setelah selesai.
- **Status**: `Synced` (outbox kosong), `Pending Sync` (ada antrean), `Sync Error` (ada item gagal permanen) — tampil di pill header, banner (`SyncBanner`), dan detail di layar Akun (jumlah antrean, item bermasalah + pesan, tombol retry).

**Siklus hidup database lokal saat keluar akun**:

1. `DataProvider` di-unmount lebih dulu (layar splash singkat) sehingga tidak ada live query yang masih memakai database.
2. Jika outbox masih berisi perubahan: pengguna diminta konfirmasi (sheet “Keluar dengan perubahan tertunda?”), lalu database **ditutup** (`closeUserDb`) tanpa dihapus — perubahan akan disinkronkan saat masuk kembali ke akun yang sama.
3. Jika outbox kosong: database lokal **dihapus** (`deleteUserDb`).
4. Setelah hapus akun permanen (server sudah terhapus): database lokal selalu dihapus.

### 7.3 Autentikasi

- Email + kata sandi (min. 8 karakter), sesi dikelola `supabase-js` (disimpan di `localStorage` dengan kunci `poketto-auth`; di Capacitor tetap berfungsi di WebView).
- **Daftar**: `signUp` → bila proyek mematikan konfirmasi email dan sesi langsung ada, langsung masuk; jika akun sudah terdaftar Supabase mengembalikan `identities: []` dan aplikasi menampilkan pesan netral “Email sudah terdaftar. Silakan masuk.”; selain itu lanjut ke langkah verifikasi OTP (`verifyOtp({ type: 'signup' })`, kirim ulang via `auth.resend({ type: 'signup' })`).
- Metadata pendaftaran (`options.data`) berisi `display_name` (awalan email) dan `timezone` perangkat; trigger database memakainya untuk membuat profil awal.
- **Masuk**: `signInWithPassword`. Error “Email not confirmed” otomatis membuka langkah verifikasi OTP. Supabase mengembalikan error yang sama (`invalid_credentials`) untuk email yang belum terdaftar maupun kata sandi salah; setelah login ditolak, aplikasi memeriksa RPC `account_exists`:
  - email belum terdaftar (mis. akun baru saja dihapus permanen) → langsung pindah ke formulir **Buat Akun Baru** dengan email terisi dan pesan “Anda belum memiliki akun. Silakan daftar terlebih dahulu.”;
  - email terdaftar → pesan “Kata sandi salah. Periksa kembali kata sandi Anda, atau gunakan opsi "Lupa kata sandi?".”;
  - RPC belum terpasang/tidak tersedia → pesan “Email atau kata sandi salah. Jika Anda belum memiliki akun, silakan daftar terlebih dahulu.” disertai tombol **Daftar sekarang** yang membuka formulir pendaftaran.
- **Lupa kata sandi**: `resetPasswordForEmail` → langkah reset (`verifyOtp({ type: 'recovery' })` lalu `updateUser({ password })`; bila update gagal sesi pemulihan diakhiri dengan `signOut`).
- Kode OTP berupa satu field 6 digit, cooldown kirim ulang 45 detik, pesan error berbahasa Indonesia (`lib/authErrors.ts`).
- **Kenapa kode 6 digit, bukan tautan?** Verifikasi angka bekerja sama di PWA dan WebView Capacitor tanpa deep link atau pengaturan URL redirect, tetap bisa dipakai walau email dibuka di perangkat lain, dan tidak hangus karena pemindai tautan di kotak masuk. Karena itu template email Supabase **Confirm sign up** dan **Reset password** harus memakai `{{ .Token }}` (lihat §4.2).
- **Hapus akun**: konfirmasi ganda dengan mengetik `HAPUS` → RPC `delete_my_account` (real mode; fallback Edge Function `delete-account`) → bersihkan sesi & database lokal.

### 7.4 Ekspor laporan (Excel & PDF)

Tombol **Ekspor Excel** dan **Ekspor PDF** di layar Akun membuat laporan dari seluruh transaksi aktif (transaksi terhapus tidak disertakan; transaksi bertanggal masa depan tetap dihitung) dengan format tanggal/nominal `id-ID` dan zona waktu profil. Library pembuat file dimuat terpisah (dynamic import) sehingga tidak memperberat muatan awal aplikasi dan tetap bisa dipakai offline setelah PWA terpasang.

- **Excel** (`poketto-laporan-YYYY-MM-DD.xlsx`), dua lembar:
  - `Ringkasan` — judul, profil, dompet, cakupan tanggal, waktu dibuat; ringkasan saldo awal, total pemasukan, total pengeluaran, arus kas bersih, saldo utama saat ini, dan jumlah transaksi; rincian pengeluaran dan pemasukan per kategori (total, jumlah transaksi, porsi).
  - `Transaksi` — kolom Tanggal, Waktu, Tipe, Kategori, Catatan, Pemasukan (IDR), Pengeluaran (IDR); urut kronologis dengan pengurut stabil (waktu, waktu dibuat, id); baris total; header dibekukan dan dilengkapi filter otomatis; nominal berupa angka Excel (bisa dijumlahkan) dengan pemisah ribuan; catatan seperti `=...` disimpan sebagai teks biasa, bukan formula.
- **PDF** (`poketto-laporan-YYYY-MM-DD.pdf`) A4:
  - Halaman pertama: kop ungu dengan judul, profil, dompet, cakupan data, waktu dibuat, dan zona waktu; empat kartu ringkasan (Pemasukan, Pengeluaran, Arus Kas, Saldo Utama); rincian per kategori (Pengeluaran lalu Pemasukan); tabel daftar transaksi dengan nominal berwarna (`+` hijau, `-` merah).
  - Tabel panjang otomatis berlanjut ke halaman berikutnya dengan header tabel berulang, header halaman, dan footer nomor “Halaman X dari Y”.
  - Tanda kutip/garis pisah tipografis dinormalkan dan karakter di luar cakupan font bawaan PDF (mis. emoji) dibuang agar teks tetap rapi.

---

## 8. Deploy Web ke Cloudflare Pages

Nama proyek Cloudflare Pages menentukan alamat bawaan: proyek bernama `poketto` otomatis mendapat **`https://poketto.pages.dev`** (gratis, tanpa perlu beli domain). Jika nama itu sudah dipakai akun lain, pilih nama lain (mis. `poketto-app` → `poketto-app.pages.dev`) atau pasang domain sendiri lewat **Custom domains**. Jangan menambahkan `poketto.pages.dev` sebagai custom domain — itu sudah menjadi alamat bawaan proyek.

> **Penting:** `VITE_*` ditanam saat build, bukan dibaca saat runtime. Pastikan build produksi memakai kredensial Supabase produksi.

### Opsi A — Direct Upload dengan Wrangler (tanpa Git, paling cepat)

Cocok dengan kondisi repo ini yang belum memakai Git.

```powershell
# 1. isi apps/web/.env.local dengan kredensial Supabase (file ini gitignored)
#    VITE_SUPABASE_URL=https://<ref>.supabase.co
#    VITE_SUPABASE_ANON_KEY=<publishable/anon key>
#    VITE_ENABLE_DEMO=false

# 2. build PWA
npm run build

# 3. login sekali (membuka browser), lalu deploy
npx wrangler@latest login
npx wrangler@latest pages deploy apps/web/dist --project-name poketto
```

- Deploy pertama membuat proyek `poketto` di akun Cloudflare Anda dan menerbitkannya di `https://poketto.pages.dev`.
- Setiap kali kode atau `.env.local` berubah: jalankan ulang `npm run build` lalu `npx wrangler pages deploy apps/web/dist --project-name poketto`.
- Hanya gunakan **anon/publishable key** di `VITE_SUPABASE_ANON_KEY`; jangan pernah menaruh `service_role`/secret key di aplikasi web.

### Opsi B — Integrasi Git (deploy otomatis setiap push)

1. Push repo ke GitHub/GitLab (`.env*` dan folder native Android/iOS sudah diabaikan `.gitignore`).
2. Cloudflare Dashboard → **Workers & Pages → Create → Pages → Connect to Git** → pilih repo.
3. Pengaturan build:
   - **Framework preset**: None / Vite
   - **Root directory**: root repo (kosongkan / `/`) — jangan `apps/web`, karena npm workspace harus di-install dari root
   - **Build command**: `npm run build`
   - **Build output directory**: `apps/web/dist`
   - **Environment variables** (Production dan Preview): `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `VITE_ENABLE_DEMO=false`, `NODE_VERSION=22`
   - **Project name**: `poketto` → `https://poketto.pages.dev`

### Setelah deploy (kedua opsi)

1. **Supabase → Authentication → URL Configuration**: isi **Site URL** = `https://poketto.pages.dev` dan tambahkan `https://poketto.pages.dev` (atau `https://poketto.pages.dev/**`) ke **Redirect URLs**; untuk pengembangan lokal tetap sertakan `http://localhost:5173`. Alur OTP tidak bergantung pada redirect, tetapi ini membuat konfigurasi konsisten.
2. Uji di `https://poketto.pages.dev`: daftar akun → OTP → login → sinkronisasi. PWA bisa diinstal lewat menu “Install app”/“Tambahkan ke Layar Utama” di Chrome/Edge/Safari.
3. PWA memakai `registerType: 'autoUpdate'` dan Workbox `navigateFallback: 'index.html'` sehingga rute SPA tetap bekerja setelah reload; aset di-precache untuk pemakaian offline. Setelah deploy baru, muat ulang sekali agar service worker memperbarui cache.
4. Jika nanti memakai domain sendiri (mis. `poketto.id`), tambahkan lewat **Custom domains** di proyek Pages, lalu perbarui **Site URL/Redirect URLs** di Supabase.

`apps/web/public/` berisi ikon yang dirujuk manifest (`icons/icon-192.png`, `icons/icon-512.png`, `icons/icon-maskable-512.png`, `icons/apple-touch-icon.png`) dan `favicon.svg`. Untuk mengubah desain ikon, edit `apps/web/scripts/generate-icons.mjs` lalu jalankan `npm run icons -w @poketto/web`.

---

## 9. Aplikasi Mobile (Capacitor)

Satu basis kode web dibungkus untuk Android dan iOS; fitur, UI, penyimpanan lokal (IndexedDB di WebView), dan sinkronisasi identik dengan web.

Konfigurasi di `apps/web/capacitor.config.ts`:

- `appId: 'id.poketto.app'` (ubah bila perlu sebelum rilis pertama)
- `appName: 'Poketto'`
- `webDir: 'dist'`

### 9.1 Sekali saja: tambahkan platform native

```powershell
cd apps\web
# pastikan apps/web/.env.local sudah berisi kredensial Supabase produksi
npx cap add android
npx cap add ios      # hanya di macOS
```

Folder `apps/web/android/` dan `apps/web/ios/` saat ini tercantum di `.gitignore`. Jika ingin menyimpan proyek native di Git (umum untuk rilis Play/App Store), hapus kedua entri tersebut dari `.gitignore`.

### 9.2 Build & sinkronisasi

```powershell
# dari root
npm run cap:android -w @poketto/web   # build web → cap sync android → buka Android Studio
npm run cap:ios -w @poketto/web       # build web → cap sync ios → buka Xcode (macOS)
```

Atau manual: `npm run build -w @poketto/web` lalu `npx cap sync android` / `npx cap sync ios`. Ulangi setiap kali kode web atau variabel `VITE_*` berubah.

### 9.3 Android

- Prasyarat: Android Studio (SDK & platform terbaru), JDK yang disertakan Android Studio.
- **Coba cepat / distribusi internal**: buka proyek di Android Studio lalu **Build → Build App Bundle(s)/APK(s) → Build APK(s)**, atau via Gradle:

  ```powershell
  cd apps\web\android
  .\gradlew.bat assembleDebug
  ```

  APK debug ada di `apps/web/android/app/build/outputs/apk/debug/app-debug.apk` — bisa dibagikan langsung (aktifkan “Install unknown apps”).
- **Play Store**: buat keystore rilis (`keytool`), isi konfigurasi signing di Gradle/Android Studio, naikkan `versionCode`/`versionName`, build **Android App Bundle** (`.\gradlew.bat bundleRelease`), lalu unggah AAB ke Play Console (Internal testing dulu, kemudian Production). Siapkan ikon adaptive, screenshot, Data safety, dan URL kebijakan privasi (hapus akun tersedia di dalam aplikasi).
- Ikon/splash native dibuat dengan Android Studio (Image Asset Studio) atau `@capacitor/assets`; ikon PWA di `public/icons` tidak otomatis dipakai sebagai launcher icon native.

### 9.4 iOS

- **Wajib macOS + Xcode + CocoaPods** (`sudo gem install cocoapods` atau via Homebrew). Build iOS tidak dapat dilakukan di Windows.
- Jalankan `npm run cap:ios -w @poketto/web`, di Xcode pilih proyek **App**, atur **Signing & Capabilities** (Team Apple ID, bundle identifier `id.poketto.app`), pilih perangkat/simulator, lalu Run.
- **Distribusi internal**: dengan Apple ID gratis, aplikasi bisa dipasang langsung ke iPhone terdaftar (berlaku terbatas, mis. 7 hari); atau via TestFlight/App Store dengan keanggotaan Apple Developer Program berbayar. Arsipkan lewat **Product → Archive** → App Store Connect.
- Info.plist (nama aplikasi, izin) dapat disesuaikan di Xcode. Aplikasi tidak meminta izin sensitif selain akses jaringan.

### 9.5 Catatan mobile

- `localhost`/WebView Capacitor memakai skema `https://localhost` (Android) dan `capacitor://localhost` (iOS); pastikan keduanya ada di daftar Redirect URL Supabase.
- Panggilan RPC/Edge Function, Auth, dan PostgREST berjalan di atas HTTPS.
- Setelah mengubah konfigurasi native (ikon, nama, izin), lakukan `npx cap sync` ulang.

---

## 10. Pengujian

```powershell
npm run typecheck
npm test
npm run build
```

Unit test yang tersedia (58 tes):

- `packages/db/src/money.test.ts` — format IDR (termasuk signed & ringkas), sanitasi/pengelompokan input nominal, validasi skema zod transaksi/kategori/profil.
- `packages/db/src/finance.test.ts` — saldo (termasuk transaksi bertanggal masa depan & tombstone), ringkasan periode, distribusi kategori (termasuk kategori terhapus & kategori sistem), filter riwayat, bucket tren, rentang periode minggu/bulan/kuartal/tahun, konversi tanggal-waktu lokal.
- `apps/web/src/lib/report.test.ts` — model laporan bersama (ringkasan saldo/arus kas, rincian kategori, cakupan tanggal, urutan deterministik, fallback nama kategori, format persen).
- `apps/web/src/lib/exportExcel.test.ts` — struktur lembar Ringkasan & Transaksi, angka/format, catatan berawalan `=` tetap teks, kondisi tanpa transaksi, dan berkas `.xlsx` valid (zip).
- `apps/web/src/lib/exportPdf.test.ts` — sanitasi teks WinAnsi, PDF valid satu halaman, paginasi daftar transaksi panjang, dan kondisi tanpa transaksi.
- `apps/web/src/lib/deleteAccount.test.ts` — pemanggilan RPC `delete_my_account`, fallback Edge Function, pesan saat keduanya belum tersedia, serta error sesi/jaringan.
- `apps/web/src/lib/accountLookup.test.ts` — RPC `account_exists` (akun ada/tidak ada, normalisasi email) dan fallback `unknown` saat migrasi belum terpasang, error server, atau jaringan gagal.
- `apps/web/src/lib/authErrors.test.ts` — pemetaan error Supabase ke bahasa Indonesia: kredensial salah mengarahkan ke pendaftaran, deteksi `invalid_credentials`, pesan kata sandi salah, verifikasi email, rate limit, dan jaringan.
- `apps/web/src/lib/sync/engine.test.ts` — antrean offline, idempotensi/upsert (termasuk retry push yang sudah diterapkan tapi belum terkonfirmasi), penggabungan edit beruntun, prioritas push (kategori sebelum transaksi; tombstone setelah transaksi), konflik LWW (push & pull), error permanen tidak memblokir item lain, retry manual, penghapusan lokal untuk data yang belum pernah tersinkron, edit lokal saat push sedang berjalan, dan saldo dari buku besar.

Verifikasi end-to-end yang disarankan sebelum rilis (dengan proyek Supabase sungguhan): daftar → OTP → verifikasi, login, lupa kata sandi, sinkronisasi dua perangkat, mode pesawat saat menambah/mengubah transaksi lalu online kembali, keluar akun dengan perubahan tertunda, ekspor, dan hapus akun.

---

## 11. Troubleshooting

| Gejala | Penyebab & solusi |
| --- | --- |
| Layar **Setup** / “Supabase belum dikonfigurasi” | `apps/web/.env.local` belum ada, masih berisi placeholder `YOUR-PROJECT-REF`/`YOUR-ANON-PUBLIC-KEY`, atau server dev belum dijalankan ulang setelah mengubah env. |
| Email OTP tidak pernah sampai | SMTP bawaan belum mendukung pengiriman ke pengguna umum → atur SMTP kustom. Pastikan juga template Confirm signup/Reset password memakai `{{ .Token }}`, bukan hanya tautan. |
| Email verifikasi / reset sandi hanya berisi tautan, tidak ada kode 6 digit | Template email masih bawaan Supabase (`{{ .ConfirmationURL }}`, hanya link). Buka **Authentication → Emails → Templates** → ganti tab **Confirm sign up** dan **Reset password** dengan template `{{ .Token }}` di §4.2 → **Save**. Email lama tidak berubah; daftar/ulang sandi lagi untuk mendapatkan kode. |
| Template email tidak bisa diedit / muncul `entitlement_required` | Proyek paket Free yang dibuat sejak 3 Juni 2026 masih memakai layanan email bawaan → atur SMTP kustom dulu di **Authentication → Emails → SMTP Settings**, lalu edit template di **Authentication → Emails → Templates**. |
| SMTP kustom sudah diisi tapi email tidak masuk | 1) Pastikan toggle **Enable Custom SMTP** aktif dan sudah **Save**. 2) Cek **Logs → Auth Logs** ([tautan](https://supabase.com/dashboard/project/_/logs/auth-logs)) untuk error dari Supabase. 3) Cek **Transactional → Logs** di Brevo ([app-smtp.brevo.com/log](https://app-smtp.brevo.com/log)): kalau tidak ada entri sama sekali, Supabase belum berhasil menghubungi Brevo (host/port/username/key salah, atau Confirm email mati); kalau ada entri status *blocked/error*, baca alasannya (paling sering **sender belum Verified** di Brevo). 4) Pastikan Sender email di Supabase sama persis dengan sender yang berstatus **Verified** di **Brevo → Senders**. 5) Jika Brevo mencatat *delivered* tapi email tetap tidak ada, periksa Spam/Promosi/Semua Mail — sender `@gmail.com` lewat Brevo sering masuk Spam; pertimbangkan Gmail SMTP (Opsi A) atau domain sendiri. |
| “Kode verifikasi salah atau sudah kedaluwarsa” padahal kode benar | Kode dari template lama (`{{ .ConfirmationURL }}`) atau sudah melewati Email OTP Expiration; kirim ulang kode setelah cooldown 45 detik. |
| Login gagal “Email not confirmed” | Akun belum diverifikasi → aplikasi otomatis membuka langkah verifikasi; masukkan kode atau kirim ulang. |
| Login dengan email yang belum terdaftar hanya menampilkan “Email atau kata sandi salah…” dan tidak langsung pindah ke formulir pendaftaran | Migrasi `20261228000002_account_exists.sql` belum dijalankan di proyek Supabase (aplikasi memakai pesan cadangan + tombol **Daftar sekarang**). Jalankan file tersebut di SQL Editor; tidak perlu deploy ulang. |
| Login email terdaftar menampilkan “Kata sandi salah” padahal yakin benar | Periksa kapitalisasi/spasi kata sandi atau gunakan **Lupa kata sandi?**; bila akun baru saja didaftarkan, selesaikan dulu verifikasi OTP. |
| “Email sudah terdaftar” saat mendaftar | Email memang sudah terdaftar; gunakan Masuk atau Lupa kata sandi. |
| Sinkronisasi berhenti dengan pesan “Akses ditolak oleh kebijakan keamanan (RLS)” / “Skema server belum sesuai” | Migrasi belum diterapkan lengkap di proyek Supabase, atau baris mencoba merujuk data pengguna lain. Terapkan ulang migrasi dan periksa item bermasalah di layar Akun → **Coba Lagi & Sinkronkan**. |
| Hapus akun gagal “Fitur hapus akun belum tersedia di server…” / 404 | Migrasi `20261228000001_delete_my_account.sql` belum dijalankan di SQL Editor, dan Edge Function `delete-account` juga belum dideploy (lihat §4.1 & §4.3). |
| Hapus akun gagal “Sesi tidak valid atau akses ditolak” | Sesi login sudah kedaluwarsa atau `EXECUTE` fungsi `delete_my_account` tidak diberikan ke role `authenticated`; masuk ulang lalu jalankan ulang migrasi `20261228000001_delete_my_account.sql`. |
| Ekspor Excel/PDF gagal atau tombol terus memuat | Pastikan build terbaru sudah ter-deploy (chunk dinamis `exportExcel`/`exportPdf` ikut terunggah); muat ulang halaman sekali agar service worker memperbarui cache, lalu coba lagi saat online pertama kali. |
| Perubahan tidak terkirim saat offline | Normal: status `Pending Sync`, data aman di perangkat dan otomatis dikirim saat online. Jangan hapus data situs/aplikasi sebelum tersinkron. |
| Aplikasi masih menampilkan versi lama setelah deploy | Service worker memakai `autoUpdate`; muat ulang halaman sekali lagi atau tutup-buka PWA. Pastikan build Cloudflare memakai output `apps/web/dist` terbaru. |
| Ikon PWA perlu diubah | Edit `apps/web/scripts/generate-icons.mjs`, jalankan `npm run icons -w @poketto/web`, lalu build ulang. |
| `npm run cap:*` gagal | Pastikan `.env.local` valid, `npm run build -w @poketto/web` sukses, dan SDK/platform native sudah terpasang (iOS hanya di macOS). |

---

## 12. Batasan Saat Ini

- Mata uang tunggal IDR, satu dompet, tanpa anggaran/tujuan/multi-pengguna — sesuai PRD v0.3.
- Format angka/tanggal terkunci `id-ID`.
- Mode real memerlukan proyek Supabase yang sudah dikonfigurasi (migrasi termasuk `delete_my_account`, template OTP, SMTP). Edge Function `delete-account` hanya fallback opsional.
- Proyek native Android/iOS dan build store tidak dibuat otomatis di lingkungan Windows; ikuti langkah §9.
