# Content Automation

Aplikasi otomasi upload, penjadwalan, dan analitik YouTube lokal berbasis **Next.js + TypeScript + Drizzle ORM + PostgreSQL + Recharts** untuk mengelola antrean `ready-to-upload`, membaca performa channel, kurva retensi detik demi detik, serta diagnosa otomatis kekurangan video.

## Fitur Utama

1. **Sinkronisasi Otomatis YouTube API (Read-Only)**
   - **YouTube Data API v3**: daftar video, durasi (otomatis membedakan Shorts vs video panjang), status privasi, tag, dan pengelompokan pilar konten otomatis (`Kasus Pena`, `Investigasi Pena`, `Psikologi & Mitos`, `Kisah Pena` — bisa diubah di `src/lib/pillars.ts` atau dipilih manual per video).
   - **YouTube Analytics API v2**: views, watch time, rata-rata % ditonton, rata-rata durasi tonton, subscriber gained/lost, likes/comments/shares, tren harian 90 hari, sumber traffic 28 hari, dan **kurva retensi penonton (`audienceWatchRatio` & `relativeRetentionPerformance`)**.
2. **Diagnosa Kekurangan Channel & Video (`src/lib/insights.ts`)**
   - Menilai kekuatan **hook** (detik ke-3 untuk Shorts, detik ke-30 untuk video panjang).
   - Menandai **3 titik penurunan (drop) terbesar** pada kurva retensi dalam satuan detik agar bisa langsung dicocokkan ke naskah/visual.
   - Membandingkan kurva video terhadap **rata-rata kurva channel sendiri** dan **median video serupa di YouTube**.
   - Mengevaluasi konsistensi jadwal upload, konversi subscriber per 1.000 views, durasi video paling efektif, dan performa antar pilar.
3. **Upload & Jadwalkan Video ke YouTube (`/upload`)**
   - Otomatis membaca paket episode di folder `D:\Code\content\content\ready-to-upload` (bisa diubah lewat `READY_TO_UPLOAD_DIR` di `.env.local`), memvalidasi `Paket unggahan.json` memakai `Zod` (dengan *fallback* `Paket unggahan.md` untuk episode lama), menggabungkan deskripsi + rujukan + kredit musik CC-BY, menyediakan panel salin cepat **TikTok & IG Reels**, serta meng-upload langsung lewat *Resumable Upload* YouTube Data API v3.
   - Tersedia juga tab **Upload File Manual** untuk memilih file `.mp4` bebas dari komputer.
   - Catatan: setelah memperbarui kode ini, klik tombol **Perbarui Izin Google** di halaman `/upload` satu kali untuk mengaktifkan scope `youtube.upload` & `youtube.force-ssl`.
4. **Import CSV YouTube Studio (`/import`)**
   - Melengkapi metrik yang tidak dibuka oleh API resmi Google: **Impressions**, **CTR**, dan **Stayed to watch (vs. swiped away)**.
5. **Catatan Evaluasi & Export Laporan (`/api/export`)**
   - Catatan perbaikan per video disimpan di PostgreSQL.
   - Export seluruh ringkasan analitik ke Markdown (`/api/export`) atau JSON (`/api/export?format=json`) untuk bahan review/audit lanjutan.

---

## Cara Menjalankan di Lokal

### 1. Buat Database PostgreSQL

Pastikan service PostgreSQL di Windows sudah berjalan, lalu buat database `content_automation`:

```powershell
psql -U postgres -c "CREATE DATABASE content_automation;"
```

Sesuaikan `DATABASE_URL` di file `.env.local` bila username, password, atau port PostgreSQL kamu berbeda.

### 2. Buat OAuth Client ID di Google Cloud Console (Sekali Saja)

1. Buka [Google Cloud Console](https://console.cloud.google.com/) → buat project baru (gratis).
2. Masuk ke **APIs & Services → Library**, aktifkan **2 API** berikut:
   - **YouTube Data API v3**
   - **YouTube Analytics API**
3. Masuk ke **APIs & Services → OAuth consent screen**:
   - Pilih **External** (biarkan status di **Testing** — tidak perlu verifikasi Google untuk pemakaian lokal).
   - Pada bagian **Test users**, tambahkan alamat email akun Google pemilik channel YouTube kamu.
4. Masuk ke **APIs & Services → Credentials → Create Credentials → OAuth client ID**:
   - Application type: **Web application**
   - **Authorized redirect URIs**: `http://localhost:3000/api/auth/callback`
5. Salin **Client ID** dan **Client Secret** ke `.env.local`:

```env
DATABASE_URL=postgres://postgres:postgres@localhost:5432/content_automation
GOOGLE_CLIENT_ID=isi_client_id_kamu
GOOGLE_CLIENT_SECRET=isi_client_secret_kamu
GOOGLE_REDIRECT_URI=http://localhost:3000/api/auth/callback
```

### 3. Dorong Skema Tabel & Jalankan Aplikasi

```powershell
cd D:\Code\github.personal\content-automation
npm run db:push
npm run dev
```

Buka `http://localhost:3000`, lalu klik **Hubungkan dengan Google**. Aplikasi juga memiliki halaman panduan interaktif langsung di `http://localhost:3000` yang otomatis mengecek status `.env.local` dan koneksi PostgreSQL.

---

## Perintah Penting

| Perintah | Fungsi |
| --- | --- |
| `npm run dev` | Menjalankan server lokal di `http://localhost:3000` |
| `npm run db:push` | Membuat / memperbarui tabel PostgreSQL dari `src/db/schema.ts` |
| `npm run db:studio` | Membuka Drizzle Studio untuk melihat isi tabel PostgreSQL |
| `npm run build` | Build produksi Next.js |
| `npm run lint` | Cek ESLint |
