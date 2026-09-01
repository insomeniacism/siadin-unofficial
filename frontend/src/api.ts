const API_BASE = import.meta.env.VITE_API_BASE ?? '/api'

async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, init)
  if (!res.ok) {
    const err = await res.json().catch(() => ({}))
    throw new Error((err as any).error ?? `request failed (${res.status})`)
  }
  return res.json() as Promise<T>
}

export type LoginResponse = {
  status: boolean
  message: string
  data: { access_token: string; refresh_token: string }
}

export async function login(username: string, password: string) {
  return api<LoginResponse>('/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password }),
  })
}

export async function getJson<T>(path: string, token: string) {
  return api<T>(path, { headers: { Authorization: `Bearer ${token}` } })
}

export const ENDPOINTS = [
  { value: 'profile', label: 'Profil' },
  { value: 'mini-profile', label: 'Mini profil' },
  { value: 'sisa-masa-studi', label: 'Sisa masa studi' },
  { value: 'grafik', label: 'Grafik' },
  { value: 'jadwal-hari-ini', label: 'Jadwal hari ini' },
  { value: 'jadwal-uts', label: 'Jadwal UTS' },
  { value: 'jadwal-uas', label: 'Jadwal UAS' },
  { value: 'krs', label: 'KRS' },
  { value: 'khs', label: 'KHS' },
  { value: 'transkrip', label: 'Transkrip' },
  { value: 'materi-ajar', label: 'Materi ajar' },
  { value: 'tagihan', label: 'Tagihan' },
  { value: 'info-pembayaran', label: 'Info pembayaran' },
  { value: 'skripsi', label: 'Skripsi' },
  { value: 'permohonan-surat', label: 'Permohonan surat' },
] as const
