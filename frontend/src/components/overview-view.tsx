import { useEffect, useMemo, useState } from 'react'
import { Area, AreaChart, CartesianGrid, XAxis, YAxis } from 'recharts'
import {
  ArrowRight,
  Award,
  BookOpen,
  CalendarCheck,
  CalendarDays,
  ClipboardList,
  Clock,
  ExternalLink,
  FileText,
  GraduationCap,
  Laptop,
  Layers,
  Megaphone,
  Receipt,
  Sparkles,
  TrendingUp,
} from 'lucide-react'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from '@/components/ui/chart'
import { Skeleton } from '@/components/ui/skeleton'
import { Separator } from '@/components/ui/separator'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { getJson, kulinoGet } from '@/api'
import { photoUrl } from '@/lib/format'
import { belongsToOtherClass, cleanCourseTitle } from '@/lib/kulino-utils'
import { type MiniProfileData } from './app-sidebar'
import { SectionCards, type DashboardSummary } from './section-cards'
import { WeeklySchedule } from './weekly-schedule'

type OverviewViewProps = {
  token: string
  refreshKey: number
  mini?: MiniProfileData
  summary: DashboardSummary
  summaryLoading: boolean
  onNavigate: (tab: string) => void
  onOpenKulinoCourse?: (courseCode?: string) => void
}

type ChartPoint = {
  label: string
  ips: number
  ipk?: number
}

const KALENDER_AKADEMIK_URL =
  'https://www.google.com/calendar/embed?title=KALENDER%20AKADEMIK&showTabs=0&height=600&wkst=1&hl=in&bgcolor=%23FFFFFF&src=h9njbbbn14kh6rd11s4232jddo%40group.calendar.google.com&color=%23182C57&src=feh5c9uh5o3onop5sr85btquac%40group.calendar.google.com&color=%236B3304&src=i42rdcctqcugq556djbotthn74%40group.calendar.google.com&color=%23333333&src=1rraf3q125nvoo9a6rsibm86a8%40group.calendar.google.com&color=%235229A3&src=ekgeflr322rib4ue4egh3nf878%40group.calendar.google.com&color=%23B1365F&src=lp54f6f48lns0fiqvk4c68uh7g%40group.calendar.google.com&color=%232952A3&src=psi.udinus%40gmail.com&color=%231B887A&src=27d4ptlti65qgrae7d4sgs1t1k%40group.calendar.google.com&color=%235F6B02&src=in.indonesian%23holiday%40group.v.calendar.google.com&color=%232F6309&src=psi.invitation%40gmail.com&color=%23AB8B00&ctz=Asia%2FJakarta'

const PANDUAN_AKADEMIK_URL = 'https://owncloud.dinus.ac.id/s/d5IFGDnnvy0GKsb'

const chartConfig = {
  ips: {
    label: 'IPS',
    color: 'var(--chart-1)',
  },
  ipk: {
    label: 'IPK',
    color: 'var(--chart-2)',
  },
} satisfies ChartConfig

function getGreeting(): string {
  const hour = new Date().getHours()
  if (hour >= 4 && hour < 11) return 'Selamat Pagi'
  if (hour >= 11 && hour < 15) return 'Selamat Siang'
  if (hour >= 15 && hour < 18) return 'Selamat Sore'
  return 'Selamat Malam'
}

function unwrapObj(raw: unknown): Record<string, unknown> {
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    const obj = raw as Record<string, unknown>
    if ('data' in obj && obj.data && typeof obj.data === 'object' && !Array.isArray(obj.data)) {
      return obj.data as Record<string, unknown>
    }
    return obj
  }
  return {}
}

function extractArray(raw: unknown): Record<string, unknown>[] {
  if (Array.isArray(raw)) {
    return raw.filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
  }
  if (raw && typeof raw === 'object' && 'data' in raw) {
    const inner = (raw as Record<string, unknown>).data
    if (Array.isArray(inner)) {
      return inner.filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
    }
  }
  return []
}

function parseGrafik(raw: unknown): ChartPoint[] {
  const rows = extractArray(raw)
  return rows
    .map((row, idx) => {
      const label = String(
        row.semester ?? row.smt ?? row.ta ?? row.tahun_ajaran ?? row.label ?? `Smt ${idx + 1}`
      )
      const ipsVal = Number(row.ips ?? row.ip ?? row.nilai ?? row.y ?? 0)
      const ipkRaw = row.ipk !== undefined ? Number(row.ipk) : undefined
      return {
        label,
        ips: Number.isFinite(ipsVal) ? ipsVal : 0,
        ipk: ipkRaw !== undefined && Number.isFinite(ipkRaw) ? ipkRaw : undefined,
      }
    })
    .filter((p) => p.ips > 0 || (p.ipk !== undefined && p.ipk > 0))
}

const QUICK_LINKS = [
  { value: 'presensi', label: 'Jadwal & Presensi', icon: CalendarCheck },
  { value: 'kulino', label: 'Kulino (LMS)', icon: Laptop },
  { value: 'pengumuman-dosen', label: 'Pengumuman', icon: Megaphone },
  { value: 'krs', label: 'Lihat KRS', icon: FileText },
  { value: 'khs', label: 'Lihat KHS', icon: BookOpen },
  { value: 'jadwal-uts', label: 'Jadwal UTS', icon: CalendarDays },
  { value: 'jadwal-uas', label: 'Jadwal UAS', icon: CalendarDays },
  { value: 'tagihan', label: 'Cek Tagihan', icon: Receipt },
  { value: 'transkrip', label: 'Transkrip', icon: Award },
]

export function OverviewView({
  token,
  refreshKey,
  mini,
  summary,
  summaryLoading,
  onNavigate,
  onOpenKulinoCourse,
}: OverviewViewProps) {
  const [grafikRaw, setGrafikRaw] = useState<unknown>(null)
  const [krsRaw, setKrsRaw] = useState<unknown>(null)
  const [khsRaw, setKhsRaw] = useState<unknown>(null)
  const [kulinoEvents, setKulinoEvents] = useState<
    {
      id: number
      name: string
      activityname?: string
      timesort?: number
      course?: { fullname?: string; shortname?: string }
    }[]
  >([])
  const [onlinePresensi, setOnlinePresensi] = useState<
    { nmmk?: string; kdmk?: string; jam_kul?: number; is_attend?: number }[]
  >([])
  const [pengumumanDosen, setPengumumanDosen] = useState<
    { nmmk?: string; judul?: string; isi?: string; links?: { link?: string }[] }[]
  >([])
  const [hasKulino] = useState(() => Boolean(localStorage.getItem('kulino_token')))
  const [loadingWidgets, setLoadingWidgets] = useState(true)

  useEffect(() => {
    let alive = true
    setLoadingWidgets(true)
    const kToken = localStorage.getItem('kulino_token') ?? ''
    Promise.allSettled([
      getJson<unknown>('/grafik', token),
      getJson<unknown>('/krs', token),
      getJson<unknown>('/khs', token),
      getJson<{ data?: { is_show?: number; jadwal?: { nmmk?: string; kdmk?: string; jam_kul?: number; is_attend?: number }[] } }>(
        '/krs-online?jenis=online',
        token
      ),
      getJson<{ data?: { nmmk?: string; judul?: string; isi?: string; links?: { link?: string }[] }[] }>(
        '/pengumuman-dosen',
        token
      ),
      kToken
        ? kulinoGet<{
            data?: {
              events?: { id: number; name: string; timesort?: number; course?: { shortname?: string } }[]
            }
          }>('/kulino/events', kToken)
        : Promise.resolve(null),
    ]).then(([gRes, krsRes, khsRes, onlineRes, pengRes, kulinoRes]) => {
      if (!alive) return
      setGrafikRaw(gRes.status === 'fulfilled' ? gRes.value : [])
      setKrsRaw(krsRes.status === 'fulfilled' ? krsRes.value : {})
      setKhsRaw(khsRes.status === 'fulfilled' ? khsRes.value : {})
      if (onlineRes.status === 'fulfilled' && onlineRes.value?.data?.is_show !== 0) {
        const jadwal = onlineRes.value?.data?.jadwal
        setOnlinePresensi(Array.isArray(jadwal) ? jadwal : [])
      }
      if (pengRes.status === 'fulfilled') {
        const rows = pengRes.value?.data
        setPengumumanDosen(Array.isArray(rows) ? rows : [])
      }
      if (kulinoRes.status === 'fulfilled' && kulinoRes.value?.data?.events) {
        setKulinoEvents(kulinoRes.value.data.events)
      }
      setLoadingWidgets(false)
    })
    return () => {
      alive = false
    }
  }, [token, refreshKey])

  const chartData = useMemo(() => parseGrafik(grafikRaw), [grafikRaw])
  const hasIpk = chartData.some((d) => d.ipk !== undefined)

  const krsItems = useMemo(() => {
    const krsBody = unwrapObj(krsRaw)
    return Array.isArray(krsBody.krs)
      ? krsBody.krs.filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
      : []
  }, [krsRaw])

  const academicStats = useMemo(() => {
    const krsBody = unwrapObj(krsRaw)
    const totalSks = krsItems.reduce((acc, item) => acc + (Number(item.sks) || 0), 0)
    const khsBody = unwrapObj(khsRaw)
    const ipsNum = Number(khsBody.ips)
    const ips =
      khsBody.ips !== undefined &&
      khsBody.ips !== null &&
      Number.isFinite(ipsNum) &&
      ipsNum > 0
        ? ipsNum.toFixed(2)
        : '--'
    const ta = krsBody.ta ? String(krsBody.ta) : khsBody.ta ? String(khsBody.ta) : 'Semester Aktif'
    return {
      totalMatkul: krsItems.length,
      totalSks,
      ips,
      ta,
    }
  }, [krsRaw, khsRaw, krsItems])

  const todayLabel = useMemo(
    () =>
      new Date().toLocaleDateString('id-ID', {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
        year: 'numeric',
      }),
    []
  )
  const studentName = mini?.nama ?? 'Mahasiswa SiAdin+'
  const studentInitial = studentName.charAt(0).toUpperCase()
  const activeOnlineSessions = useMemo(
    () =>
      onlinePresensi.filter(
        (item) => Number(item.jam_kul ?? 0) !== 0 && Number(item.is_attend ?? 0) === 0
      ),
    [onlinePresensi]
  )

  return (
    <div className="flex flex-col gap-6">
      <div className="relative overflow-hidden rounded-2xl border bg-gradient-to-br from-primary/12 via-card to-brand-gold/12 p-6 shadow-xs">
        <div className="pointer-events-none absolute -right-12 -top-12 size-44 rounded-full bg-primary/12 blur-2xl" />
        <div className="pointer-events-none absolute -bottom-10 left-1/3 size-36 rounded-full bg-brand-gold/15 blur-2xl" />
        <div className="relative flex flex-col justify-between gap-5 lg:flex-row lg:items-center">
          <div className="flex items-center gap-4">
            <Avatar className="size-14 shrink-0 rounded-full ring-2 ring-primary/30 ring-offset-2 ring-offset-background">
              {mini?.foto ? (
                <AvatarImage
                  src={photoUrl(mini.foto)}
                  alt={studentName}
                  referrerPolicy="no-referrer"
                  className="object-cover object-top"
                />
              ) : null}
              <AvatarFallback className="rounded-full text-lg font-semibold">
                {studentInitial}
              </AvatarFallback>
            </Avatar>
            <div className="flex flex-col gap-1">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="font-semibold uppercase tracking-wider text-primary">
                  {getGreeting()}
                </span>
                <span className="text-muted-foreground">•</span>
                <span className="text-muted-foreground">{todayLabel}</span>
              </div>
              {mini ? (
                <>
                  <h2 className="text-xl font-bold tracking-tight sm:text-2xl">{studentName}</h2>
                  {mini.nim && (
                    <Badge variant="secondary" className="w-fit font-mono">
                      {mini.nim}
                    </Badge>
                  )}
                </>
              ) : (
                <div className="flex flex-col gap-1.5 pt-0.5">
                  <Skeleton className="h-7 w-48" />
                  <Skeleton className="h-5 w-28 rounded-full" />
                </div>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {summaryLoading ? (
              <Skeleton className="h-10 w-44 rounded-lg" />
            ) : (
              <div className="flex h-10 items-center gap-2 rounded-lg border bg-background/80 px-3.5 text-xs backdrop-blur-sm">
                <Clock className="size-3.5 shrink-0 text-primary" />
                <span className="text-muted-foreground">Masa Studi:</span>
                <span className="font-semibold tabular-nums">
                  {summary.tahun} th {summary.bulan} bl {summary.hari} hr
                </span>
              </div>
            )}
            <Button className="h-10 px-4" onClick={() => onNavigate('kulino')}>
              <Laptop data-icon="inline-start" />
              Buka LMS Kulino
            </Button>
          </div>
        </div>
      </div>

      {activeOnlineSessions.length > 0 && (
        <Card className="border-primary/40 bg-primary/5">
          <CardContent className="flex flex-col justify-between gap-3 py-4 sm:flex-row sm:items-center">
            <div className="flex items-start gap-3">
              <div className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary text-primary-foreground">
                <CalendarCheck className="size-4" />
              </div>
              <div className="flex flex-col gap-0.5">
                <p className="text-sm font-semibold">
                  {activeOnlineSessions.length} Presensi Kuliah Online Sedang Dibuka
                </p>
                <p className="text-xs text-muted-foreground">
                  {activeOnlineSessions
                    .map((s) => s.nmmk || s.kdmk || 'Mata Kuliah')
                    .join(', ')}
                </p>
              </div>
            </div>
            <Button size="sm" onClick={() => onNavigate('presensi')}>
              Presensi Sekarang
              <ArrowRight data-icon="inline-end" />
            </Button>
          </CardContent>
        </Card>
      )}

      <div className="flex flex-col gap-3">
        <div className="flex items-center justify-between gap-2">
          <p className="text-sm font-medium text-muted-foreground">Statistik Akademik</p>
          <Badge variant="outline">{academicStats.ta}</Badge>
        </div>
        {loadingWidgets ? (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            {[1, 2, 3].map((i) => (
              <Card key={i}>
                <CardHeader className="flex flex-row items-center justify-between pb-2">
                  <Skeleton className="h-4 w-28" />
                  <Skeleton className="size-4 rounded-sm" />
                </CardHeader>
                <CardContent className="flex flex-col gap-2">
                  <Skeleton className="h-7 w-16" />
                  <Skeleton className="h-3 w-36" />
                </CardContent>
              </Card>
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <Card
              role="button"
              tabIndex={0}
              onClick={() => onNavigate('krs')}
              onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && onNavigate('krs')}
              className="cursor-pointer transition-colors hover:border-primary/40 hover:bg-muted/30"
            >
              <CardHeader className="flex flex-row items-center justify-between pb-2">
                <CardDescription>Mata Kuliah Terdaftar</CardDescription>
                <BookOpen className="size-4 text-muted-foreground" />
              </CardHeader>
              <CardContent>
                <p className="text-2xl font-bold tabular-nums">{academicStats.totalMatkul}</p>
                <p className="mt-0.5 flex items-center justify-between text-xs text-muted-foreground">
                  <span>Terdaftar di KRS aktif</span>
                  <ArrowRight className="size-3.5 text-primary/70" />
                </p>
              </CardContent>
            </Card>
            <Card
              role="button"
              tabIndex={0}
              onClick={() => onNavigate('krs')}
              onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && onNavigate('krs')}
              className="cursor-pointer transition-colors hover:border-primary/40 hover:bg-muted/30"
            >
              <CardHeader className="flex flex-row items-center justify-between pb-2">
                <CardDescription>Total SKS</CardDescription>
                <Layers className="size-4 text-muted-foreground" />
              </CardHeader>
              <CardContent>
                <p className="text-2xl font-bold tabular-nums">{academicStats.totalSks} SKS</p>
                <p className="mt-0.5 flex items-center justify-between text-xs text-muted-foreground">
                  <span>Beban kredit semester ini</span>
                  <ArrowRight className="size-3.5 text-primary/70" />
                </p>
              </CardContent>
            </Card>
            <Card
              role="button"
              tabIndex={0}
              onClick={() => onNavigate('khs')}
              onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && onNavigate('khs')}
              className="cursor-pointer transition-colors hover:border-primary/40 hover:bg-muted/30"
            >
              <CardHeader className="flex flex-row items-center justify-between pb-2">
                <CardDescription>IPS Semester</CardDescription>
                <Sparkles className="size-4 text-muted-foreground" />
              </CardHeader>
              <CardContent>
                <p className="text-2xl font-bold tabular-nums">{academicStats.ips}</p>
                <p className="mt-0.5 flex items-center justify-between text-xs text-muted-foreground">
                  <span>Lihat detail KHS</span>
                  <ArrowRight className="size-3.5 text-primary/70" />
                </p>
              </CardContent>
            </Card>
          </div>
        )}
      </div>

      {(loadingWidgets || pengumumanDosen.length > 0 || hasKulino) && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {loadingWidgets && (
            <>
              {[1, 2].map((cardIdx) => (
                <Card key={cardIdx}>
                  <CardHeader className="pb-2">
                    <Skeleton className="h-5 w-40" />
                    <Skeleton className="h-3.5 w-48" />
                  </CardHeader>
                  <CardContent className="flex flex-col gap-2">
                    {[1, 2].map((i) => (
                      <div
                        key={i}
                        className="flex items-center justify-between gap-2 rounded-lg border p-2.5"
                      >
                        <div className="flex flex-col gap-1.5">
                          <Skeleton className="h-3.5 w-36" />
                          <Skeleton className="h-3 w-24" />
                        </div>
                        <Skeleton className="h-7 w-14 rounded-md" />
                      </div>
                    ))}
                  </CardContent>
                </Card>
              ))}
            </>
          )}

          {!loadingWidgets && pengumumanDosen.length > 0 && (
            <Card className={!hasKulino ? 'lg:col-span-2' : ''}>
              <CardHeader className="flex flex-row items-center justify-between gap-2 pb-2">
                <div className="flex flex-col gap-0.5">
                  <CardTitle className="flex items-center gap-2 text-base">
                    <Megaphone className="size-4 text-primary" />
                    Pengumuman Dosen
                  </CardTitle>
                  <CardDescription>Informasi &amp; link kelas terbaru</CardDescription>
                </div>
                <Button variant="ghost" size="sm" onClick={() => onNavigate('pengumuman-dosen')}>
                  Semua
                  <ArrowRight data-icon="inline-end" />
                </Button>
              </CardHeader>
              <CardContent className="flex flex-col gap-2">
                {pengumumanDosen.slice(0, 3).map((item, idx) => {
                  const firstLink = item.links?.find((l) => l.link)?.link
                  return (
                    <div
                      key={idx}
                      className="flex items-center justify-between gap-2 rounded-lg border p-2.5"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-xs font-semibold">
                          {item.judul || 'Pengumuman'}
                        </p>
                        <p className="truncate text-xs text-muted-foreground">
                          {item.nmmk || 'Mata Kuliah'}
                        </p>
                      </div>
                      {firstLink ? (
                        <Button variant="outline" size="sm" className="h-7 px-2 text-xs" asChild>
                          <a href={firstLink} target="_blank" rel="noreferrer">
                            <ExternalLink className="mr-1 size-3" />
                            Buka
                          </a>
                        </Button>
                      ) : (
                        <Button
                          variant="ghost"
                          size="sm"
                          className="h-7 px-2 text-xs"
                          onClick={() => onNavigate('pengumuman-dosen')}
                        >
                          Detail
                        </Button>
                      )}
                    </div>
                  )
                })}
              </CardContent>
            </Card>
          )}

          {!loadingWidgets && hasKulino && (
            <Card className={pengumumanDosen.length === 0 ? 'lg:col-span-2' : ''}>
              <CardHeader className="flex flex-row items-center justify-between gap-2 pb-2">
                <div className="flex flex-col gap-0.5">
                  <CardTitle className="flex items-center gap-2 text-base">
                    <Laptop className="size-4 text-primary" />
                    Deadline Kulino
                  </CardTitle>
                  <CardDescription>Tugas &amp; aktivitas kuliah Anda</CardDescription>
                </div>
                <Button variant="ghost" size="sm" onClick={() => onNavigate('kulino')}>
                  Semua
                  <ArrowRight data-icon="inline-end" />
                </Button>
              </CardHeader>
              <CardContent className="flex flex-col gap-2">
                {(() => {
                  const myGroups = krsItems
                    .map((r) => String(r.klpk ?? '').trim())
                    .filter(Boolean)
                  const filteredEvs =
                    myGroups.length > 0
                      ? kulinoEvents.filter((ev) => !belongsToOtherClass(ev.name, myGroups))
                      : kulinoEvents
                  if (filteredEvs.length === 0) {
                    return (
                      <p className="text-xs text-muted-foreground">
                        Tidak ada deadline tugas terdekat.
                      </p>
                    )
                  }
                  return filteredEvs.slice(0, 3).map((ev) => {
                    const courseName = ev.course?.fullname
                      ? cleanCourseTitle(ev.course.fullname).title
                      : ev.course?.shortname || 'Mata Kuliah Kulino'
                    return (
                      <button
                        key={ev.id}
                        type="button"
                        onClick={() =>
                          onOpenKulinoCourse
                            ? onOpenKulinoCourse(ev.course?.shortname)
                            : onNavigate('kulino')
                        }
                        className="flex items-start gap-2.5 rounded-lg border p-2.5 text-left transition-colors hover:bg-muted/40"
                      >
                        <ClipboardList className="mt-0.5 size-4 shrink-0 text-primary" />
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-xs font-semibold">
                            {ev.activityname || ev.name}
                          </p>
                          <p className="truncate text-xs text-muted-foreground">{courseName}</p>
                        </div>
                        <Badge variant="outline" className="shrink-0 text-[10px]">
                          {ev.timesort
                            ? new Date(ev.timesort * 1000).toLocaleDateString('id-ID', {
                                day: 'numeric',
                                month: 'short',
                              })
                            : 'Jadwal'}
                        </Badge>
                      </button>
                    )
                  })
                })()}
              </CardContent>
            </Card>
          )}
        </div>
      )}

      <Card>
        <Tabs defaultValue="weekly">
          <CardHeader className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
            <div className="flex flex-col gap-1">
              <CardTitle>Jadwal &amp; Kalender</CardTitle>
              <CardDescription>
                Jadwal kuliah mingguan dari KRS aktif dan kalender akademik UDINUS
              </CardDescription>
            </div>
            <div className="flex max-w-full min-w-0 flex-wrap items-center gap-2">
              <TabsList>
                <TabsTrigger value="weekly">Jadwal Mingguan</TabsTrigger>
                <TabsTrigger value="calendar">Kalender Akademik</TabsTrigger>
              </TabsList>
              <Button variant="outline" size="sm" onClick={() => onNavigate('presensi')}>
                Presensi
                <ArrowRight data-icon="inline-end" />
              </Button>
            </div>
          </CardHeader>
          <CardContent>
            <TabsContent value="weekly" className="mt-0">
              {loadingWidgets ? (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
                  {[1, 2, 3, 4, 5].map((i) => (
                    <div key={i} className="flex flex-col gap-2 rounded-xl border p-3">
                      <Skeleton className="h-4 w-16" />
                      <Skeleton className="h-14 w-full rounded-lg" />
                      <Skeleton className="h-14 w-full rounded-lg" />
                    </div>
                  ))}
                </div>
              ) : (
                <WeeklySchedule
                  krsItems={krsItems}
                  onSelectCourse={() => onNavigate('presensi')}
                  onOpenKulino={(code) =>
                    onOpenKulinoCourse ? onOpenKulinoCourse(code) : onNavigate('kulino')
                  }
                />
              )}
            </TabsContent>
            <TabsContent value="calendar" className="mt-0">
              <iframe
                title="Kalender Akademik UDINUS"
                src={KALENDER_AKADEMIK_URL}
                className="h-[460px] w-full rounded-xl border bg-white"
              />
            </TabsContent>
          </CardContent>
        </Tabs>
      </Card>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-7">
        <Card className="flex flex-col lg:col-span-4">
          <CardHeader className="flex flex-row items-center justify-between gap-2">
            <div className="flex flex-col gap-1">
              <CardTitle>Perkembangan Indeks Prestasi</CardTitle>
              <CardDescription>Grafik IPS dan IPK per semester</CardDescription>
            </div>
            <Button variant="outline" size="sm" onClick={() => onNavigate('grafik')}>
              Detail
              <ArrowRight data-icon="inline-end" />
            </Button>
          </CardHeader>
          <CardContent className="flex flex-1 flex-col">
            {loadingWidgets ? (
              <Skeleton className="min-h-[240px] w-full flex-1 rounded-lg" />
            ) : chartData.length === 0 ? (
              <div className="flex min-h-[240px] flex-1 flex-col items-center justify-center gap-2 rounded-lg border border-dashed text-center">
                <div className="rounded-full bg-muted p-3">
                  <TrendingUp className="size-5 text-muted-foreground" />
                </div>
                <div className="flex flex-col gap-0.5 px-4">
                  <p className="text-sm font-medium">Data grafik belum tersedia</p>
                  <p className="text-xs text-muted-foreground">
                    Riwayat IPS per semester akan tampil di sini jika sudah tersedia dari SiAdin.
                  </p>
                </div>
              </div>
            ) : (
              <ChartContainer config={chartConfig} className="min-h-[240px] w-full flex-1">
                <AreaChart data={chartData} margin={{ left: -12, right: 12, top: 8 }}>
                  <CartesianGrid vertical={false} />
                  <XAxis dataKey="label" tickLine={false} axisLine={false} tickMargin={8} />
                  <YAxis domain={[0, 4]} tickLine={false} axisLine={false} tickMargin={8} />
                  <ChartTooltip content={<ChartTooltipContent indicator="dot" />} />
                  <Area
                    dataKey="ips"
                    type="monotone"
                    fill="var(--color-ips)"
                    fillOpacity={0.2}
                    stroke="var(--color-ips)"
                    strokeWidth={2}
                  />
                  {hasIpk && (
                    <Area
                      dataKey="ipk"
                      type="monotone"
                      fill="var(--color-ipk)"
                      fillOpacity={0.15}
                      stroke="var(--color-ipk)"
                      strokeWidth={2}
                    />
                  )}
                </AreaChart>
              </ChartContainer>
            )}
          </CardContent>
        </Card>

        <div className="flex flex-col gap-4 lg:col-span-3">
          <Card className="flex-1">
            <CardHeader className="pb-3">
              <CardTitle className="flex items-center gap-2 text-base">
                <GraduationCap className="size-4" />
                Panduan &amp; Akses Cepat
              </CardTitle>
              <CardDescription>Panduan Akademik UDINUS 2021-2024</CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col gap-3">
              <Button variant="outline" className="w-full" asChild>
                <a href={PANDUAN_AKADEMIK_URL} target="_blank" rel="noreferrer">
                  <ExternalLink data-icon="inline-start" />
                  Buka panduan di tab baru
                </a>
              </Button>
              <Separator />
              <div className="grid grid-cols-2 gap-2">
                {QUICK_LINKS.map((link) => {
                  const Icon = link.icon
                  return (
                    <Button
                      key={link.value}
                      variant="ghost"
                      size="sm"
                      className="justify-start"
                      onClick={() => onNavigate(link.value)}
                    >
                      <Icon data-icon="inline-start" />
                      <span className="truncate">{link.label}</span>
                    </Button>
                  )
                })}
              </div>
            </CardContent>
          </Card>
        </div>
      </div>

      <SectionCards summary={summary} loading={summaryLoading} />
    </div>
  )
}
