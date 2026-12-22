# GAWEIN Back-End — RESTful API (Express.js + TypeScript + Prisma + PostgreSQL)

Layanan Back-End untuk **GAWEIN**, platform papan informasi lowongan kerja lokal dan informal Kota Cilegon (Kecamatan Citangkil, Jombang, Cibeber, dan seluruh Kota Cilegon) dengan penerapan **Privacy by Design** (UU PDP No. 27/2022), **Mode Kader** (inklusi digital RT/PKK/Karang Taruna), **Pra-Moderasi & Deteksi SE Menaker M/6/HK.04/V/2025**, serta pengamanan **OWASP Top 10:2025**.

---

## 1. Prinsip Arsitektur & Kepatuhan Regulasi

| Aspek / Regulasi | Penerapan Teknis di Back-End |
| :--- | :--- |
| **UU PDP No. 27/2022** | *Data Minimization*: tidak ada kolom NIK, KTP, KK, CV, atau koordinat GPS di skema Prisma (`prisma/schema.prisma`). Nomor WhatsApp disembunyikan setelah lowongan ditutup/kedaluwarsa, dihapus permanen **14 hari kerja** kemudian (`src/services/retention.service.ts`), dan permintaan hak subjek data (`GET/POST /api/me/data/*`) dicatat dengan SLA **3×24 jam**. |
| **Permenaker No. 18/2024 & No. 2/2015** | GAWEIN murni papan informasi (*job board*), bukan LPTKS. Wajib mencantumkan nominal upah utuh (`> 0`), periode bayar, jadwal kerja, dan rincian tugas (`src/services/validation.service.ts`). |
| **SE Menaker No. M/6/HK.04/V/2025** | Pemindaian *regex* di sisi server menandai frasa batas usia/penampilan/jenis kelamin ke antrean prioritas tinggi (`high_risk`), serta memblokir keras frasa pungutan biaya (BR-02). |
| **UU ITE & Anti-Pencemaran** | Lowongan masuk pra-moderasi sebelum tayang publik; alasan penolakan bersifat privat (hanya tampil ke pemilik di `/api/me/data`); pelaporan warga (`POST /api/jobs/:id/report`) 100% anonim tanpa mencatat IP/identitas pelapor. |
| **OWASP Top 10:2025** | **A01 RBAC** ketat (`citizen`, `kader`, `moderator_reviewer`, `moderator_admin`) & daftar publik tidak mengekspose nomor WhatsApp mentah; **A02** `helmet` + CORS + env terpisah; **A05** Zod validation + sanitasi HTML + query Prisma terparameter; **A07** rate limiting + OTP hash & attempt limit + `bcryptjs`; **A09** `AuditLog` terstruktur. |
| **Audit Etika AI (Anti-Bias)** | Daftar publik `GET /api/jobs` diurutkan **kronologis murni** tanpa skor usia atau peringkat popularitas. |

---

## 2. Struktur Folder

```text
.
├── prisma/
│   ├── schema.prisma          # Skema PostgreSQL (tanpa kolom KTP/KK/CV)
│   └── seed.ts                # Data awal selaras mockJobs.ts, Mode Kader, & Dasbor Moderasi
├── src/
│   ├── app.ts                 # Konfigurasi Express, Helmet, CORS, Rate Limit, Error Handler
│   ├── server.ts              # HTTP server & penjadwal retensi data otomatis
│   ├── config/                # Validasi .env (Zod) & singleton PrismaClient
│   ├── types/                 # Tipe API, enum wilayah Cilegon, kategori, peran JWT
│   ├── utils/                 # Normalisasi/hash/masking WhatsApp, tanggal hari kerja, sanitasi, mapper DTO
│   ├── middlewares/           # JWT Auth + RBAC, Rate Limit, Global Error Handler
│   ├── services/              # Logika bisnis: validation, otp, auth, job, report, kader, moderation, privacy, retention, telemetry
│   ├── controllers/           # Handler HTTP tipis per domain
│   ├── routes/                # Definisi endpoint RESTful `/api/*`
│   ├── jobs/runRetention.ts   # Runner CLI & interval retensi 14 hari kerja
│   └── __tests__/             # Integration test API & retensi terhadap PostgreSQL
├── docker-compose.yml         # Opsional PostgreSQL lokal untuk pengembangan offline
├── .env.example
└── package.json
```

---

## 3. Cara Menjalankan Lokal

### Prasyarat
* Node.js ≥ 20 (diuji di v24)
* PostgreSQL (Neon serverless atau lokal via `docker compose up -d`)

### Langkah Setup
```bash
# 1. Install dependensi
npm install

# 2. Salin & sesuaikan environment (isi DATABASE_URL, DIRECT_URL, JWT_SECRET, PHONE_HASH_PEPPER)
cp .env.example .env

# 3. Generate Prisma Client & sinkronkan skema ke PostgreSQL
npm run prisma:generate
npm run prisma:push

# 4. Isi data contoh (lowongan, akun kader, akun moderator, aduan awal)
npm run prisma:seed

# 5. Jalankan server API (default: http://localhost:3000/api)
npm run dev
```

### Perintah Penting
```bash
npm run typecheck      # Cek TypeScript strict
npm run test           # Jalankan unit test & integration test (Vitest + Supertest)
npm run build          # Kompilasi ke dist/
npm run retention:run  # Jalankan pembersihan retensi 14 hari kerja secara manual
```

---

## 4. Akun Uji Coba Akademik (Hasil `prisma:seed`)

* **Moderator Admin (`MOD-01`)**: ID `MOD-01`, password default `gawein-mod-2026`, peran `Moderator Admin` (bisa menyetujui/menolak, menurunkan iklan & memblokir nomor, memproses permintaan UU PDP, dan menjalankan retensi).
* **Moderator Kurasi (`MOD-02`)**: ID `MOD-02`, password default `gawein-kurasi-2026`, peran `Moderator Kurasi` (bisa meninjau antrean & menyetujui/menolak lowongan; ditolak untuk takedown/blokir permanen sesuai RBAC).
* **Kader Wilayah**: `KDR-CTK-04` (`0812-9876-5432`, Citangkil), `KDR-JMB-01` (`0813-1122-3344`, Jombang), `KDR-CBB-02` (`0815-9988-7766`, Cibeber).
* **OTP Mode (`OTP_MODE=mock`)**: Meminta OTP lewat `POST /api/auth/otp/request` mengembalikan `devOtpPreview` saat non-production; sekaligus mendukung kode simulasi prototipe UI (`4821` untuk warga/pemberi kerja, `7391` untuk Mode Kader).

---

## 5. Ringkasan Endpoint REST API (`/api`)

### Publik & Pencari Kerja
* `GET /api/health` — Cek status server & koneksi database.
* `GET /api/meta/options` — Daftar kecamatan Cilegon, kategori, periode upah, alasan laporan, dan kebijakan retensi.
* `GET /api/jobs?district=&category=&q=&page=1&limit=6` — Daftar lowongan aktif **kronologis** (tanpa nomor WhatsApp mentah).
* `GET /api/jobs/:id` — Detail lowongan (menampilkan nomor tersamar jika aktif; menyembunyikan kontak jika `expired`/`closed`; `404` jika `pending`/`rejected`).
* `POST /api/jobs/:id/contact` — Gerbang usia `18+` (`{ confirmed18Plus: true }`), mencatat telemetri non-PII, dan mengembalikan tautan `wa.me`.
* `POST /api/jobs/:id/report` — Kirim laporan pelanggaran secara **anonim** (`Meminta uang atau biaya`, `Lowongan fiktif atau penipuan`, `Diskriminasi usia atau fisik`).
* `POST /api/telemetry/events` — Pencatatan telemetri non-PII (`view_list`, `open_detail`, `apply_filter`, `no_results`).

### Autentikasi OTP & Pemberi Kerja
* `POST /api/auth/otp/request` — Minta kode OTP WhatsApp (`purpose`: `employer_post` | `kader_login` | `manage_data`).
* `POST /api/auth/otp/verify` — Verifikasi OTP → mengembalikan JWT `citizen`.
* `POST /api/jobs` *(Bearer `citizen` | `kader`)* — Pasang lowongan (wajib upah > 0, blokir pungutan biaya, tandai frasa diskriminatif sebagai `high_risk`, cek nomor terblokir).
* `PATCH /api/jobs/:id` *(Bearer `citizen`)* — Perbarui lowongan milik sendiri (otomatis masuk moderasi ulang per BR-04).
* `POST /api/jobs/:id/close` atau `DELETE /api/jobs/:id` *(Bearer `citizen`)* — Tutup lowongan mandiri & jadwalkan penghapusan nomor 14 hari kerja.

### Kelola Data Saya (UU PDP — Bearer `citizen`)
* `GET /api/me/data` — Lihat data tersimpan, status lowongan (termasuk alasan penolakan privat), & konfirmasi `identityDocumentsAndCv: "Tidak disimpan"`.
* `POST /api/me/data/update-request` — Catat permintaan pembaruan data (SLA maksimal 3×24 jam).
* `POST /api/me/data/delete-request` — Tutup seluruh lowongan aktif/menunggu, sembunyikan nomor, dan catat penghapusan data (SLA maksimal 3×24 jam).

### Mode Kader (`04`–`04F`)
* `POST /api/kader/login` — Login kader via `kaderId`, `whatsappNumber`, dan OTP → JWT `kader`.
* `POST /api/kader/citizens` *(Bearer `kader`)* — Daftarkan warga minimal 18 tahun dengan persetujuan eksplisit (tanpa KTP/KK/CV) & catat histori pendampingan.
* `GET /api/kader/recommendations?district=` *(Bearer `kader`)* — Lowongan aktif sesuai kecamatan warga.
* `POST /api/kader/share-recommendation` *(Bearer `kader`)* — Buat tautan bagikan WhatsApp ke warga.
* `POST /api/kader/jobs` *(Bearer `kader`)* — Pasang lowongan atas nama warga (wajib `residentConsentConfirmed: true`).
* `GET /api/kader/history` *(Bearer `kader`)* — Histori pendampingan oleh kader terkait.

### Ruang Moderasi (RBAC — Bearer `moderator_admin` / `moderator_reviewer`)
* `POST /api/moderation/login` — Login moderator dengan verifikasi peran RBAC.
* `GET /api/moderation/summary` — Ringkasan jumlah antrean, laporan terbuka, dan sisa SLA laporan terlama.
* `GET /api/moderation/queue` — Antrean pra-moderasi (`high_risk` diprioritaskan paling atas).
* `POST /api/moderation/queue/:id/approve` — Setujui & tayangkan lowongan selama 14 hari kalender.
* `POST /api/moderation/queue/:id/reject` — Tolak lowongan dengan alasan privat kepada pemilik.
* `GET /api/moderation/reports` — Daftar aduan masyarakat (tanpa identitas pelapor).
* `POST /api/moderation/reports/:id/dismiss` — Tutup laporan bila tidak terbukti melanggar.
* `POST /api/moderation/reports/:id/takedown` *(khusus `moderator_admin`)* — Turunkan iklan & blokir permanen nomor pemasang.
* `GET /api/moderation/audit-logs` — Jejak audit keputusan moderasi, kader, & retensi `SYSTEM`.
* `GET /api/moderation/metrics` — Metrik KPI MVP agregat (tanpa PII).
* `GET /api/moderation/data-requests` & `PATCH /api/moderation/data-requests/:id` *(khusus `moderator_admin`)* — Kelola permintaan subjek data UU PDP.
* `POST /api/moderation/retention/run` *(khusus `moderator_admin`)* — Jalankan tugas retensi & penghapusan kontak secara manual.
