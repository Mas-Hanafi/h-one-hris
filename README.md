# H One HRIS — Satu Database Karyawan (Multi-Tenant Indonesian HRIS SaaS)

> **Live Demo:** [https://h-one-hris.vercel.app](https://h-one-hris.vercel.app)  
> **H One Business Suite:** Terhubung sebagai satu ekosistem portofolio bersama **[H One POS](https://h-one-pos.vercel.app)** ([Repo](https://github.com/Mas-Hanafi/h-one-pos))

**H One HRIS** adalah aplikasi HRIS SaaS modern yang menghubungkan seluruh 8 siklus kerja HR dari satu sumber data (**HRIS Core**) dengan kepatuhan regulasi Indonesia 2026 (**PP 58/2023 & PMK 168/2023 PPh 21 TER + Pasal 17 Desember**, **Permenaker 6/2016 THR**, **BPJS Kesehatan & Ketenagakerjaan plafon 2026**, **PP 35/2021**, **UU KIA 4/2024**, dan **UU PDP No. 27/2022**).

## 8 Modul Terhubung ke HRIS Core

1. **Rekrutmen ATS** — Kanban kandidat (`Applied → Screening → Interview → Offering → Hired`) dengan 1-klik **Hire → Auto-Onboarding**.
2. **Onboarding Otomatis** — Verifikasi NIK 16 digit/NPWP/Rekening & checklist 3 pilar (*Kontrak PKWT/PKWTT siap cetak*, *Akun Kerja Aktif*, *BPJS Terdaftar*) + alokasi 12 hari cuti tahunan.
3. **Absensi GPS & Selfie** — Geofencing Haversine terhadap koordinat cabang, kamera selfie WebRTC (diunggah ke **Neon Object Storage**), persetujuan eksplisit **UU PDP**, dan live feed **Neon Realtime**.
4. **Cuti & Lembur** — Ledger saldo cuti, Cuti Melahirkan (UU KIA), Unpaid Leave, dan lembur **PP 35/2021** (hari kerja maks 4 jam/hari & 18 jam/minggu; hari libur 2x/3x/4x) dengan proteksi anti self-approval (SoD).
5. **KPI & Penilaian Atasan** — Kriteria berbobot (%), skor otomatis & Grade `A/B/C/D`, plus rekomendasi bonus performa 1x bayar.
6. **Mutasi & Promosi (Effective-Dated)** — Usulan promosi/mutasi cabang/penyesuaian gaji/demosi dengan riwayat karir historis tanpa menimpa data lama.
7. **Payroll Engine Indonesia 2026** — Kalkulasi otomatis BPJS Kesehatan (plafon Rp12.000.000), JHT, JP (plafon Rp11.086.300 berlaku Maret 2026), 5 kelas risiko JKK, JKM, **PPh 21 TER A/B/C s.d. 34%**, **Pasal 17 Masa Pajak Terakhir Desember**, **THR Keagamaan**, **Slip Gaji PDF**, **Export CSV Transfer Bank**, & **Export CSV e-Bupot 21 + BPJS**.
8. **Offboarding & Exit** — Resign, Habis Kontrak PKWT (Uang Kompensasi PP 35/2021), PHK Efisiensi (Pesangon & UPMK), encashment sisa cuti, cetak **Surat Paklaring PDF**, serta **Audit Trail & Hak Subjek Data UU PDP**.

## Akun Demo RBAC (Data Dummy)
- **HR Admin (`Larasati Wibowo` — PIN `1111`):** Akses penuh 8 modul, Payroll Engine, pengaturan parameter BPJS/JKK, dan Audit Log UU PDP.
- **Manager (`Hendra Kusuma` — PIN `2222`):** Lingkup tim cabang Kemang (approval cuti/lembur bawahan, nilai KPI, usul promosi).
- **Karyawan ESS (`Bima Nugroho` — PIN `3333`):** Tampilan mobile-first untuk absensi GPS, pengajuan cuti/lembur, KPI pribadi, dan unduh slip gaji sendiri.

## Arsitektur & Tech Stack

- **Frontend (PWA):** React 19, TypeScript, Vite, Tailwind CSS v4, Dexie.js, Zustand, Vite PWA.
- **Backend & Cloud Primitives (Neon):**
  - **Lakebase Postgres** (`node-postgres` pooled di runtime + direct untuk migrasi `scripts/migrate-neon.mjs`)
  - **Neon Functions** (Hono REST API terautentikasi HMAC-SHA256 & RBAC di `neon/api.ts`)
  - **Neon Object Storage** (S3-compatible private bucket `documents` + presigned URLs 15 menit)
  - **Neon Realtime** (sealed live SQL queries sesuai cakupan role)
  - **Neon AI Gateway** (People Analytics Advisor)
- **Hosting:** Vercel Production SPA + PWA dengan HTTP Security Headers (CSP, HSTS, X-Frame-Options, Permissions-Policy).
