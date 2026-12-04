import { useMemo, useState } from 'react'
import { toast } from 'sonner'
import {
  BookOpen,
  Calculator,
  Calendar,
  Clock,
  Code2,
  Cpu,
  Database,
  Download,
  Globe,
  Laptop,
  MapPin,
  X,
} from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { courseColorIndex } from '@/lib/course-colors'
import { exportKrsToIcs } from '@/lib/ics-export'
import { cn } from '@/lib/utils'

type ScheduleSlot = {
  id: string
  day: string
  time: string
  startMin: number
  endMin: number
  room: string
  name: string
  code: string
  klpk: string
  sks: number
  tp: string
  colorIdx: number
}

const DAYS = ['SENIN', 'SELASA', 'RABU', 'KAMIS', 'JUMAT', 'SABTU'] as const

const DAY_SHORT: Record<string, string> = {
  SENIN: 'Sen',
  SELASA: 'Sel',
  RABU: 'Rab',
  KAMIS: 'Kam',
  JUMAT: 'Jum',
  SABTU: 'Sab',
}

const DAY_FULL: Record<string, string> = {
  SENIN: 'Senin',
  SELASA: 'Selasa',
  RABU: 'Rabu',
  KAMIS: 'Kamis',
  JUMAT: 'Jumat',
  SABTU: 'Sabtu',
}

const SUBJECT_ICONS = [Code2, Database, Globe, Calculator, Cpu, BookOpen]

const CARD_PALETTES = [
  {
    box: 'border-amber-300/80 bg-amber-100/75 text-amber-950 hover:bg-amber-100 dark:border-amber-500/40 dark:bg-amber-500/15 dark:text-amber-100',
    icon: 'bg-amber-500 text-white',
    sub: 'text-amber-800/80 dark:text-amber-200/80',
  },
  {
    box: 'border-teal-300/80 bg-teal-100/70 text-teal-950 hover:bg-teal-100 dark:border-teal-500/40 dark:bg-teal-500/15 dark:text-teal-100',
    icon: 'bg-teal-600 text-white',
    sub: 'text-teal-800/80 dark:text-teal-200/80',
  },
  {
    box: 'border-violet-300/80 bg-violet-100/75 text-violet-950 hover:bg-violet-100 dark:border-violet-500/40 dark:bg-violet-500/15 dark:text-violet-100',
    icon: 'bg-violet-600 text-white',
    sub: 'text-violet-800/80 dark:text-violet-200/80',
  },
  {
    box: 'border-emerald-300/80 bg-emerald-100/75 text-emerald-950 hover:bg-emerald-100 dark:border-emerald-500/40 dark:bg-emerald-500/15 dark:text-emerald-100',
    icon: 'bg-emerald-600 text-white',
    sub: 'text-emerald-800/80 dark:text-emerald-200/80',
  },
  {
    box: 'border-sky-300/80 bg-sky-100/75 text-sky-950 hover:bg-sky-100 dark:border-sky-500/40 dark:bg-sky-500/15 dark:text-sky-100',
    icon: 'bg-sky-600 text-white',
    sub: 'text-sky-800/80 dark:text-sky-200/80',
  },
  {
    box: 'border-rose-300/80 bg-rose-100/75 text-rose-950 hover:bg-rose-100 dark:border-rose-500/40 dark:bg-rose-500/15 dark:text-rose-100',
    icon: 'bg-rose-600 text-white',
    sub: 'text-rose-800/80 dark:text-rose-200/80',
  },
]

const HOUR_PX = 68

function parseTimeRange(raw: string): { startMin: number; endMin: number } {
  const matches = raw.match(/(\d{1,2})[.:](\d{2})/g)
  if (!matches || matches.length === 0) {
    return { startMin: 8 * 60, endMin: 9 * 60 + 40 }
  }
  const toMin = (s: string) => {
    const [h, m] = s.split(/[.:]/).map(Number)
    return (h || 0) * 60 + (m || 0)
  }
  const startMin = toMin(matches[0])
  const endMin = matches.length > 1 ? toMin(matches[1]) : startMin + 100
  return {
    startMin,
    endMin: Math.max(endMin, startMin + 55),
  }
}

function getTodayName(): string {
  const idx = new Date().getDay()
  const map = ['MINGGU', 'SENIN', 'SELASA', 'RABU', 'KAMIS', 'JUMAT', 'SABTU']
  return map[idx] ?? ''
}

function getWeekDates(): Record<string, string> {
  const now = new Date()
  const jsDay = now.getDay() // 0 Sun .. 6 Sat
  const diffToMon = jsDay === 0 ? -6 : 1 - jsDay
  const monday = new Date(now)
  monday.setDate(now.getDate() + diffToMon)

  const out: Record<string, string> = {}
  DAYS.forEach((d, idx) => {
    const dt = new Date(monday)
    dt.setDate(monday.getDate() + idx)
    out[d] = String(dt.getDate()).padStart(2, '0')
  })
  return out
}

export function WeeklySchedule({
  krsItems,
  onSelectCourse,
  onOpenKulino,
}: {
  krsItems: Record<string, unknown>[]
  onSelectCourse?: () => void
  onOpenKulino?: (courseCode?: string) => void
}) {
  const [activeSlot, setActiveSlot] = useState<ScheduleSlot | null>(null)
  const today = getTodayName()
  const [mobileDay, setMobileDay] = useState<string>(() =>
    DAYS.includes(today as (typeof DAYS)[number]) ? today : 'SENIN'
  )
  const weekDates = useMemo(() => getWeekDates(), [])
  const monthLabel = useMemo(
    () =>
      new Date().toLocaleDateString('id-ID', {
        month: 'long',
        year: 'numeric',
      }),
    []
  )

  const { slotsByDay, startHour, endHour, totalSlots } = useMemo(() => {
    const map = new Map<string, ScheduleSlot[]>()
    for (const d of DAYS) map.set(d, [])

    let minH = 7
    let maxH = 18

    krsItems.forEach((row, idx) => {
      const name = String(row.nmmk ?? 'Mata Kuliah')
      const code = String(row.kdmk ?? '')
      const klpk = String(row.klpk ?? '')
      const sks = Number(row.sks ?? 0)
      const tp = String(row.tp ?? 'Kuliah')

      for (const n of [1, 2, 3]) {
        const rawDay = String(row[`hari${n}`] ?? '').trim().toUpperCase()
        const time = String(row[`sesi${n}`] ?? '').trim()
        const room = String(row[`ruang${n}`] ?? '').trim()
        if (!rawDay || rawDay === '-' || !map.has(rawDay)) continue

        const { startMin, endMin } = parseTimeRange(time)
        minH = Math.min(minH, Math.floor(startMin / 60))
        maxH = Math.max(maxH, Math.ceil(endMin / 60))

        map.get(rawDay)?.push({
          id: `${code}-${n}-${idx}`,
          day: rawDay,
          time: time || '—',
          startMin,
          endMin,
          room: room || '—',
          name,
          code,
          klpk,
          sks,
          tp,
          colorIdx: courseColorIndex(code || name, CARD_PALETTES.length),
        })
      }
    })

    for (const list of map.values()) {
      list.sort((a, b) => a.startMin - b.startMin)
    }

    const total = Array.from(map.values()).reduce((sum, l) => sum + l.length, 0)
    return { slotsByDay: map, startHour: minH, endHour: maxH, totalSlots: total }
  }, [krsItems])

  if (totalSlots === 0) {
    return (
      <div className="flex h-48 flex-col items-center justify-center gap-2 rounded-xl border border-dashed text-center">
        <BookOpen className="size-6 text-muted-foreground" />
        <p className="text-sm font-medium">Jadwal kuliah mingguan belum tersedia</p>
        <p className="text-xs text-muted-foreground">
          Jadwal akan muncul otomatis setelah KRS terisi.
        </p>
      </div>
    )
  }

  const hours = Array.from({ length: endHour - startHour + 1 }, (_, i) => startHour + i)
  const gridHeight = hours.length * HOUR_PX
  const now = new Date()
  const nowMin = now.getHours() * 60 + now.getMinutes()
  const showNowLine = nowMin >= startHour * 60 && nowMin <= (endHour + 1) * 60
  const nowTop = ((nowMin - startHour * 60) / 60) * HOUR_PX
  const nowLabel = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`

  return (
    <div className="relative flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="text-sm font-semibold capitalize">{monthLabel}</span>
          <Badge variant="outline">{totalSlots} Sesi / Minggu</Badge>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs text-muted-foreground">
            Klik blok kelas untuk melihat detail &amp; aksi cepat
          </span>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => {
              const count = exportKrsToIcs(krsItems)
              if (count > 0) {
                toast.success(`${count} sesi kuliah diekspor ke file .ics`)
              } else {
                toast.error('Belum ada jadwal kuliah yang bisa diekspor')
              }
            }}
          >
            <Download data-icon="inline-start" />
            Ekspor .ics
          </Button>
        </div>
      </div>

      {/* Mobile Day Selector + Vertical Course Cards */}
      <div className="flex flex-col gap-3 md:hidden">
        <div className="grid grid-cols-6 gap-1 rounded-xl border bg-muted/30 p-1">
          {DAYS.map((day) => {
            const count = slotsByDay.get(day)?.length ?? 0
            const selected = mobileDay === day
            const isToday = day === today
            return (
              <button
                key={day}
                type="button"
                onClick={() => setMobileDay(day)}
                className={cn(
                  'flex flex-col items-center gap-0.5 rounded-lg py-1.5 text-center transition-colors',
                  selected
                    ? 'bg-background text-foreground shadow-xs'
                    : 'text-muted-foreground hover:text-foreground'
                )}
              >
                <span className="text-[11px] font-semibold">{DAY_SHORT[day]}</span>
                <span className="text-[10px] tabular-nums opacity-80">{weekDates[day]}</span>
                <div className="mt-0.5 flex items-center gap-1">
                  {isToday && <span className="size-1.5 rounded-full bg-primary" />}
                  {count > 0 && (
                    <span className="rounded bg-primary/10 px-1 text-[9px] font-medium text-primary">
                      {count}
                    </span>
                  )}
                </div>
              </button>
            )
          })}
        </div>

        {(slotsByDay.get(mobileDay) ?? []).length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-1 rounded-xl border border-dashed py-8 text-center">
            <p className="text-sm font-medium">Tidak ada jadwal kuliah</p>
            <p className="text-xs text-muted-foreground">
              Hari {DAY_FULL[mobileDay] ?? mobileDay} bebas jadwal kelas.
            </p>
          </div>
        ) : (
          <div className="flex flex-col gap-2.5">
            {(slotsByDay.get(mobileDay) ?? []).map((slot) => {
              const palette = CARD_PALETTES[slot.colorIdx]
              const Icon = SUBJECT_ICONS[slot.colorIdx % SUBJECT_ICONS.length]
              return (
                <div
                  key={slot.id}
                  className={cn('flex flex-col gap-2.5 rounded-xl border p-3.5', palette.box)}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-start gap-2.5">
                      <span
                        className={cn(
                          'mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-lg shadow-xs',
                          palette.icon
                        )}
                      >
                        <Icon className="size-4" />
                      </span>
                      <div className="flex flex-col gap-0.5">
                        <p className="text-sm font-semibold leading-snug">{slot.name}</p>
                        <p className={cn('text-xs', palette.sub)}>
                          {[slot.code, slot.klpk, slot.sks ? `${slot.sks} SKS` : '']
                            .filter(Boolean)
                            .join(' · ')}
                        </p>
                      </div>
                    </div>
                    <Badge variant="outline" className="shrink-0 bg-background/70 text-[10px]">
                      {slot.tp}
                    </Badge>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs">
                    <div className="flex flex-wrap items-center gap-3">
                      <span className="flex items-center gap-1 font-medium tabular-nums">
                        <Clock className="size-3.5" />
                        {slot.time}
                      </span>
                      <span className="flex items-center gap-1">
                        <MapPin className="size-3.5" />
                        {slot.room}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      {onOpenKulino && (
                        <Button
                          size="sm"
                          variant="secondary"
                          className="h-7 px-2.5 text-xs"
                          onClick={() => onOpenKulino(slot.code)}
                        >
                          <Laptop className="mr-1 size-3" />
                          Kulino
                        </Button>
                      )}
                      {onSelectCourse && (
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-7 bg-background/80 px-2.5 text-xs"
                          onClick={onSelectCourse}
                        >
                          Presensi
                        </Button>
                      )}
                    </div>
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </div>

      <div className="relative hidden overflow-x-auto rounded-xl border bg-background md:block">
        <div className="min-w-[820px]">
          {/* Syncly-style Day Header Row */}
          <div className="grid grid-cols-[68px_repeat(6,minmax(0,1fr))] border-b bg-muted/20">
            <div className="flex items-center justify-center border-r py-2.5 text-[11px] font-medium text-muted-foreground">
              Jam
            </div>
            {DAYS.map((day) => {
              const isToday = day === today
              return (
                <div
                  key={day}
                  className={cn(
                    'flex items-center justify-center gap-1.5 border-r px-3 py-2.5 last:border-r-0',
                    isToday && 'bg-primary/8'
                  )}
                >
                  <span
                    className={cn(
                      'text-xs font-semibold',
                      isToday ? 'text-primary' : 'text-foreground'
                    )}
                  >
                    {DAY_SHORT[day]}, {weekDates[day]}
                  </span>
                  {isToday && <span className="size-1.5 rounded-full bg-primary" />}
                </div>
              )
            })}
          </div>

          {/* Time Grid Body */}
          <div
            className="relative grid grid-cols-[68px_repeat(6,minmax(0,1fr))]"
            style={{ height: gridHeight }}
          >
            {/* Bold Coral Dashed Current Time Line */}
            {showNowLine && (
              <div
                className="pointer-events-none absolute left-[68px] right-0 z-20 border-t-2 border-dashed border-primary"
                style={{ top: nowTop }}
              >
                <span className="absolute -left-1.5 -top-[5px] size-2.5 rounded-full bg-primary ring-2 ring-background" />
                <span className="absolute -left-[60px] -top-2.5 rounded bg-primary px-1 py-0.5 text-[9px] font-semibold tabular-nums text-primary-foreground">
                  {nowLabel}
                </span>
              </div>
            )}

            {/* Left Hour Axis */}
            <div className="relative border-r bg-muted/10">
              {hours.map((h) => (
                <div
                  key={h}
                  className="flex items-start justify-center border-b border-border/50 pt-1.5 text-[11px] tabular-nums text-muted-foreground last:border-b-0"
                  style={{ height: HOUR_PX }}
                >
                  {String(h).padStart(2, '0')}:00
                </div>
              ))}
            </div>

            {/* Day Columns */}
            {DAYS.map((day) => {
              const items = slotsByDay.get(day) ?? []
              const isToday = day === today
              return (
                <div
                  key={day}
                  className={cn(
                    'relative border-r last:border-r-0',
                    isToday && 'bg-primary/[0.02]'
                  )}
                  style={
                    isToday
                      ? {
                          backgroundImage:
                            'repeating-linear-gradient(-45deg, transparent, transparent 8px, rgba(128,128,128,0.05) 8px, rgba(128,128,128,0.05) 16px)',
                        }
                      : undefined
                  }
                >
                  {/* Hour Gridlines */}
                  {hours.map((h) => (
                    <div
                      key={h}
                      className="border-b border-border/50 last:border-b-0"
                      style={{ height: HOUR_PX }}
                    />
                  ))}

                  {/* Scheduled Course Blocks */}
                  {items.map((slot) => {
                    const top = ((slot.startMin - startHour * 60) / 60) * HOUR_PX + 3
                    const rawHeight = ((slot.endMin - slot.startMin) / 60) * HOUR_PX - 6
                    const height = Math.max(62, rawHeight)
                    const palette = CARD_PALETTES[slot.colorIdx]
                    const Icon = SUBJECT_ICONS[slot.colorIdx % SUBJECT_ICONS.length]
                    const isSelected = activeSlot?.id === slot.id

                    return (
                      <button
                        key={slot.id}
                        type="button"
                        onClick={() => setActiveSlot(isSelected ? null : slot)}
                        style={{ top, height }}
                        className={cn(
                          'absolute inset-x-1.5 z-10 flex flex-col justify-between overflow-hidden rounded-xl border p-2.5 text-left transition-all',
                          isSelected
                            ? 'border-primary bg-primary text-primary-foreground shadow-md'
                            : palette.box
                        )}
                      >
                        <div className="flex items-start justify-between gap-1.5">
                          <span
                            className={cn(
                              'flex size-6 shrink-0 items-center justify-center rounded-md shadow-xs',
                              isSelected ? 'bg-primary-foreground/20 text-primary-foreground' : palette.icon
                            )}
                          >
                            <Icon className="size-3.5" />
                          </span>
                          <span
                            className={cn(
                              'truncate rounded px-1.5 py-0.5 text-[10px] font-medium',
                              isSelected
                                ? 'bg-primary-foreground/15 text-primary-foreground'
                                : 'bg-background/60 text-foreground/80'
                            )}
                          >
                            {slot.room}
                          </span>
                        </div>

                        <div className="flex flex-col gap-0.5">
                          <p className="line-clamp-2 text-[11px] font-semibold leading-tight">
                            {slot.name}
                          </p>
                          <p
                            className={cn(
                              'truncate text-[10px] font-medium tabular-nums',
                              isSelected ? 'text-primary-foreground/85' : palette.sub
                            )}
                          >
                            {slot.time}
                          </p>
                        </div>
                      </button>
                    )
                  })}
                </div>
              )
            })}
          </div>
        </div>
      </div>

      {/* Syncly-style Floating Event Detail Card */}
      {activeSlot && (
        <Card className="border-primary/40 shadow-lg">
          <CardHeader className="flex flex-row items-start justify-between gap-2 pb-3">
            <div className="flex flex-col gap-1">
              <div className="flex flex-wrap items-center gap-1.5">
                <Badge variant="outline">{activeSlot.code || activeSlot.klpk}</Badge>
                <Badge variant="secondary">{activeSlot.tp}</Badge>
                <Badge variant="outline">{activeSlot.sks} SKS</Badge>
              </div>
              <CardTitle className="text-base">{activeSlot.name}</CardTitle>
            </div>
            <Button
              variant="ghost"
              size="icon"
              onClick={() => setActiveSlot(null)}
              aria-label="Tutup detail jadwal"
            >
              <X />
            </Button>
          </CardHeader>
          <CardContent className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
            <div className="flex flex-wrap gap-4 text-xs text-muted-foreground">
              <span className="flex items-center gap-1.5">
                <Calendar className="size-3.5" />
                {DAY_FULL[activeSlot.day]}
              </span>
              <span className="flex items-center gap-1.5">
                <Clock className="size-3.5" />
                {activeSlot.time}
              </span>
              <span className="flex items-center gap-1.5">
                <MapPin className="size-3.5" />
                Ruang {activeSlot.room} ({activeSlot.klpk})
              </span>
            </div>
            <div className="flex flex-wrap gap-2">
              {onSelectCourse && (
                <Button variant="outline" size="sm" onClick={onSelectCourse}>
                  Lihat Presensi
                </Button>
              )}
              {onOpenKulino && (
                <Button size="sm" onClick={() => onOpenKulino(activeSlot.code)}>
                  <Laptop data-icon="inline-start" />
                  Buka Kulino
                </Button>
              )}
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  )
}
