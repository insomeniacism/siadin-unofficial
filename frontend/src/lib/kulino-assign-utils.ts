export type AssignConfigEntry = {
  plugin?: string
  subtype?: string
  name?: string
  value?: string
}

export type AssignConfigSummary = {
  fileEnabled: boolean
  onlineTextEnabled: boolean
  commentsEnabled: boolean
  maxFiles: number
  maxSizeBytes: number
  acceptedTypes: string
  wordLimit: number | null
}

export function parseAssignConfigs(configs?: AssignConfigEntry[]): AssignConfigSummary {
  const summary: AssignConfigSummary = {
    fileEnabled: true,
    onlineTextEnabled: false,
    commentsEnabled: true,
    maxFiles: 1,
    maxSizeBytes: 0,
    acceptedTypes: '',
    wordLimit: null,
  }
  if (!Array.isArray(configs) || configs.length === 0) return summary

  let hasFileCfg = false
  let fileEnabledVal = false

  for (const c of configs) {
    if (c.subtype !== 'assignsubmission') continue
    const plugin = c.plugin ?? ''
    const name = c.name ?? ''
    const val = String(c.value ?? '').trim()

    if (plugin === 'file' && name === 'enabled') {
      hasFileCfg = true
      fileEnabledVal = val === '1'
    } else if (plugin === 'file' && name === 'maxfilesubmissions') {
      const n = Number(val)
      if (Number.isFinite(n) && n > 0) summary.maxFiles = n
    } else if (plugin === 'file' && name === 'maxsubmissionsizebytes') {
      const n = Number(val)
      if (Number.isFinite(n) && n > 0) summary.maxSizeBytes = n
    } else if (plugin === 'file' && name === 'filetypeslist') {
      if (val && val !== '*') summary.acceptedTypes = val
    } else if (plugin === 'onlinetext' && name === 'enabled') {
      summary.onlineTextEnabled = val === '1'
    } else if (plugin === 'onlinetext' && name === 'wordlimit') {
      const n = Number(val)
      if (Number.isFinite(n) && n > 0) summary.wordLimit = n
    } else if (plugin === 'comments' && name === 'enabled') {
      summary.commentsEnabled = val !== '0'
    }
  }

  if (hasFileCfg) {
    summary.fileEnabled = fileEnabledVal
  }
  return summary
}

export function formatDurationId(absSeconds: number): string {
  const total = Math.max(0, Math.floor(absSeconds))
  if (total < 60) return 'kurang dari 1 menit'

  const days = Math.floor(total / 86400)
  const hours = Math.floor((total % 86400) / 3600)
  const minutes = Math.floor((total % 3600) / 60)

  const parts: string[] = []
  if (days > 0) parts.push(`${days} hari`)
  if (hours > 0) parts.push(`${hours} jam`)
  if (days === 0 && minutes > 0) parts.push(`${minutes} menit`)
  return parts.join(' ') || '1 menit'
}

export type DeadlineTone = 'early' | 'late' | 'remaining' | 'urgent' | 'overdue' | 'none'

export type DeadlineSummary = {
  effectiveDue: number | null
  hasExtension: boolean
  tone: DeadlineTone
  headline: string
  subtext: string
}

export function getDeadlineSummary({
  duedate,
  extensionduedate,
  submittedAt,
  hasSubmission,
  status,
  nowSec = Math.floor(Date.now() / 1000),
}: {
  duedate?: number
  extensionduedate?: number
  submittedAt?: number
  hasSubmission: boolean
  status?: string
  nowSec?: number
}): DeadlineSummary {
  const baseDue = duedate && duedate > 0 ? duedate : null
  const extDue = extensionduedate && extensionduedate > 0 ? extensionduedate : null
  const effectiveDue = extDue && (!baseDue || extDue > baseDue) ? extDue : baseDue
  const hasExtension = Boolean(extDue && baseDue && extDue > baseDue)

  if (!effectiveDue) {
    if (hasSubmission && submittedAt) {
      return {
        effectiveDue: null,
        hasExtension: false,
        tone: 'early',
        headline: status === 'draft' ? 'Draft tersimpan (tanpa tenggat waktu)' : 'Tugas telah dikumpulkan',
        subtext: 'Tugas ini tidak memiliki batas waktu pengumpulan.',
      }
    }
    return {
      effectiveDue: null,
      hasExtension: false,
      tone: 'none',
      headline: 'Tidak ada batas waktu pengumpulan',
      subtext: 'Kamu dapat mengumpulkan tugas kapan saja sebelum ditutup dosen.',
    }
  }

  if (hasSubmission && submittedAt && submittedAt > 0) {
    const diff = effectiveDue - submittedAt
    const dur = formatDurationId(Math.abs(diff))
    const prefix = status === 'draft' ? 'Draft disimpan' : 'Dikumpulkan'
    if (diff >= 0) {
      return {
        effectiveDue,
        hasExtension,
        tone: 'early',
        headline: `${prefix} ${dur} lebih awal sebelum batas waktu`,
        subtext: hasExtension ? 'Menggunakan perpanjangan tenggat waktu dosen.' : 'Tepat waktu sebelum tenggat berakhir.',
      }
    }
    return {
      effectiveDue,
      hasExtension,
      tone: 'late',
      headline: `${prefix} terlambat ${dur} setelah batas waktu`,
      subtext: 'Pengumpulan melewati batas waktu yang ditentukan.',
    }
  }

  const remaining = effectiveDue - nowSec
  const dur = formatDurationId(Math.abs(remaining))
  if (remaining >= 0) {
    const isUrgent = remaining < 86400
    return {
      effectiveDue,
      hasExtension,
      tone: isUrgent ? 'urgent' : 'remaining',
      headline: `Sisa waktu ${dur} lagi`,
      subtext: isUrgent
        ? 'Kurang dari 24 jam menuju batas waktu pengumpulan.'
        : 'Masih ada waktu untuk menyiapkan berkas tugas.',
    }
  }

  return {
    effectiveDue,
    hasExtension,
    tone: 'overdue',
    headline: `Sudah melewati batas waktu ${dur}`,
    subtext: 'Cek apakah pengumpulan terlambat masih diizinkan oleh dosen.',
  }
}

export function splitFilename(name: string): { base: string; ext: string } {
  const trimmed = name.trim()
  const dotIdx = trimmed.lastIndexOf('.')
  if (dotIdx <= 0 || dotIdx === trimmed.length - 1) {
    return { base: trimmed || 'tugas', ext: '' }
  }
  return {
    base: trimmed.slice(0, dotIdx),
    ext: trimmed.slice(dotIdx),
  }
}

export function sanitizeFilenameSegment(raw: string): string {
  return raw
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, '')
    .replace(/[^a-zA-Z0-9._-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^[-_.]+|[-_.]+$/g, '')
}

export function sanitizeFilenameBase(base: string): string {
  const cleaned = base
    .trim()
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, '')
    .replace(/\s+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^[._-]+|[._-]+$/g, '')
  return cleaned || 'tugas'
}

export function extractCourseInitials(title?: string): string {
  if (!title) return 'Matkul'
  const words = title
    .replace(/[^a-zA-Z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 0 && !['dan', 'atau', 'untuk', 'yang', 'di', 'ke'].includes(w.toLowerCase()))
  if (words.length === 0) return 'Matkul'
  if (words.length === 1) return sanitizeFilenameSegment(words[0]).slice(0, 12) || 'Matkul'
  if (words.length === 2) {
    return words.map((w) => sanitizeFilenameSegment(w).slice(0, 6)).join('-')
  }
  return words
    .slice(0, 5)
    .map((w) => w[0].toUpperCase())
    .join('')
}

function compactTaskLabel(assignName?: string): string {
  if (!assignName) return 'Tugas'
  const m = assignName.match(/(tugas|pertemuan|modul|quiz|kuis|uts|uas|praktikum|laporan)\s*(\d+)/i)
  if (m) {
    const word = m[1].charAt(0).toUpperCase() + m[1].slice(1).toLowerCase()
    return `${word}${m[2]}`
  }
  return sanitizeFilenameSegment(assignName).slice(0, 24) || 'Tugas'
}

export function buildFilenameSuggestions({
  originalName,
  courseTitle,
  courseCode,
  assignName,
  nim,
}: {
  originalName: string
  courseTitle?: string
  courseCode?: string
  assignName?: string
  nim?: string
}): { label: string; filename: string }[] {
  const { ext } = splitFilename(originalName)
  const mapelSlug = extractCourseInitials(courseTitle)
  const codeSlug = sanitizeFilenameSegment((courseCode ?? '').replace(/\./g, '')) || mapelSlug
  const taskSlug = compactTaskLabel(assignName)
  const nimSlug = sanitizeFilenameSegment((nim ?? '').trim())

  const rawCandidates: { label: string; base: string }[] = []

  if (nimSlug) {
    rawCandidates.push(
      { label: 'Mapel-Tugas-NIM', base: `${mapelSlug}-${taskSlug}-${nimSlug}` },
      { label: 'NIM_KodeMK_Tugas', base: `${nimSlug}_${codeSlug}_${taskSlug}` },
      { label: 'NIM-Mapel-Tugas', base: `${nimSlug}-${mapelSlug}-${taskSlug}` },
      { label: 'KodeMK-Tugas-NIM', base: `${codeSlug}-${taskSlug}-${nimSlug}` }
    )
  } else {
    rawCandidates.push(
      { label: 'Mapel-Tugas', base: `${mapelSlug}-${taskSlug}` },
      { label: 'KodeMK_Tugas', base: `${codeSlug}_${taskSlug}` }
    )
  }

  const seen = new Set<string>()
  const out: { label: string; filename: string }[] = []
  for (const c of rawCandidates) {
    const cleanBase = sanitizeFilenameBase(c.base)
    const filename = `${cleanBase}${ext}`
    if (!seen.has(filename.toLowerCase())) {
      seen.add(filename.toLowerCase())
      out.push({ label: c.label, filename })
    }
  }
  return out
}

export function countWords(text: string): number {
  const trimmed = text.trim()
  if (!trimmed) return 0
  return trimmed.split(/\s+/).length
}
