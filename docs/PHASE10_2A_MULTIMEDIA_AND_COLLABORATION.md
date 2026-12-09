# PHASE 10.2A — MULTIMEDIA, SOCIAL MEDIA & COLLABORATIVE CONTENT MANAGEMENT

**Product Identity:** ZENPRO for Education  
**Creator:** Maher Zen  
**Copyright:** © 2026 Maher Zen. All Rights Reserved.  
**Application:** ZENPRO WEBSITE SEKOLAH PROFESSIONAL

---

## 1. Panduan Menambahkan Video YouTube

Pengelola maupun Guru Kontributor dapat menambahkan video sekolah tanpa menulis kode HTML, iframe, atau JavaScript:

1. Masuk ke dashboard CMS melalui ikon akun pribadi di sudut kanan atas website publik (`/admin/login`).
2. Buka menu **Multimedia -> Video YouTube**, lalu klik **Tambah Video YouTube**.
3. Salin link video dari YouTube dan tempel ke kolom **Tempel Link Video YouTube**. Format yang didukung:
   - `https://www.youtube.com/watch?v=...`
   - `https://youtu.be/...`
   - `https://www.youtube.com/shorts/...`
   - `https://www.youtube.com/embed/...`
4. Klik **Lihat Preview**. Sistem otomatis memvalidasi domain resmi YouTube, mengekstrak ID video, menghasilkan URL putar mode privasi (`youtube-nocookie.com`), dan mengisi saran judul bila metadata resmi tersedia.
5. Lengkapi **Judul Video**, **Deskripsi Singkat**, dan **Kategori Kegiatan**.
6. Pilih aksi sesuai peran Anda:
   - **Simpan Draft** — menyimpan sementara tanpa tampil ke publik.
   - **Ajukan Publikasi** — mengirim video ke antrean peninjauan Pengelola Konten / Administrator.
   - **Terbitkan Sekarang** — hanya tersedia bagi peran yang memiliki izin `multimedia.publish`.

---

## 2. Panduan Menambahkan Postingan Media Sosial

1. Buka menu **Multimedia -> Social Media**, lalu klik **Tambah Postingan Social Media**.
2. Tempel link postingan publik dari platform yang didukung:
   - **Instagram** (Post `/p/...` dan Reels `/reel/...`)
   - **Facebook** (Post, Video `/videos/...`, Reels, dan tautan pendek `fb.watch`)
   - **TikTok** (Video `/@username/video/...` dan tautan pendek `vm.tiktok.com` / `vt.tiktok.com`)
   - **X (Twitter)** (`x.com/.../status/...` dan `twitter.com/.../status/...`)
3. Klik **Lihat Preview**. Sistem otomatis mendeteksi platform dan jenis konten, memverifikasi domain resmi, serta menampilkan pratinjau sebelum disimpan.
4. Isi **Judul Postingan** dan **Keterangan / Ringkasan** yang informatif agar pengunjung tetap memahami isi kegiatan meskipun platform asal membatasi pratinjau langsung.
5. Klik **Simpan Draft**, **Ajukan Publikasi**, atau **Terbitkan Sekarang** (jika berwenang).

---

## 3. Panduan Guru / Kontributor Mengajukan Konten

Peran **Content Contributor (`CONTRIBUTOR`)** dirancang khusus agar guru, pembina ekstrakurikuler, atau tim dokumentasi sekolah dapat berpartisipasi secara aman:

- **Menu yang tersedia:** `Video YouTube`, `Social Media`, dan `Konten Saya`.
- **Hak akses bawaan:** membuat draft video/social media, mengedit atau menghapus draft/konten miliknya sendiri yang belum terbit, serta mengajukan konten untuk persetujuan (`PENDING_REVIEW`).
- **Batasan keamanan:** kontributor tidak dapat menerbitkan langsung tanpa persetujuan, tidak dapat mengubah/menghapus konten milik orang lain atau yang sudah terbit, dan tidak dapat mengakses pengaturan sistem, identitas sekolah, atau manajemen pengguna.
- **Revisi:** jika Pengelola Konten mengembalikan konten dengan status **Perlu Revisi**, catatan alasan akan tampil di menu **Konten Saya**. Kontributor dapat klik **Edit**, memperbaiki isi, lalu klik **Ajukan** kembali.

---

## 4. Panduan Pengelola Konten Meninjau & Menyetujui Konten

Peran **Content Editor (`EDITOR`)** dan **Administrator (`ADMIN` / `SUPER_ADMIN`)** mengelola kualitas publikasi melalui menu **Multimedia -> Menunggu Persetujuan**:

1. Buka menu **Menunggu Persetujuan** (jumlah kiriman tertunda tampil pada lencana angka).
2. Periksa judul, kategori, ringkasan, dan buka tautan asli bila perlu untuk memastikan kelayakan konten.
3. Pilih keputusan peninjauan:
   - **Terbitkan** — status berubah menjadi `PUBLISHED`, tanggal publikasi tercatat, dan konten langsung tampil di halaman publik.
   - **Tolak** — isi catatan revisi yang jelas; status berubah menjadi `REJECTED` dan dikembalikan ke kontributor.
   - **Arsip** — menurunkan konten yang sudah terbit dari halaman publik tanpa menghapus riwayat datanya.
4. Pengelola juga dapat menandai **Video Pilihan (Featured)**, mengatur urutan tampil (`displayOrder`), atau menyembunyikan sementara konten (`isVisible`).

---

## 5. Panduan Administrator Mengelola Hak Akses (RBAC)

Administrator yang memiliki izin `roles.assign` dapat menyesuaikan izin granular per peran tanpa mengubah kode program:

1. Buka menu **System Management -> Role & Permissions** (`/admin/roles`).
2. Klik **Atur Izin** pada peran yang ingin disesuaikan (misalnya `CONTRIBUTOR` atau `EDITOR`).
3. Centang atau hapus izin pada grup modul `multimedia` dan `social_media`:
   - `multimedia.view`, `multimedia.create`, `multimedia.edit_own`, `multimedia.edit_all`, `multimedia.delete_own`, `multimedia.delete_all`, `multimedia.review`, `multimedia.publish`, `multimedia.manage_order`, `multimedia.manage_featured`
   - `social_media.view`, `social_media.create`, `social_media.edit_own`, `social_media.edit_all`, `social_media.delete_own`, `social_media.delete_all`, `social_media.review`, `social_media.publish`, `social_media.manage_order`
4. Klik **Simpan Hak Akses**. Perubahan langsung ditegakkan oleh middleware backend dan dicatat pada **Audit Log**.

> Catatan keamanan: Peran `SUPER_ADMIN` dilindungi dari modifikasi izin, dan Administrator non-Super Admin tidak dapat mengeskalasi izin kritis sistem (`system.config`, `backup.manage`, `roles.assign`).

---

## 6. Dukungan Platform Embed & Keterbatasannya

| Platform | URL Didukung | Mekanisme Resmi | Keterbatasan & Fallback |
|---|---|---|---|
| **YouTube** | `youtube.com/watch`, `youtu.be`, `youtube.com/shorts`, `youtube.com/embed` | Official oEmbed + `youtube-nocookie.com` click-to-load player | Jika video dibatasi pemilik (embedding disabled) atau private, tampil kartu fallback dengan tombol **Tonton di YouTube**. |
| **Instagram** | `instagram.com/p/{code}`, `instagram.com/reel/{code}` | Official embed URL (`/embed/captioned/`) on-demand | Postingan akun private atau dibatasi Meta tidak dapat dimuat di frame; tampil kartu ringkasan + **Buka Postingan Asli**. |
| **Facebook** | `facebook.com/.../posts/...`, `facebook.com/.../videos/...`, `fb.watch/...` | Official Facebook Social Plugins (`plugins/post.php`, `plugins/video.php`) | Tautan pendek `fb.watch` dan postingan non-publik otomatis menggunakan mode kartu fallback + **Buka Postingan Asli**. |
| **TikTok** | `tiktok.com/@user/video/{id}`, `vm.tiktok.com/...`, `vt.tiktok.com/...` | Official oEmbed + TikTok official embed player (`/embed/v2/{id}`) | Tautan pendek tanpa ID video penuh menggunakan kartu fallback; konten privat diarahkan ke postingan asli. |
| **X (Twitter)** | `x.com/{user}/status/{id}`, `twitter.com/{user}/status/{id}` | Official `publish.twitter.com/oembed` + official DNT embed frame | Akun terlindungi atau dibatasi browser menampilkan kartu ringkasan + **Buka Postingan Asli**. |

---

## 7. Troubleshooting Preview Tidak Muncul

- **Pesan "URL bukan tautan resmi":** Pastikan tautan disalin langsung dari bilah alamat atau tombol Bagikan platform resmi (bukan tautan pemendek tak dikenal dan bukan kode HTML `<iframe>`).
- **Judul otomatis tidak terisi saat klik Lihat Preview:** Beberapa server jaringan sekolah atau kebijakan platform membatasi permintaan metadata oEmbed. Anda tetap dapat mengisi judul dan ringkasan secara manual dan menyimpan konten.
- **Pratinjau tidak tampil di browser pengunjung:** Pengunjung yang menggunakan pemblokir pelacak ketat dapat memblokir frame media sosial. Website secara otomatis menyediakan tombol **Buka Postingan Asli** di setiap kartu sehingga konten tetap dapat diakses.

---

## 8. Catatan Keamanan & Privasi

- **Zero Scraping & Zero Credential Harvesting:** Sistem tidak pernah melakukan scraping halaman platform pihak ketiga dan tidak meminta cookie, password, atau API key akun media sosial sekolah.
- **Validasi URL Ketat di Server:** Hanya skema `https:`/`http:` pada domain resmi yang diizinkan; skema berbahaya (`javascript:`, `data:`, `file:`), IP privat/lokal, kredensial dalam URL, serta injeksi tag HTML/iframe ditolak oleh server.
- **Proteksi Permintaan Keluar (oEmbed):** Permintaan metadata hanya diarahkan ke endpoint oEmbed resmi yang dikunci di server, tanpa mengikuti redirect, dengan batas waktu singkat (4 detik) dan batas ukuran respons 64 KB.
- **Click-to-Load & Privacy-Enhanced Mode:** Pada halaman publik, video YouTube menggunakan thumbnail lokal/resmi terlebih dahulu dan baru memuat pemutar `youtube-nocookie.com` saat diklik. Postingan media sosial juga tidak memuat skrip pihak ketiga saat halaman pertama kali dibuka, menjaga kecepatan muat dan privasi pengunjung.
- **Akses Login Pengelola Publik:** Tombol "Portal Admin" yang mencolok pada header publik diganti dengan ikon akun pribadi yang ringkas dan netral (`aria-label="Login pengelola website"`), sementara rute `/admin/login`, proteksi autentikasi, sesi, CSRF, rate limit, dan RBAC tetap aktif penuh.
