export const API_BASE = import.meta.env.VITE_API_BASE ?? '/api'

const responseCache = new Map<string, unknown>()
const inflightRequests = new Map<string, Promise<unknown>>()

let authExpiredHandler: (() => void) | null = null
let authExpiredNotified = false

export function setAuthExpiredHandler(cb: (() => void) | null) {
  authExpiredHandler = cb
}

export function resetAuthExpiredGuard() {
  authExpiredNotified = false
}

function triggerAuthExpired() {
  if (authExpiredHandler && !authExpiredNotified) {
    authExpiredNotified = true
    authExpiredHandler()
  }
}

export function isJwtExpired(token: string): boolean {
  const parts = token.split('.')
  if (parts.length !== 3) return false
  try {
    const b64 = parts[1].replace(/-/g, '+').replace(/_/g, '/')
    const padded = b64 + '='.repeat((4 - (b64.length % 4)) % 4)
    const payload = JSON.parse(atob(padded)) as { exp?: unknown }
    if (typeof payload.exp === 'number' && Number.isFinite(payload.exp)) {
      return Date.now() / 1000 >= payload.exp - 15
    }
  } catch {
    return false
  }
  return false
}

export function clearApiCache(prefix?: string) {
  if (!prefix) {
    responseCache.clear()
    inflightRequests.clear()
    return
  }
  for (const k of responseCache.keys()) {
    if (k.startsWith(prefix)) responseCache.delete(k)
  }
  for (const k of inflightRequests.keys()) {
    if (k.startsWith(prefix)) inflightRequests.delete(k)
  }
}

function cachedFetch<T>(cacheKey: string, fetcher: () => Promise<T>): Promise<T> {
  if (responseCache.has(cacheKey)) {
    return Promise.resolve(responseCache.get(cacheKey) as T)
  }
  const existing = inflightRequests.get(cacheKey)
  if (existing) {
    return existing as Promise<T>
  }
  const p = fetcher()
    .then((data) => {
      responseCache.set(cacheKey, data)
      inflightRequests.delete(cacheKey)
      return data
    })
    .catch((err) => {
      inflightRequests.delete(cacheKey)
      throw err
    })
  inflightRequests.set(cacheKey, p)
  return p
}

async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, init)
  if (!res.ok) {
    if (res.status === 401 && !path.startsWith('/login') && !path.startsWith('/kulino/')) {
      triggerAuthExpired()
    }
    const err = await res.json().catch(() => ({}))
    const fallback =
      res.status === 401 || res.status === 400
        ? 'Permintaan tidak valid atau sesi telah berakhir.'
        : res.status >= 500
          ? 'Terjadi gangguan pada server. Silakan coba beberapa saat lagi.'
          : `Permintaan gagal (kode ${res.status}).`
    throw new Error((err as { error?: string }).error ?? fallback)
  }
  return res.json() as Promise<T>
}

export type LoginResponse = {
  status: boolean
  message: string
  data: { access_token: string; refresh_token: string }
  kulino?: { wstoken: string; userid: number } | null
}

export async function login(username: string, password: string) {
  resetAuthExpiredGuard()
  return api<LoginResponse>('/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password }),
  })
}

export function getCachedJson<T>(path: string, token: string): T | undefined {
  return responseCache.get(`siadin:${token}:${path}`) as T | undefined
}

export async function getJson<T>(path: string, token: string) {
  return cachedFetch(`siadin:${token}:${path}`, () =>
    api<T>(path, { headers: { Authorization: `Bearer ${token}` } })
  )
}

export async function postJson<T>(path: string, body: unknown, token: string) {
  return api<T>(path, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(body),
  })
}

export async function downloadSiadinPdf(path: string, filename: string, token: string) {
  const res = await fetch(`${API_BASE}${path}`, {
    headers: { Authorization: `Bearer ${token}` },
  })
  if (!res.ok) {
    if (res.status === 401) {
      triggerAuthExpired()
    }
    const err = await res.json().catch(() => ({}))
    throw new Error((err as { error?: string }).error ?? `Gagal mengunduh PDF (${res.status})`)
  }
  const blob = await res.blob()
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  URL.revokeObjectURL(url)
}

export type KulinoLoginResponse = {
  data: { wstoken: string; userid: number }
}

export async function kulinoLogin(username: string, password: string) {
  return api<KulinoLoginResponse>('/kulino/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password }),
  })
}

export function getCachedKulino<T>(path: string, kulinoToken: string): T | undefined {
  return responseCache.get(`kulino:${kulinoToken}:${path}`) as T | undefined
}

export async function kulinoGet<T>(path: string, kulinoToken: string) {
  return cachedFetch(`kulino:${kulinoToken}:${path}`, () =>
    api<T>(path, {
      headers: { 'X-Kulino-Token': kulinoToken },
    })
  )
}

export async function kulinoPost<T>(path: string, body: unknown, kulinoToken: string) {
  return api<T>(path, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Kulino-Token': kulinoToken,
    },
    body: JSON.stringify(body),
  })
}

export async function kulinoFetchFileBlob(fileUrl: string, kulinoToken: string): Promise<Blob> {
  const res = await fetch(`${API_BASE}/kulino/file?url=${encodeURIComponent(fileUrl)}`, {
    headers: { 'X-Kulino-Token': kulinoToken },
  })
  if (!res.ok) {
    const err = await res.json().catch(() => ({}))
    throw new Error((err as any).error ?? `gagal mengunduh file (${res.status})`)
  }
  return res.blob()
}

export async function kulinoSubmitAssignFiles(
  assignId: number,
  items: { file: File; filename: string }[],
  submitFinal: boolean,
  kulinoToken: string
) {
  const form = new FormData()
  form.append('assignid', String(assignId))
  form.append('submit', submitFinal ? '1' : '0')
  for (const it of items) {
    form.append('files', it.file)
    form.append('filenames', it.filename.trim() || it.file.name)
  }
  const res = await fetch(`${API_BASE}/kulino/assign-submit`, {
    method: 'POST',
    headers: { 'X-Kulino-Token': kulinoToken },
    body: form,
  })
  if (!res.ok) {
    const err = await res.json().catch(() => ({}))
    throw new Error((err as { error?: string }).error ?? `gagal mengirim tugas (${res.status})`)
  }
  return res.json() as Promise<{ status: boolean; itemid: number }>
}

export async function kulinoSubmitAssign(
  assignId: number,
  file: File,
  submitFinal: boolean,
  kulinoToken: string
) {
  return kulinoSubmitAssignFiles(assignId, [{ file, filename: file.name }], submitFinal, kulinoToken)
}

export const ENDPOINTS = [
  { value: 'profile', label: 'Profil' },
  { value: 'mini-profile', label: 'Mini profil' },
  { value: 'sisa-masa-studi', label: 'Sisa masa studi' },
  { value: 'grafik', label: 'Grafik' },
  { value: 'jadwal-hari-ini', label: 'Jadwal hari ini' },
  { value: 'presensi', label: 'Presensi / Kehadiran' },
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
