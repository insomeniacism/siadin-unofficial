#!/usr/bin/env node
// Fetch semua endpoint SiAdin pakai kredensial dari env,
// lalu sanitasi nilainya agar aman dibagikan (struktur & tipe dipertahankan).
//
// Pemakaian:
//   NIM=xxx PASS='yyy' npm run samples
//   NIM=xxx PASS='yyy' PARANOID=1 npm run samples   # angka ikut di-nol-kan
//
// Hasil: folder samples/*.json siap ditempel ke chat.
// Password & token TIDAK PERNAH ditulis ke file mana pun.

import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const BASE = 'https://api.dinus.ac.id/'
const OUT_DIR = 'samples'
const PARANOID = process.env.PARANOID === '1'

const NIM = process.env.NIM
const PASS = process.env.PASS
if (!NIM || !PASS) {
  console.error("Set env NIM dan PASS dulu. Contoh:\n  NIM=xxx PASS='yyy' npm run samples")
  process.exit(1)
}

const ENDPOINTS = [
  ['profile', 'api/v1/siadin/profile'],
  ['mini-profile', 'api/v1/siadin/get-mini-profile'],
  ['sisa-masa-studi', 'api/v1/siadin/get-sisa-masa-studi'],
  ['grafik', 'api/v1/siadin/get-grafik'],
  ['jadwal-hari-ini', 'api/v1/siadin/get-jadwal-hari-ini'],
  ['jadwal-uts', 'api/v1/siadin/get-jadwal-uts'],
  ['jadwal-uas', 'api/v1/siadin/get-jadwal-uas'],
  ['krs', 'api/v1/siadin/get-krs'],
  ['khs', 'api/v1/siadin/get-khs'],
  ['transkrip', 'api/v1/siadin/get-transkrip'],
  ['materi-ajar', 'api/v1/siadin/get-materi-ajar'],
  ['tagihan', 'api/v1/siadin/get-tagihan'],
  ['info-pembayaran', 'api/v1/siadin/get-info-pembayaranweb'],
  ['skripsi', 'api/v1/siadin/get-skripsi'],
  ['permohonan-surat', 'api/v1/siadin/get-permohonan-surat'],
  ['sertifikat-eligibility', 'api/v1/siadin/elegible-sertifikat'],
]

function maskString(s) {
  if (/^\d{4}-\d{2}-\d{2}([T ]\d{2}:\d{2}(:\d{2})?)?/.test(s)) {
    return s.replace(/\d/g, '0')
  }
  if (/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(s)) return 'user@example.com'
  if (/^https?:\/\//.test(s)) return 'https://example.com/...'
  if (/^\+?[\d\s()-]{7,}$/.test(s)) return '0000000000'
  return '<string>'
}

function sanitize(v) {
  if (typeof v === 'string') return maskString(v)
  if (typeof v === 'number') return PARANOID ? 0 : v
  if (typeof v === 'boolean') return v
  if (v === null || v === undefined) return null
  if (Array.isArray(v)) return v.map(sanitize)
  if (typeof v === 'object') {
    const out = {}
    for (const [k, val] of Object.entries(v)) out[k] = sanitize(val)
    return out
  }
  return '<unknown>'
}

async function login() {
  const res = await fetch(BASE + 'api/v1/siadin/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: NIM, password: PASS }),
  })
  if (!res.ok) throw new Error(`login gagal (HTTP ${res.status})`)
  const json = await res.json()
  const token = json?.data?.access_token
  if (!token) throw new Error('token tidak ditemukan di respons login')
  return token
}

async function fetchEndpoint(token, path) {
  const res = await fetch(BASE + path, {
    headers: { Authorization: `Bearer ${token}` },
  })
  if (!res.ok) return { __httpStatus: res.status }
  try {
    return await res.json()
  } catch {
    return { __nonJsonResponse: true }
  }
}

mkdirSync(OUT_DIR, { recursive: true })

let token
try {
  token = await login()
} catch (e) {
  console.error('Gagal login:', e.message)
  process.exit(1)
}
console.log('Login OK. Mengambil', ENDPOINTS.length, 'endpoint...')

for (const [name, path] of ENDPOINTS) {
  const raw = await fetchEndpoint(token, path)
  const safe = sanitize(raw)
  const file = join(OUT_DIR, `${name}.json`)
  writeFileSync(file, JSON.stringify(safe, null, 2))
  console.log('  ✓', name, '->', file)
}

console.log(`\nSelesai. Folder ${OUT_DIR}/ hanya berisi data tersanitasi.`)
console.log('Cek dulu isinya sebelum dibagikan.')
