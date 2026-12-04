# SiAdin+ (Unofficial)

Klien web open source terpadu untuk **SiAdin Mahasiswa** dan **LMS Kulino** Universitas Dian Nuswantoro (UDINUS). Dirancang dengan antarmuka modern, cepat, dan ramah perangkat mobile.

> **Disclaimer:** Proyek ini bersifat **unofficial** (tidak berafiliasi resmi dengan UDINUS). Semua permintaan autentikasi dan data diteruskan langsung ke server resmi (`api.dinus.ac.id` & `kulino.dinus.ac.id`) tanpa menyimpan kredensial di server proyek ini.

---

## Fitur Utama

- **Dashboard Terpadu:** Ringkasan statistik akademik, sisa masa studi, jadwal kuliah mingguan, kalender akademik, grafik IPS/IPK, notifikasi presensi online aktif, pengumuman dosen, dan tenggat tugas Kulino.
- **Jadwal & Presensi Online:** Melihat jadwal hari ini, rekap kehadiran per mata kuliah, melakukan **Presensi Kuliah Online** (`online`, `matr`, `sa`), serta **Konfirmasi Realisasi RPS**.
- **Pengumuman:** Menggabungkan pengumuman dosen (termasuk tautan grup kelas/WAG), info penting, dan pengumuman resmi akademik.
- **Akademik & Unduh PDF Resmi:** Melihat KRS (beserta badge *Open Class*), KHS, Transkrip, Jadwal UTS/UAS, status kuisioner, serta mengunduh Kartu KRS, Kartu KHS, Transkrip Nilai, dan Surat Keterangan dalam format PDF.
- **Profil & Administrasi:** Biodata lengkap + edit biodata, kartu kontak **Dosen Wali** (salin email & chat WhatsApp), nomor KTM, status heregistrasi, dan kelengkapan berkas e-ticket.
- **Kulino LMS:** Integrasi Moodle Web Service dengan sub-tab kelas (**Materi & Topik**, **Tugas**, **Forum**, **Kuis & Link**), preview/unduh file materi, submit file tugas, serta baca & balas diskusi forum langsung di aplikasi.
- **Navigasi Cepat & Mobile Ready:** Quick Jump (`Ctrl+K` / `⌘K`), mode terang/gelap, serta bottom navigation bar di layar mobile.
- **API Documentation (Scalar / OpenAPI 3.1):** Tersedia langsung di `/docs` (publik tanpa login) maupun di dalam dashboard, lengkap dengan OpenAPI JSON di `/api/openapi.json`.

---

## Arsitektur & Tech Stack

| Lapisan | Teknologi |
| :--- | :--- |
| **Backend Proxy** | Go (`net/http`), kompatibel dengan local server ([cmd/local/main.go](cmd/local/main.go)) & Vercel Serverless ([api/index.go](api/index.go)) |
| **Client Integrations** | [siadin/client.go](siadin/client.go) (`api.dinus.ac.id`) & [kulino/client.go](kulino/client.go) (`kulino.dinus.ac.id` / SANTUN OAuth2) |
| **Frontend** | React 19, TypeScript, Vite, Tailwind CSS v4, shadcn/ui, Recharts, Lucide Icons |
| **API Docs** | OpenAPI 3.1 ([docs/openapi.json](docs/openapi.json)) + Scalar API Reference (`/api/docs`) |

### Kenapa Menggunakan Go & Bagaimana Alur Hubungannya?

Frontend React tidak memanggil `api.dinus.ac.id` dan `kulino.dinus.ac.id` secara langsung dari browser, melainkan melalui **Backend Go** sebagai lapisan **BFF (Backend-for-Frontend) / Proxy**:

```mermaid
flowchart LR
    FE["Frontend React + Vite\n(Browser)"] -->|"/api/* (same-origin)"| GO["Backend Go (BFF/Proxy)\napi/index.go & cmd/local/main.go"]
    GO -->|"Bearer Token\n(siadin/client.go)"| SIADIN["SiAdin API\napi.dinus.ac.id"]
    GO -->|"SANTUN OAuth2 & wstoken\n(kulino/client.go)"| KULINO["LMS Kulino\nkulino.dinus.ac.id"]
```

Alasan teknis menggunakan Go di tengah:
1. **Menghindari Blokir CORS Browser:** Server resmi kampus tidak mengizinkan request lintas-domain dari origin pihak ketiga. Dengan Go, browser cukup memanggil `/api/*` di origin yang sama (saat lokal lewat proxy Vite ke `:8080`, di produksi lewat Vercel rewrite ke `api/index.go`).
2. **Alur Login Ganda & Scraping SSO SANTUN (`kulino/client.go`):** Login ke Kulino membutuhkan alur cookie, CSRF token, halaman consent OAuth2 SANTUN, hingga ekstraksi `wstoken` dari redirect `moodlemobile://`—hal ini tidak bisa dilakukan langsung dari browser karena pembatasan CORS/redirect skema custom.
3. **Login Paralel (*Concurrency*):** Endpoint `POST /api/login` di `api/index.go` menjalankan login SiAdin dan Kulino secara bersamaan menggunakan *goroutine* (`sync.WaitGroup`), sehingga pengguna cukup login 1 kali.
4. **Proxy Unduhan PDF & Upload Tugas:** Mengalirkan file PDF resmi (`get-kartu-krs`, `get-kartu-khs`, `get-transkrip-nilai`, `get-surat`), proxy file materi Kulino, serta meneruskan upload *multipart* tugas ke Moodle webservice dengan aman.
5. **Ringan & Stateless:** Tidak ada database maupun penyimpanan kredensial—Go langsung meneruskan token di header (`Authorization: Bearer ...` dan `X-Kulino-Token`) dan berjalan dengan kode yang sama baik di server lokal (`cmd/local/main.go`) maupun Vercel Serverless Function (`api/index.go`).

### Alur 1× Login Paralel (SiAdin + Kulino SSO SANTUN)

Karena akun mahasiswa UDINUS menggunakan NIM dan password yang sama untuk SiAdin serta SSO SANTUN (pintu masuk Kulino), pengguna cukup login **satu kali** di halaman login:

```mermaid
sequenceDiagram
    participant FE as React (Browser)
    participant GO as Go Backend (/api/login)
    participant SIADIN as SiAdin API
    participant KULINO as Kulino & SSO SANTUN

    FE->>GO: POST /api/login { username, password }
    par Jalur 1: SiAdin
        GO->>SIADIN: POST /api/v1/siadin/login
        SIADIN-->>GO: access_token (JWT)
    and Jalur 2: Kulino (LoginAuto)
        GO->>KULINO: POST /login/token.php (direct)
        alt Ditolak karena SSO
            GO->>KULINO: GET /login/index.php -> SANTUN OAuth2 + CSRF
            GO->>KULINO: Submit kredensial + auto Authorize consent
            GO->>KULINO: GET /admin/tool/mobile/launch.php
            KULINO-->>GO: Redirect moodlemobile://token=... (Base64)
        end
        KULINO-->>GO: wstoken & userid
    end
    GO-->>FE: { data: access_token, kulino: { wstoken, userid } }
    Note over FE,GO: Password dibuang, browser menyimpan token di localStorage
```

Ringkasan tahapannya di `handleLogin` ([api/index.go](api/index.go)) dan `LoginAuto` ([kulino/client.go](kulino/client.go)):
1. React mengirim `{ username, password }` satu kali ke `POST /api/login`.
2. Backend Go menjalankan 2 proses secara paralel menggunakan `sync.WaitGroup`:
   - **Jalur 1 (SiAdin):** `siadin.Login` memanggil `POST api.dinus.ac.id/api/v1/siadin/login` untuk memperoleh `access_token` (JWT).
   - **Jalur 2 (Kulino — `LoginAuto`):**
     - Mencoba login langsung ke `kulino.dinus.ac.id/login/token.php`; jika ditolak (karena SSO), otomatis beralih ke `LoginViaSantun`.
     - Go membuka halaman login Kulino, mengambil URL OAuth2 **SANTUN**, mengekstrak `csrfmiddlewaretoken`, mengirim NIM & password ke SANTUN, serta otomatis menyetujui layar *Persetujuan akses* (*Authorize*) bila muncul pertama kali.
     - Setelah sesi Kulino aktif, Go memanggil `/admin/tool/mobile/launch.php?service=moodle_mobile_app`, mencegat redirect `moodlemobile://token=...`, lalu men-decode Base64 untuk memperoleh `wstoken` dan `userid`.
3. Go mengembalikan kedua token (`data.access_token` dan `kulino.wstoken`) sekaligus ke browser, lalu password tidak disimpan di mana pun. Browser menyimpan token di `localStorage` sehingga semua fitur SiAdin dan Kulino langsung dapat diakses.

---

## Menjalankan Secara Lokal

### Prasyarat
- **Go** `1.22+` (proyek ini menggunakan `go 1.26.4` di `go.mod`)
- **Node.js** `20+` & `npm`

### Langkah Instalasi & Menjalankan
```bash
# 1. Install dependensi root & frontend
npm install
npm --prefix frontend install

# 2. Jalankan backend Go (:8080) dan frontend Vite (:5173) bersamaan
npm run dev
```

Buka `http://localhost:5173` di browser.

### Perintah Lainnya
- `npm run host` — Menjalankan dev server agar bisa diakses dari perangkat lain di jaringan lokal (`--host`).
- `NIM=xxx PASS='yyy' npm run samples` — Mengambil sampel respons endpoint SiAdin dalam format tersanitasi ke folder `samples/`.
- `go build ./...` — Memastikan backend Go terkompilasi tanpa error.
- `npm --prefix frontend run build` — Type-check TypeScript dan build bundle produksi frontend.

---

## Dokumentasi API

Dokumentasi API interaktif berbasis **Scalar (OpenAPI 3.1)** tersedia pada:
- **UI di dalam aplikasi:** `/docs` atau menu **API Docs** di sidebar
- **Halaman standalone:** `GET /api/docs`
- **Spesifikasi OpenAPI JSON:** `GET /api/openapi.json`

---

## Deploy ke Vercel

Konfigurasi sudah tersedia di [vercel.json](vercel.json):
- Frontend dibuild dari `frontend/` ke `frontend/dist`.
- Seluruh rute `/api/*` diarahkan ke serverless function Go di `api/index.go`.

---

## Kontribusi

Kontribusi sangat terbuka melalui *Issue* maupun *Pull Request* di repositori GitHub:
[https://github.com/insomeniacism/siadin-unofficial](https://github.com/insomeniacism/siadin-unofficial)
