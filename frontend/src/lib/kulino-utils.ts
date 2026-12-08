export type KulinoContentItem = {
  type?: string
  filename?: string
  filesize?: number
  fileurl?: string
  mimetype?: string
}

export type KulinoModule = {
  id: number
  instance?: number
  name: string
  modname: string
  url?: string
  description?: string
  visible?: number
  uservisible?: boolean
  availabilityinfo?: string
  customdata?: string
  contents?: KulinoContentItem[]
  completion?: number
  completiondata?: {
    state?: number
    timecompleted?: number
  }
}

export type KulinoSection = {
  id: number
  name: string
  component?: string | null
  itemid?: number | null
  visible?: number
  uservisible?: boolean
  summary?: string
  modules?: KulinoModule[]
}

export type CourseSubsection = {
  id: number
  name: string
  modules: KulinoModule[]
}

export type CourseTopicNode = {
  id: number
  name: string
  summaryText: string
  summaryHtml: string
  notes: string[]
  notesHtml: string[]
  modules: KulinoModule[]
  subsections: CourseSubsection[]
}

export type KrsMatch = {
  kdmk: string
  klpk: string
  sks: number
  prsn_hadir: number | null
  schedules: string[]
}

export function stripHtmlCompact(raw?: string): string {
  if (!raw) return ''
  return raw
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p>/gi, '\n')
    .replace(/<\/li>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&ndash;/g, '–')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

export function cleanCourseTitle(fullname: string): { code: string; title: string } {
  const m = fullname.match(/^\s*\[([^\]]+)\]\s*(.+)$/)
  if (!m) {
    return { code: '', title: fullname.trim() }
  }
  // e.g. "20261-LPPK.U201704" -> "U201704", "20261-F12.76102" -> "F12.76102"
  const rawPrefix = m[1].replace(/^\d{5}-/, '').replace(/^LPPK\./i, '').trim()
  return { code: rawPrefix, title: m[2].trim() }
}

function normCode(s: string): string {
  return s.toUpperCase().replace(/[^A-Z0-9]/g, '')
}

export function matchSiadinKrs(
  course: { fullname: string; shortname: string },
  krsItems: Record<string, unknown>[]
): KrsMatch | null {
  if (!krsItems.length) return null
  const { code, title } = cleanCourseTitle(course.fullname)
  const normTitle = normCode(title)
  const normCourseCode = normCode(code)
  const normShort = normCode(course.shortname)

  const found =
    krsItems.find((r) => {
      const kdmk = normCode(String(r.kdmk ?? ''))
      if (!kdmk) return false
      return kdmk === normCourseCode || normShort.includes(kdmk) || normCode(course.fullname).includes(kdmk)
    }) ??
    krsItems.find((r) => {
      const nmmk = normCode(String(r.nmmk ?? ''))
      return nmmk && (nmmk === normTitle || normTitle.includes(nmmk) || nmmk.includes(normTitle))
    })

  if (!found) return null

  const schedules: string[] = []
  for (const idx of [1, 2, 3]) {
    const hari = found[`hari${idx}`]
    const sesi = found[`sesi${idx}`]
    const ruang = found[`ruang${idx}`]
    if (sesi || (hari && hari !== '-')) {
      const parts = [
        hari && hari !== '-' ? String(hari) : '',
        sesi ? String(sesi) : '',
        ruang ? `(${String(ruang)})` : '',
      ].filter(Boolean)
      if (parts.length > 0) schedules.push(parts.join(' · '))
    }
  }

  return {
    kdmk: String(found.kdmk ?? code),
    klpk: String(found.klpk ?? ''),
    sks: Number(found.sks ?? 0),
    prsn_hadir:
      found.prsn_hadir !== null && found.prsn_hadir !== undefined
        ? Number(found.prsn_hadir)
        : null,
    schedules,
  }
}

// Extract explicit UDINUS class/group codes like A11.4107, A12.6102, A18.1101, B14.1.2,
// D11.14, E12103, F11.C101, F12.D101, F12.MTR.01, K11.101, kel-4107, 902/903/904
const CLASS_CODE_REGEX =
  /\b([A-Z]\d{2}(?:[.\-_]?(?:[A-Z]{1,4}[.\-_]?\d{2,4}[A-Z]*|\d{1,2}\.\d{1,2}|\d{2,4}[A-Z]*))|kel(?:ompok)?[\s.\-_]*\d{4}|\d{3}(?:\/\d{3})+)\b/gi

export function belongsToOtherClass(title: string, myGroups: string[]): boolean {
  if (!myGroups.length || !title) return false

  const matches = title.match(CLASS_CODE_REGEX)
  if (!matches || matches.length === 0) {
    return false
  }

  const normalizedMy = myGroups.map(normCode).filter(Boolean)
  if (normalizedMy.length === 0) return false

  for (const rawHit of matches) {
    const hit = normCode(rawHit)
    if (!hit) continue
    for (const mine of normalizedMy) {
      if (
        mine === hit ||
        mine.includes(hit) ||
        hit.includes(mine)
      ) {
        return false
      }
    }
  }

  return true
}

function parseSubsectionSectionId(mod: KulinoModule): string | null {
  if (mod.customdata) {
    try {
      const parsed = JSON.parse(mod.customdata) as { sectionid?: string | number }
      if (parsed.sectionid !== undefined && parsed.sectionid !== null) {
        return String(parsed.sectionid)
      }
    } catch {
      // ignore malformed JSON
    }
  }
  return mod.instance ? String(mod.instance) : null
}

function filterModuleList(
  mods: KulinoModule[],
  myGroups: string[],
  showAll: boolean,
  onHidden: () => void
): { visibleMods: KulinoModule[]; notes: string[]; notesHtml: string[] } {
  const visibleMods: KulinoModule[] = []
  const notes: string[] = []
  const notesHtml: string[] = []
  const seenForumNames = new Set<string>()

  for (const mod of mods) {
    if (mod.modname === 'label') {
      if (!showAll && mod.uservisible === false) {
        onHidden()
        continue
      }
      const rawHtml = mod.description || mod.name || ''
      const txt = stripHtmlCompact(rawHtml)
      if (txt && txt !== '-') {
        notes.push(txt)
        notesHtml.push(rawHtml)
      }
      continue
    }

    if (!showAll) {
      if (mod.uservisible === false || belongsToOtherClass(mod.name, myGroups)) {
        onHidden()
        continue
      }
    }

    if (mod.modname === 'forum') {
      const key = mod.name.trim().toLowerCase()
      if (key === 'announcements') {
        if (seenForumNames.has(key)) continue
        seenForumNames.add(key)
      }
    }

    visibleMods.push(mod)
  }

  return { visibleMods, notes, notesHtml }
}

export function buildCourseTree(
  rawSections: KulinoSection[],
  myGroups: string[],
  showAll: boolean
): { topics: CourseTopicNode[]; hiddenCount: number } {
  const subSectionById = new Map<string, KulinoSection>()
  const subSectionByItemId = new Map<string, KulinoSection>()

  for (const sec of rawSections) {
    if (sec.component === 'mod_subsection') {
      subSectionById.set(String(sec.id), sec)
      if (sec.itemid !== null && sec.itemid !== undefined) {
        subSectionByItemId.set(String(sec.itemid), sec)
      }
    }
  }

  let hiddenCount = 0
  const topics: CourseTopicNode[] = []

  for (const sec of rawSections) {
    if (sec.component === 'mod_subsection') continue
    if (!showAll && sec.uservisible === false) {
      hiddenCount += sec.modules?.length ?? 0
      continue
    }

    const rawMods = sec.modules ?? []
    const regularMods: KulinoModule[] = []
    const subsections: CourseSubsection[] = []

    for (const mod of rawMods) {
      if (mod.modname === 'subsection') {
        if (!showAll && (mod.uservisible === false || belongsToOtherClass(mod.name, myGroups))) {
          hiddenCount++
          continue
        }
        const refId = parseSubsectionSectionId(mod)
        const childSec =
          (refId ? subSectionById.get(refId) : undefined) ??
          (mod.instance ? subSectionByItemId.get(String(mod.instance)) : undefined)

        if (!childSec) continue
        if (!showAll && childSec.uservisible === false) {
          hiddenCount += childSec.modules?.length ?? 0
          continue
        }

        const { visibleMods } = filterModuleList(
          childSec.modules ?? [],
          myGroups,
          showAll,
          () => {
            hiddenCount++
          }
        )
        if (visibleMods.length > 0) {
          subsections.push({
            id: childSec.id,
            name: mod.name || childSec.name,
            modules: visibleMods,
          })
        }
      } else {
        regularMods.push(mod)
      }
    }

    const { visibleMods, notes, notesHtml } = filterModuleList(regularMods, myGroups, showAll, () => {
      hiddenCount++
    })

    const summaryText = stripHtmlCompact(sec.summary)
    const summaryHtml = sec.summary?.trim() ?? ''
    if (visibleMods.length === 0 && subsections.length === 0 && notes.length === 0 && !summaryText) {
      continue
    }

    topics.push({
      id: sec.id,
      name: sec.name || 'Topik',
      summaryText,
      summaryHtml,
      notes,
      notesHtml,
      modules: visibleMods,
      subsections,
    })
  }

  return { topics, hiddenCount }
}
