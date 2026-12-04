# SiAdin+ Frontend

Antarmuka web React + TypeScript + Vite untuk **SiAdin+ (Unofficial)**.

## Struktur Utama

- `src/App.tsx` — Entry point aplikasi, manajemen sesi token, dan routing publik `/docs`
- `src/LoginPage.tsx` — Halaman login SiAdin & Kulino beserta footer open source
- `src/Dashboard.tsx` — Layout utama dengan sidebar, header, bottom navigation mobile, dan router tab
- `src/views.tsx` — Tampilan halaman SiAdin (Profil + Dosen Wali, Presensi Online + RPS, Pengumuman, KRS, KHS, Jadwal Ujian, Tagihan, Surat, Skripsi)
- `src/components/overview-view.tsx` — Halaman Dashboard utama (hero card, banner presensi aktif, pengumuman dosen, jadwal mingguan, grafik IP, deadline Kulino)
- `src/components/kulino-view.tsx` — Portal LMS Kulino (daftar kelas, sub-tab materi/tugas/forum/kuis, preview & upload tugas, balas forum)
- `src/components/api-docs-view.tsx` — Wrapper dokumentasi API interaktif Scalar (`/api/docs`)
- `src/components/site-header.tsx` — Header, breadcrumb, toggle tema gelap/terang, dan navigasi cepat (`Ctrl+K` / `⌘K`)
- `src/components/app-footer.tsx` — Footer informasi proyek open source & tautan dokumentasi API
- `src/api.ts` — Helper HTTP client, caching respons, dan unduhan PDF

## Skrip

```bash
npm run dev      # Menjalankan Vite dev server (:5173, proxy /api -> localhost:8080)
npm run build    # Type-check TypeScript (tsc -b) dan build produksi (vite build)
npm run lint     # Menjalankan linter (oxlint)
npm run preview  # Preview hasil build produksi
```
