# ZENPRO WEBSITE SEKOLAH PROFESSIONAL — Phase 10.1 Documentation
## Commercial Productization, Dynamic Branding, Hero Carousel & External App Integration

**Product Identity:** ZENPRO for Education  
**Creator:** Maher Zen  
**Copyright:** © 2026 Maher Zen. All Rights Reserved.

---

## 1. Arsitektur Instalasi Komersial (Single-School per Installation)

ZENPRO Website Sekolah Professional dirancang dengan arsitektur **Modular Monolith** (satu instalasi untuk satu sekolah) sehingga setiap sekolah memiliki:
- Database PostgreSQL tersendiri yang terisolasi.
- Penyimpanan media lokal (atau S3-compatible melalui `StorageDriver`) tersendiri.
- Identitas resmi sekolah, logo, favicon, palet warna, navigasi, hero carousel, dan tautan aplikasi eksternal yang sepenuhnya dapat dikonfigurasi melalui Admin CMS tanpa mengubah kode sumber.

> **Penting:** Data instalasi awal (`SMK AL IHSAN KRIAN`, NPSN `69990338`) **hanya** disisipkan ketika tabel `school_settings` masih kosong. Setelah sekolah mengganti nama/NPSN, menjalankan ulang seed (`npm run db:seed`) atau restart server **tidak akan** menimpa ataupun menggandakan data sekolah yang sudah dikonfigurasi.

---

## 2. Panduan Instalasi untuk Sekolah Baru

### A. Konfigurasi Environment (`.env`)
Salin `.env.example` menjadi `.env` dan isi variabel produksi berikut:
```env
NODE_ENV=production
PORT=3000
APP_URL=https://domain-sekolah-anda.sch.id
DATABASE_URL=postgresql://zenpro_user:STRONG_DB_PASSWORD@127.0.0.1:5432/zenpro_school
SESSION_SECRET=<minimal-32-karakter-acak-hex>
PII_ENCRYPTION_KEY=<64-karakter-hex-32-byte>
ALLOW_FIRST_RUN_SETUP=true
STORAGE_DRIVER=local
STORAGE_LOCAL_ROOT=./storage
```

### B. Migrasi Database (Additive & Aman)
Jalankan aplikasi atau validasi skema:
```bash
npx prisma validate
npm run build
npm run start
```
Migrator internal (`src/server/db/migrator.ts`) secara otomatis mengeksekusi seluruh file SQL pada `prisma/migrations/` secara berurutan dan idempoten, termasuk migrasi Phase 10.1 (`20261209000001_phase10_1_branding_hero_apps/migration.sql`).

### C. First-Run Setup Wizard (`/admin/login`)
1. Buka `https://domain-sekolah-anda.sch.id/admin/login`.
2. Ketika belum ada akun administrator di database, sistem otomatis menampilkan **Inisialisasi Instalasi & Super Admin**.
3. Isi nama, email, dan kata sandi kuat (minimal 10 karakter, huruf besar, huruf kecil, angka, dan simbol).
4. Klik **"Konfigurasi Identitas Sekolah Awal (Opsional)"** untuk langsung menetapkan Nama Sekolah, NPSN, Jenjang, Status (Negeri/Swasta), Kota, Provinsi, Kepala Sekolah, Kontak, Tagline, serta Warna Primer & Aksen.
5. Setelah akun `SUPER_ADMIN` berhasil dibuat, endpoint `/api/v1/auth/bootstrap` otomatis terkunci permanen. Disarankan mengubah `ALLOW_FIRST_RUN_SETUP=false` di `.env` produksi.

---

## 3. Pengelolaan Logo, Auto-Favicon & Warna Tema

Akses melalui **Admin CMS → Website Management → Identitas & Branding → Tab "Logo, Favicon & Tema Warna"**.

1. **Unggah Logo Resmi (`POST /api/v1/admin/branding/logo`)**
   - Menerima berkas gambar asli **PNG, JPG/JPEG, atau WebP** (maksimal 5 MB). Validasi dilakukan berdasarkan magic bytes dan metadata gambar (`sharp`), sehingga file SVG/HTML/skrip yang menyamar akan ditolak (`400 INVALID_IMAGE`).
   - Setiap unggahan logo otomatis menghasilkan **favicon persegi 128×128 PNG** proporsional (`fit: 'contain'` dengan latar transparan) tanpa memotong bagian logo.
   - Logo otomatis tampil di Header Publik, Footer Publik, Layar Maintenance, Halaman Login Admin, dan Sidebar Admin.
   - URL logo & favicon dilengkapi parameter cache-busting (`?v=<brandingVersion>`) sehingga tab browser langsung menampilkan ikon terbaru tanpa hard refresh manual.
2. **Pilih Logo dari Media Library (`PUT /api/v1/admin/branding/logo/select`)**
   - Administrator dapat memilih gambar berstatus `PUBLIC` yang sudah tersedia di Media Library; auto-favicon tetap dibuat ulang secara otomatis.
3. **Favicon Kustom & Revert (`POST` / `DELETE /api/v1/admin/branding/favicon/custom`)**
   - Jika sekolah ingin memakai ikon tab berbeda dari logo utama, unggah favicon kustom. Kapan saja dapat dikembalikan ke favicon otomatis dengan tombol **"Kembalikan ke Otomatis"**.
4. **Proteksi Penghapusan Media Aktif (`409 MEDIA_IN_USE`)**
   - Media yang sedang dipakai sebagai Logo, Favicon, Hero Carousel Slide, Berita, Profil, Fasilitas, Prestasi, GTK, Program Keahlian, Galeri, atau Dokumen Download dilindungi dari penghapusan tidak sengaja.
5. **Tema Warna Dinamis**
   - Default visual ZENPRO: Deep Navy (`#0B1F3A`), Royal Blue (`#1D4ED8`), Sky Blue (`#38BDF8`), gradient `linear-gradient(115deg, #0B1F3A 0%, #1D4ED8 65%, #38BDF8 100%)`.
   - Warna primer dan aksen dapat disesuaikan melalui picker hex dan langsung diterapkan via CSS custom properties (`--school-primary`, `--school-accent`, `--school-gradient`).

---

## 4. Hero Carousel / Sliding Banner (`/admin/hero-slides`)

- Mengelola slide banner beranda rasio **16:9** dengan judul & deskripsi bilingual (ID/EN), gambar dari Media Library (`PUBLIC`), dan tombol CTA opsional (internal `/...` atau eksternal `https://...`).
- Mendukung urutan slide (naik/turun), status aktif/nonaktif, autoplay 6 detik yang otomatis berhenti saat hover/focus atau saat pengguna mengaktifkan `prefers-reduced-motion`, navigasi panah, indikator titik, keyboard (`ArrowLeft`/`ArrowRight`), serta sentuhan swipe pada ponsel.
- **Anti-Konflik Visual Website Builder:** Ketika ada slide Hero Carousel aktif, blok `hero_banner` pada Visual Website Builder otomatis disupresi pada halaman beranda agar tidak muncul dua hero ganda.

---

## 5. Navigasi Dinamis & Submenu Dropdown (`/admin/menus`)

- Seluruh tautan Header (`HEADER_MAIN`), Mobile Drawer (`MOBILE_NAV`), Footer (`FOOTER_LINKS`), dan CTA (`CTA_APPS`) dibaca langsung dari PostgreSQL melalui `/api/v1/public/cms`.
- Mendukung submenu dropdown hingga **1 tingkat** dengan validasi server-side anti-siklus dan pembatasan kedalaman.
- Tautan eksternal wajib menggunakan protokol `https://` dan secara otomatis dirender dengan `rel="noopener noreferrer"`.

---

## 6. Tautan Aplikasi Eksternal Sekolah (`/admin/external-apps`)

- Mengelola tautan aplikasi pendukung sekolah (E-Learning, CBT/Ujian Online, E-Rapor, Perpustakaan Digital, Absensi, SIAKAD, dsb.).
- Pilihan penempatan (`placement`):
  - `HEADER`: Tombol pintasan pada bilah header desktop.
  - `DROPDOWN`: Menu dropdown "Aplikasi" pada header dan accordion mobile.
  - `HOMEPAGE` / `SECTION`: Kartu aplikasi terintegrasi pada beranda publik.
  - `FOOTER`: Tautan cepat di kolom footer.
- Jika belum ada aplikasi aktif untuk suatu area penempatan, bagian tersebut disembunyikan otomatis agar tampilan tetap bersih.
- Validasi ketat: wajib `https://`, menolak kredensial tertanam pada URL, dan mematuhi RBAC (`settings.update`) serta pencatatan Audit Log.

---

## 7. Upgrade Tanpa Kehilangan Data & Backup/Restore

### Upgrade dari Phase 10 ke Phase 10.1
1. Lakukan backup database dan folder `storage/` melalui **Admin CMS → Operasional, SEO & Backup** atau `pg_dump`.
2. Tarik versi terbaru kode sumber dan jalankan `npm ci && npm run build`.
3. Restart layanan (`systemctl restart zenpro-school` atau `docker compose up -d`).
4. Migrasi `20261209000001_phase10_1_branding_hero_apps` menambahkan kolom dan tabel baru menggunakan `ADD COLUMN IF NOT EXISTS` dan `CREATE TABLE IF NOT EXISTS` tanpa menyentuh tabel maupun data lama.

### Domain, HTTPS & Troubleshooting
- Gunakan Caddy Reverse Proxy (`deploy/Caddyfile`) atau Cloudflare Tunnel (`deploy/cloudflared-config.example.yml`) agar seluruh trafik berjalan di atas HTTPS.
- **Logo tidak berubah di browser?** Periksa parameter `?v=` pada URL media; jika menggunakan CDN/Cloudflare, pastikan query string diteruskan ke origin.
- **Gagal menghapus media (`409 MEDIA_IN_USE`)?** Lepaskan media tersebut terlebih dahulu dari Logo/Favicon, Hero Carousel, atau modul konten yang tercantum pada pesan galat sebelum menghapusnya.
