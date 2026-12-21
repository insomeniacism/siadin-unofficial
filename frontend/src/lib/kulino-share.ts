import type { KulinoModule } from './kulino-utils'

export const KULINO_ORIGIN = 'https://kulino.dinus.ac.id'

export type KulinoShareTarget = {
  courseId: number
  moduleId: number | null
}

/**
 * Link SiAdin+ yang membuka langsung kelas (dan modul materi/tugas di
 * dalamnya) saat dibuka, setelah penerima login. Contoh:
 * https://siadin.insm.web.id/?tab=kulino&course=645&module=33013
 */
export function buildSiadinShareUrl(
  origin: string,
  courseId: number,
  moduleId?: number | null
): string {
  const params = new URLSearchParams({ tab: 'kulino', course: String(courseId) })
  if (moduleId) params.set('module', String(moduleId))
  return `${origin.replace(/\/$/, '')}/?${params.toString()}`
}

/**
 * Link modul yang sama di Kulino asli. Memakai url bawaan modul bila ada,
 * selain itu menyusun URL Moodle standar dari modname + cmid.
 */
export function buildKulinoOriginalUrl(mod: Pick<KulinoModule, 'id' | 'modname' | 'url'>): string {
  if (mod.url && mod.url.startsWith(`${KULINO_ORIGIN}/`)) return mod.url
  return `${KULINO_ORIGIN}/mod/${mod.modname}/view.php?id=${mod.id}`
}

export function buildKulinoCourseOriginalUrl(courseId: number): string {
  return `${KULINO_ORIGIN}/course/view.php?id=${courseId}`
}

/** Membaca target share dari query string (?tab=kulino&course=..&module=..). */
export function parseKulinoShareParams(search: string): KulinoShareTarget | null {
  const params = new URLSearchParams(search)
  if (params.get('tab') !== 'kulino') return null
  const courseId = Number(params.get('course'))
  if (!Number.isInteger(courseId) || courseId <= 0) return null
  const moduleRaw = params.get('module')
  const moduleId = moduleRaw === null ? null : Number(moduleRaw)
  return {
    courseId,
    moduleId: moduleId !== null && Number.isInteger(moduleId) && moduleId > 0 ? moduleId : null,
  }
}

/** Menyinkronkan URL browser dengan kelas/modul Kulino yang sedang dibuka. */
export function syncKulinoShareUrl(courseId: number | null, moduleId?: number | null) {
  const next =
    courseId === null
      ? '/?tab=kulino'
      : `/?${new URLSearchParams({
          tab: 'kulino',
          course: String(courseId),
          ...(moduleId ? { module: String(moduleId) } : {}),
        }).toString()}`
  if (`${window.location.pathname}${window.location.search}` !== next) {
    window.history.replaceState({}, '', next)
  }
}
