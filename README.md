# H One HRIS — Satu Database Karyawan (Multi-Tenant Indonesian HRIS SaaS)

> **Live Demo:** [https://h-one-hris.vercel.app](https://h-one-hris.vercel.app)  
> **H One Business Suite:** Terhubung sebagai satu ekosistem portofolio bersama **[H One POS](https://h-one-pos.vercel.app)** ([Repo](https://github.com/Mas-Hanafi/h-one-pos))

**H One HRIS** adalah aplikasi HRIS SaaS modern yang menghubungkan seluruh 8 siklus kerja HR dari satu sumber data (**HRIS Core**) dengan kepatuhan regulasi Indonesia 2026 (**PPh 21 TER PMK 168/2023**, **BPJS Kesehatan & Ketenagakerjaan plafon 2026**, dan **UU PDP**) serta ditenagai oleh **5 layanan Neon Cloud**.

## 8 Modul Terhubung ke HRIS Core

1. **Rekrutmen ATS** — Kanban kandidat (`Applied → Screening → Interview → Offering → Hired`) dengan 1-klik **Hire → Auto-Onboarding**.
2. **Onboarding Otomatis** — Checklist 3 pilar (*Kontrak PKWT/PKWTT siap cetak*, *Akun Kerja Aktif*, *BPJS Terdaftar*) + auto-grant 12 hari cuti tahunan.
3. **Absensi GPS & Selfie** — Geofencing Haversine terhadap koordinat cabang, kamera selfie WebRTC (diunggah ke **Neon Object Storage**), mode simulasi lokasi (dalam/luar radius), consent **UU PDP**, dan live feed **Neon Realtime**.
4. **Cuti & Lembur** — Ledger saldo cuti 12 hari, Unpaid Leave, dan pengajuan lembur (UU Cipta Kerja `1/173`) dengan approval berjenjang yang langsung mengalir ke Payroll.
5. **KPI & Penilaian Atasan** — Kriteria berbobot (%), skor otomatis & Grade `A/B/C/D`, plus rekomendasi bonus performa.
6. **Mutasi & Promosi (Effective-Dated)** — Usulan promosi/mutasi cabang/kenaikan gaji dengan riwayat karir historis tanpa menimpa data lama.
7. **Payroll Engine Indonesia 2026** — Kalkulasi otomatis BPJS Kesehatan (plafon Rp12.000.000), JHT, JP (plafon Rp11.086.300 berlaku Maret 2026), JKK, JKM, **PPh 21 TER Kategori A/B/C**, snapshot immutable, **Slip Gaji PDF**, & **Export CSV Transfer Bank**.
8. **Offboarding & Exit** — Pengajuan resign, kalkulasi final pay prorata + uang sisa cuti, exit checklist (aset & revoke akun), cetak **Surat Paklaring PDF**, dan **Audit Trail UU PDP**.

## RBAC Nyata 3 Peran
- **HR Admin (`Rina Wijaya`):** Akses penuh 8 modul, Payroll Engine, AI People Analytics Advisor, dan Audit Log UU PDP.
- **Manager (`Dina Kartika`):** Lingkup tim cabang Kemang (approval cuti/lembur, nilai KPI, usul promosi).
- **Karyawan ESS (`Raka Pratama`):** Tampilan mobile-first untuk absensi GPS, pengajuan cuti/lembur, KPI pribadi, dan unduh slip gaji sendiri.

## Arsitektur & Tech Stack

- **Frontend (PWA):** React 19, TypeScript, Vite, Tailwind CSS v4, Dexie.js, Zustand, Vite PWA.
- **Backend & Cloud Primitives (Neon):**
  - **Lakebase Postgres** (`node-postgres` pooled di runtime + direct untuk migrasi `scripts/migrate-neon.mjs`)
  - **Neon Functions** (Hono REST API di `neon/api.ts`)
  - **Neon Object Storage** (S3-compatible private bucket `documents` + presigned URLs)
  - **Neon Realtime** (sealed live SQL queries untuk live feed kehadiran)
  - **Neon AI Gateway** (AI People Analytics Advisor)
- **Hosting:** Vercel Production SPA + PWA.
