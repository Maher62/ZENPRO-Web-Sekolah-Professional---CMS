# PHASE 10.2B — SCHOOL IDENTITY, GTK & ALUMNI MEMORIES

**Product:** ZENPRO WEBSITE SEKOLAH PROFESSIONAL  
**Developer:** ZENPRO for Education  
**Creator:** Maher Zen  
**Copyright:** © 2026 Maher Zen. All Rights Reserved.

---

## 1. Arsitektur Fitur Phase 10.2B

Phase 10.2B merupakan peningkatan *in-place* (additive & backward-compatible) di atas fondasi Phase 1–10.2A yang menambahkan tiga modul utama berbasis identitas manusia dan komunitas sekolah:

1. **Sambutan Kepala Sekolah (`Principal Welcome Message`)**
   - Tampil pada halaman utama website publik segera setelah Hero Carousel dan Aplikasi Sekolah.
   - Menggunakan komposisi dua kolom pada desktop (potret lingkaran kepala sekolah di sisi kiri, sambutan resmi dan tanda tangan penutup di sisi kanan) serta susunan vertikal rapi pada mobile (foto di atas, sambutan di bawah).
   - Terintegrasi langsung dengan `school_profiles` (`section_key = 'PRINCIPAL_MESSAGE'`) dan menyinkronkan nama kepala sekolah secara otomatis dengan `school_settings.principal_name`.
   - Dikelola melalui `/admin/principal-welcome` dengan pemilih foto Media Library, pengatur *focal point* wajah, alur *draft / review / publish*, toggle tampil/sembunyi, serta pratinjau langsung Desktop & Mobile.

2. **Guru & Tenaga Kependidikan (`GTK`)**
   - Tampil pada halaman utama publik dengan filter kategori (`Semua`, `Guru`, `Tenaga Kependidikan`) dan tombol `"Lihat Semua GTK"` yang mengarah ke halaman direktori penuh `/${locale}/akademik`.
   - Setiap kartu menampilkan foto profil lingkaran 1:1, nama lengkap, jabatan/kategori, mata pelajaran/bidang tugas, cuplikan pesan inspiratif, serta modal baca profil lengkap.
   - NIP dan NUPTK bersifat opsional untuk arsip internal CMS dan **tidak pernah dikirim** ke API publik maupun dirender pada halaman publik.
   - Dikelola melalui `/admin/gtk`, `/admin/gtk/categories`, dan `/admin/gtk/pending`.

3. **Chapters & Memories Alumni**
   - Ditempatkan **tepat setelah section Guru & Tenaga Kependidikan (GTK)** pada halaman utama publik.
   - Membawa identitas editorial:
     - Judul: **Chapters & Memories**
     - Subjudul: **Alumni**
     - Deskripsi: *"Setiap perjalanan memiliki cerita, setiap kenangan memiliki tempat."*
   - Menampilkan kartu kenangan alumni dengan foto profil lingkaran 1:1 (atau avatar inisial melingkar apabila tidak mengunggah foto), nama alumni, tahun angkatan & kelulusan (opsional), kategori pesan, cuplikan pesan, modal baca penuh, serta tombol **"Bagikan Kenanganmu"** untuk pengiriman publik.
   - Dikelola dan dimoderasi melalui `/admin/alumni`, `/admin/alumni/pending`, dan `/admin/alumni/published`.

---

## 2. Migrasi Database Additive & Kompatibilitas Mundur

Migrasi additive berada di:
`prisma/migrations/20261209000004_phase10_2b_identity_gtk_alumni/migration.sql`

Prinsip keamanan migrasi:
- **Tidak menghapus** tabel, kolom, data sekolah, maupun migrasi Phase 1–10.2A.
- Menambahkan kolom baru ke `school_profiles` (`person_title`, `photo_focal_point`, `closing_signature`, `is_active`, `display_order`, `author_id`, `reviewer_id`, `rejection_reason`, `published_at`).
- Menambahkan kolom baru ke `staff_positions` (`staff_type`, `is_active`) dan menyemai kategori default Guru & Tenaga Kependidikan secara idempoten (`ON CONFLICT (code) DO NOTHING`).
- Menambahkan kolom kolaboratif ke `staff_profiles` (`user_id`, `subject_area`, `nuptk`, `photo_focal_point`, `message_id`, `message_en`, `status` dengan default `'PUBLISHED'`, `is_active` dengan default `TRUE`, `change_status`, `pending_changes_json`, `rejection_reason`, `created_by_id`, `updated_by_id`, `reviewer_id`, `published_at`). Nilai default menjaga kompatibilitas penuh dengan seluruh data dan endpoint GTK dari Phase 2–10.2A.
- Membuat tabel baru `alumni_memories` lengkap dengan relasi opsional ke `media_assets` (`ON DELETE SET NULL`) dan `users` (`reviewer_id`) serta indeks query moderasi & publikasi.

---

## 3. Matriks RBAC & Alur Moderasi Aman GTK

Seluruh izin baru bersifat granular dan tetap menggunakan 6 peran baku sistem (`SUPER_ADMIN`, `ADMIN`, `EDITOR`, `CONTRIBUTOR`, `PPDB_OPERATOR`, `COMPLAINT_HANDLER`):

| Modul | Izin Granular | Peran Default |
|---|---|---|
| **Sambutan Kepala Sekolah** | `principal_welcome.view`, `principal_welcome.edit`, `principal_welcome.publish` | `SUPER_ADMIN`, `ADMIN`, `EDITOR` (dan `view` pada `CONTRIBUTOR`) |
| **GTK** | `gtk.view`, `gtk.create`, `gtk.edit_own`, `gtk.edit_all`, `gtk.delete_own`, `gtk.delete_all`, `gtk.review`, `gtk.publish`, `gtk.manage_categories`, `gtk.manage_order` | `SUPER_ADMIN` & `ADMIN` (penuh), `EDITOR` (kelola, tinjau, terbitkan, urutkan), `CONTRIBUTOR` / Guru (`view`, `edit_own`) |
| **Alumni** | `alumni.view`, `alumni.review`, `alumni.publish`, `alumni.delete` | `SUPER_ADMIN` & `ADMIN` (penuh), `EDITOR` (`view`, `review`, `publish`) |

### Mekanisme Pengajuan Perubahan Profil Sendiri (`pending_changes_json`)
- Ketika pengguna berizin `gtk.edit_own` (misalnya Guru dengan peran `CONTRIBUTOR`) memperbarui profil miliknya yang sudah berstatus `PUBLISHED` tanpa izin `gtk.publish`, sistem **tidak langsung menimpa data publik**.
- Perubahan disimpan terpisah di kolom `pending_changes_json` dengan `change_status = 'PENDING_REVIEW'`.
- Profil publik tetap menampilkan versi terbit terakhir hingga Pengelola Konten atau Admin menyetujuinya lewat `POST /api/v1/admin/gtk/profiles/:id/review`.
- Jika disetujui (`APPROVE_PUBLISH`), seluruh field usulan digabungkan secara atomik ke profil utama dan `pending_changes_json` dikosongkan. Jika ditolak (`REJECT`), alasan tercatat dan versi publik tidak berubah.
- Percobaan mengubah profil milik orang lain oleh pengguna tanpa `gtk.edit_all` ditolak dengan HTTP `403 Forbidden`.

---

## 4. Standar Foto Profil Lingkaran & Pengaturan Focal Point

Seluruh foto profil pada tiga section Phase 10.2B (Sambutan Kepala Sekolah, Direktori GTK, dan Chapters & Memories Alumni) menerapkan komponen terpusat `CircularPortrait`:
- Rasio wajib `1:1` (`aspect-square`)
- Bentuk lingkaran penuh (`rounded-full`, `border-radius: 50%`)
- Pemotongan proporsional (`object-fit: cover`) tanpa distorsi atau pemipihan gambar
- Pengaturan titik fokus (`photoFocalPoint`): `top` (default yang disarankan untuk wajah), `center`, `left`, `right`, `bottom`
- Foto non-profil (Hero Carousel, galeri kegiatan, berita, logo sekolah) **tidak diubah** menjadi lingkaran.

---

## 5. Integrasi Media Library & Perlindungan Hapus Aset Terpakai

- Seluruh foto Sambutan Kepala Sekolah, GTK, dan unggahan foto profil Alumni menggunakan **Media Library tunggal** (`media_assets` + `LocalStorageDriver`) tanpa membuat sistem upload terpisah.
- Unggahan foto profil publik pada form Alumni otomatis divalidasi jenis berkas aslinya, diputar sesuai orientasi gambar, diubah ukurannya maksimal `800×800`, dihapus metadata lokasi/EXIF, dan dikonversi menjadi WebP hemat kuota melalui `sharp`.
- Fungsi `checkMediaAssetReferences` melindungi aset dari penghapusan tidak sengaja (mengembalikan HTTP `409 Conflict`) apabila foto masih dipakai oleh:
  - Identitas sekolah / hero slides / program / fasilitas / berita
  - **Sambutan Kepala Sekolah** (`school_profiles.media_id`)
  - **Profil GTK aktif** (`staff_profiles.photo_media_id`)
  - **Kenangan Alumni aktif** (`alumni_memories.photo_media_id`)

---

## 6. Keamanan Pengiriman Publik Alumni (`Bagikan Kenanganmu`)

Form publik Alumni dirancang ramah pengguna namun aman dari spam dan penyalahgunaan:
1. **Tanpa Data Pribadi Sensitif:** Hanya meminta Nama Alumni, Tahun Angkatan, Tahun Kelulusan (opsional), Kategori Pesan, Isi Pesan, dan Foto Profil (opsional). Tidak meminta NIK, nomor HP, alamat rumah, maupun email pribadi.
2. **Wajib Moderasi:** Setiap kiriman dari pengunjung publik selalu tersimpan dengan status `PENDING_REVIEW` dan **tidak pernah muncul di halaman publik** sebelum disetujui moderator.
3. **Perlindungan Anti-Bot & Spam:**
   - Pembatasan jumlah kiriman per perangkat/jaringan dalam jendela waktu tertentu.
   - Kolom jebakan bot (*honeypot*) tersembunyi.
   - Verifikasi hitung singkat bertanda tangan server dengan masa berlaku terbatas (`GET /api/v1/public/alumni/challenge`).
4. **Sanitasi & Validasi Foto:** Seluruh teks dibersihkan dari tag HTML/skrip berbahaya, dan berkas foto diverifikasi isi aslinya sebelum diproses ulang ke WebP. Berkas HTML/SVG atau skrip yang disamarkan sebagai `.png` langsung ditolak (`400 Bad Request`).
5. **Audit Log:** Setiap kiriman publik dan keputusan moderasi tercatat pada tabel `audit_logs`.

---

## 7. Blok Visual Website Builder & Penjaga Duplikasi

Visual Website Builder diperbarui dari 21 menjadi **24 blok aktif**, menambahkan tiga blok berbasis database:
- `principal_welcome` — Sambutan Kepala Sekolah
- `gtk_directory` — Direktori Guru & Tenaga Kependidikan (GTK)
- `alumni_memories` — Chapters & Memories Alumni

Halaman utama publik memeriksa blok aktif pada halaman `home` Visual Builder sehingga setiap section hanya tampil satu kali tanpa duplikasi.

---

## 8. Panduan Singkat Pengguna

- **Admin Sekolah:** Atur Sambutan Kepala Sekolah di *School Profile → Sambutan Kepala Sekolah*, tambahkan kategori/profil GTK di menu *GTK*, tautkan akun Guru agar mereka bisa mengusulkan pembaruan profil sendiri, dan moderasi kiriman Alumni di menu *Alumni*.
- **Pengelola Konten (`EDITOR`):** Tinjau antrean *Menunggu Tinjauan* di `/admin/gtk/pending` dan `/admin/alumni/pending`, berikan catatan jika perlu revisi, atau setujui untuk tayang di beranda.
- **Guru / GTK (`CONTRIBUTOR`):** Buka `/admin/gtk` untuk melihat dan mengusulkan pembaruan foto profil, fokus wajah, bio singkat, atau pesan inspiratif untuk siswa.
- **Alumni:** Kunjungi beranda sekolah, gulir ke bagian *Chapters & Memories Alumni*, klik **Bagikan Kenanganmu**, isi pesan dan verifikasi singkat, lalu tunggu persetujuan pihak sekolah.
