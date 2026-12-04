export const KULINO_ACCENTS = [
  'bg-amber-500 dark:bg-amber-400',
  'bg-teal-600 dark:bg-teal-500',
  'bg-violet-600 dark:bg-violet-500',
  'bg-emerald-600 dark:bg-emerald-500',
  'bg-sky-600 dark:bg-sky-500',
  'bg-rose-600 dark:bg-rose-500',
] as const

export function courseColorIndex(rawKey: string, paletteLength = 6): number {
  const key = rawKey.toUpperCase().replace(/[^A-Z0-9]/g, '')
  if (!key || paletteLength <= 0) return 0
  let hash = 0
  for (let i = 0; i < key.length; i++) {
    hash = (hash * 31 + key.charCodeAt(i)) >>> 0
  }
  return hash % paletteLength
}
