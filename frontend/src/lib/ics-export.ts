type CalendarEventSpec = {
  uid: string
  summary: string
  location?: string
  description?: string
  startDate: Date
  endDate: Date
  rrule?: string
}

const WEEKDAY_OFFSET_FROM_SUNDAY: Record<string, number> = {
  MINGGU: 0,
  SENIN: 1,
  SELASA: 2,
  RABU: 3,
  KAMIS: 4,
  JUMAT: 5,
  SABTU: 6,
}

const INDONESIAN_MONTHS: Record<string, number> = {
  januari: 0,
  jan: 0,
  februari: 1,
  feb: 1,
  maret: 2,
  mar: 2,
  april: 3,
  apr: 3,
  mei: 4,
  may: 4,
  juni: 5,
  jun: 5,
  juli: 6,
  jul: 6,
  agustus: 7,
  agu: 7,
  ags: 7,
  aug: 7,
  september: 8,
  sep: 8,
  sept: 8,
  oktober: 9,
  okt: 9,
  oct: 9,
  november: 10,
  nov: 10,
  desember: 11,
  des: 11,
  dec: 11,
}

function escapeIcsText(raw: string): string {
  return raw
    .replace(/\\/g, '\\\\')
    .replace(/\r?\n/g, '\\n')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
}

function pad2(n: number): string {
  return String(n).padStart(2, '0')
}

function formatLocalDateTime(dt: Date): string {
  return (
    `${dt.getFullYear()}${pad2(dt.getMonth() + 1)}${pad2(dt.getDate())}` +
    `T${pad2(dt.getHours())}${pad2(dt.getMinutes())}00`
  )
}

function formatUtcStamp(dt: Date): string {
  return (
    `${dt.getUTCFullYear()}${pad2(dt.getUTCMonth() + 1)}${pad2(dt.getUTCDate())}` +
    `T${pad2(dt.getUTCHours())}${pad2(dt.getUTCMinutes())}${pad2(dt.getUTCSeconds())}Z`
  )
}

function parseTimeRangeHm(raw: string): { startH: number; startM: number; endH: number; endM: number } | null {
  const matches = raw.match(/(\d{1,2})[.:](\d{2})/g)
  if (!matches || matches.length === 0) return null
  const [sh, sm] = matches[0].split(/[.:]/).map(Number)
  if (!Number.isFinite(sh) || !Number.isFinite(sm)) return null

  let eh = sh + 1
  let em = sm + 40
  if (matches.length > 1) {
    const [h2, m2] = matches[1].split(/[.:]/).map(Number)
    if (Number.isFinite(h2) && Number.isFinite(m2)) {
      eh = h2
      em = m2
    }
  }
  if (em >= 60) {
    eh += Math.floor(em / 60)
    em = em % 60
  }
  return { startH: sh, startM: sm, endH: eh, endM: em }
}

function nextWeekdayDate(targetDay: number, hours: number, minutes: number): Date {
  const now = new Date()
  const result = new Date(now.getFullYear(), now.getMonth(), now.getDate(), hours, minutes, 0, 0)
  const diff = (targetDay - result.getDay() + 7) % 7
  result.setDate(result.getDate() + diff)
  return result
}

function parseIndonesianDate(raw: string): { year: number; month: number; day: number } | null {
  const text = raw.trim()
  if (!text) return null

  // ISO: 2026-05-18
  const iso = text.match(/(\d{4})-(\d{1,2})-(\d{1,2})/)
  if (iso) {
    return { year: Number(iso[1]), month: Number(iso[2]) - 1, day: Number(iso[3]) }
  }

  // Numeric DMY: 18-05-2026 or 18/05/2026
  const dmy = text.match(/(\d{1,2})[-/](\d{1,2})[-/](\d{4})/)
  if (dmy) {
    return { year: Number(dmy[3]), month: Number(dmy[2]) - 1, day: Number(dmy[1]) }
  }

  // Textual Indonesian month: "Senin, 18 Mei 2026" or "18 Mei 2026"
  const named = text.toLowerCase().match(/(\d{1,2})\s+([a-z]+)\s+(\d{4})/)
  if (named) {
    const month = INDONESIAN_MONTHS[named[2]]
    if (month !== undefined) {
      return { year: Number(named[3]), month, day: Number(named[1]) }
    }
  }

  return null
}

function buildIcsContent(calName: string, events: CalendarEventSpec[]): string {
  const dtstamp = formatUtcStamp(new Date())
  const lines: string[] = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//SiAdin+//UDINUS Academic Portal//ID',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-CALNAME:${escapeIcsText(calName)}`,
    'X-WR-TIMEZONE:Asia/Jakarta',
  ]

  for (const ev of events) {
    lines.push('BEGIN:VEVENT')
    lines.push(`UID:${escapeIcsText(ev.uid)}`)
    lines.push(`DTSTAMP:${dtstamp}`)
    lines.push(`DTSTART;TZID=Asia/Jakarta:${formatLocalDateTime(ev.startDate)}`)
    lines.push(`DTEND;TZID=Asia/Jakarta:${formatLocalDateTime(ev.endDate)}`)
    if (ev.rrule) {
      lines.push(`RRULE:${ev.rrule}`)
    }
    lines.push(`SUMMARY:${escapeIcsText(ev.summary)}`)
    if (ev.location) {
      lines.push(`LOCATION:${escapeIcsText(ev.location)}`)
    }
    if (ev.description) {
      lines.push(`DESCRIPTION:${escapeIcsText(ev.description)}`)
    }
    lines.push('BEGIN:VALARM')
    lines.push('TRIGGER:-PT15M')
    lines.push('ACTION:DISPLAY')
    lines.push(`DESCRIPTION:${escapeIcsText(ev.summary)}`)
    lines.push('END:VALARM')
    lines.push('END:VEVENT')
  }

  lines.push('END:VCALENDAR')
  return lines.join('\r\n') + '\r\n'
}

function downloadIcsFile(filename: string, content: string) {
  const blob = new Blob([content], { type: 'text/calendar;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  URL.revokeObjectURL(url)
}

export function exportKrsToIcs(krsItems: Record<string, unknown>[], taLabel?: string): number {
  const events: CalendarEventSpec[] = []

  krsItems.forEach((row, rowIdx) => {
    const name = String(row.nmmk ?? 'Mata Kuliah').trim()
    const code = String(row.kdmk ?? '').trim()
    const klpk = String(row.klpk ?? '').trim()
    const sks = row.sks !== undefined && row.sks !== null ? `${String(row.sks)} SKS` : ''

    for (const idx of [1, 2, 3]) {
      const hariRaw = String(row[`hari${idx}`] ?? '').trim().toUpperCase()
      const sesiRaw = String(row[`sesi${idx}`] ?? '').trim()
      const ruang = String(row[`ruang${idx}`] ?? '').trim()
      if (!hariRaw || hariRaw === '-' || !sesiRaw) continue

      const dayNum = WEEKDAY_OFFSET_FROM_SUNDAY[hariRaw]
      const timeRange = parseTimeRangeHm(sesiRaw)
      if (dayNum === undefined || !timeRange) continue

      const startDate = nextWeekdayDate(dayNum, timeRange.startH, timeRange.startM)
      const endDate = nextWeekdayDate(dayNum, timeRange.endH, timeRange.endM)
      const descParts = [
        code ? `Kode: ${code}` : '',
        klpk ? `Kelas: ${klpk}` : '',
        sks,
        taLabel ? `TA: ${taLabel}` : '',
      ].filter(Boolean)

      events.push({
        uid: `siadin-krs-${code || rowIdx}-${idx}-${dayNum}@siadin.local`,
        summary: klpk ? `${name} (${klpk})` : name,
        location: ruang || 'Kampus UDINUS',
        description: descParts.join(' · '),
        startDate,
        endDate,
        rrule: 'FREQ=WEEKLY;COUNT=16',
      })
    }
  })

  if (events.length === 0) return 0

  const ics = buildIcsContent('Jadwal Kuliah SiAdin+', events)
  downloadIcsFile('jadwal-kuliah-siadin.ics', ics)
  return events.length
}

export function exportExamsToIcs(examRows: Record<string, unknown>[], kind: 'uts' | 'uas'): number {
  const label = kind.toUpperCase()
  const events: CalendarEventSpec[] = []

  examRows.forEach((row, rowIdx) => {
    const name = String(row.nmmk ?? 'Ujian').trim()
    const code = String(row.kdmk ?? '').trim()
    const klpk = String(row.klpk ?? '').trim()
    const ruang = String(row.ruang ?? '').trim()
    const kursi = row.no_kursi ? `Kursi ${String(row.no_kursi)}` : ''
    const location = [ruang, kursi].filter(Boolean).join(' · ')

    const pairs: { type: string; dateRaw: unknown; timeRaw: unknown }[] = [
      { type: 'Teori', dateRaw: row.t_tglhari, timeRaw: row.t_jam },
      { type: 'Praktek', dateRaw: row.p_tglhari, timeRaw: row.p_jam },
    ]

    for (const p of pairs) {
      const dateStr = String(p.dateRaw ?? '').trim()
      const timeStr = String(p.timeRaw ?? '').trim()
      if (!dateStr || !timeStr) continue

      const parsedDate = parseIndonesianDate(dateStr)
      const timeRange = parseTimeRangeHm(timeStr)
      if (!parsedDate || !timeRange) continue

      const startDate = new Date(
        parsedDate.year,
        parsedDate.month,
        parsedDate.day,
        timeRange.startH,
        timeRange.startM,
        0,
        0
      )
      const endDate = new Date(
        parsedDate.year,
        parsedDate.month,
        parsedDate.day,
        timeRange.endH,
        timeRange.endM,
        0,
        0
      )

      events.push({
        uid: `siadin-${kind}-${code || rowIdx}-${p.type.toLowerCase()}@siadin.local`,
        summary: `${label} ${p.type}: ${name}${klpk ? ` (${klpk})` : ''}`,
        location: location || 'Kampus UDINUS',
        description: [code ? `Kode: ${code}` : '', klpk ? `Kelas: ${klpk}` : '']
          .filter(Boolean)
          .join(' · '),
        startDate,
        endDate,
      })
    }
  })

  if (events.length === 0) return 0

  const ics = buildIcsContent(`Jadwal ${label} SiAdin+`, events)
  downloadIcsFile(`jadwal-${kind}-siadin.ics`, ics)
  return events.length
}
