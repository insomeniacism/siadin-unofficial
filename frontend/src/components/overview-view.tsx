import { useEffect, useMemo, useState } from 'react'
import { Area, AreaChart, CartesianGrid, XAxis, YAxis } from 'recharts'
import {
  ArrowRight,
  Award,
  BookOpen,
  CalendarCheck,
  CalendarDays,
  Clock,
  ExternalLink,
  FileText,
  FolderOpen,
  GraduationCap,
  Layers,
  Receipt,
  Sparkles,
  TrendingUp,
} from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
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
import { getJson } from '@/api'
import { type MiniProfileData } from './app-sidebar'
import { SectionCards, type DashboardSummary } from './section-cards'

type OverviewViewProps = {
  token: string
  refreshKey: number
  mini?: MiniProfileData
  summary: DashboardSummary
  summaryLoading: boolean
  onNavigate: (tab: string) => void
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
  { value: 'presensi', label: 'Presensi', icon: CalendarCheck },
  { value: 'krs', label: 'Lihat KRS', icon: FileText },
  { value: 'khs', label: 'Lihat KHS', icon: BookOpen },
  { value: 'tagihan', label: 'Cek Tagihan', icon: Receipt },
  { value: 'transkrip', label: 'Transkrip', icon: Award },
  { value: 'materi-ajar', label: 'Materi Ajar', icon: FolderOpen },
]

export function OverviewView({
  token,
  refreshKey,
  mini,
  summary,
  summaryLoading,
  onNavigate,
}: OverviewViewProps) {
  const [grafikRaw, setGrafikRaw] = useState<unknown>(null)
  const [jadwalRaw, setJadwalRaw] = useState<unknown>(null)
  const [krsRaw, setKrsRaw] = useState<unknown>(null)
  const [khsRaw, setKhsRaw] = useState<unknown>(null)
  const [loadingWidgets, setLoadingWidgets] = useState(true)

  useEffect(() => {
    let alive = true
    setLoadingWidgets(true)
    Promise.allSettled([
      getJson<unknown>('/grafik', token),
      getJson<unknown>('/jadwal-hari-ini', token),
      getJson<unknown>('/krs', token),
      getJson<unknown>('/khs', token),
    ]).then(([gRes, jRes, krsRes, khsRes]) => {
      if (!alive) return
      setGrafikRaw(gRes.status === 'fulfilled' ? gRes.value : [])
      setJadwalRaw(jRes.status === 'fulfilled' ? jRes.value : [])
      setKrsRaw(krsRes.status === 'fulfilled' ? krsRes.value : {})
      setKhsRaw(khsRes.status === 'fulfilled' ? khsRes.value : {})
      setLoadingWidgets(false)
    })
    return () => {
      alive = false
    }
  }, [token, refreshKey])

  const chartData = useMemo(() => parseGrafik(grafikRaw), [grafikRaw])
  const jadwalList = useMemo(() => extractArray(jadwalRaw), [jadwalRaw])
  const hasIpk = chartData.some((d) => d.ipk !== undefined)

  const academicStats = useMemo(() => {
    const krsBody = unwrapObj(krsRaw)
    const krsItems = Array.isArray(krsBody.krs) ? krsBody.krs : []
    const totalSks = krsItems.reduce((acc: number, item: unknown) => {
      if (item && typeof item === 'object' && 'sks' in item) {
        return acc + (Number((item as Record<string, unknown>).sks) || 0)
      }
      return acc
    }, 0)
    const khsBody = unwrapObj(khsRaw)
    const ips = khsBody.ips ? String(khsBody.ips) : '0.00'
    const ta = krsBody.ta ? String(krsBody.ta) : khsBody.ta ? String(khsBody.ta) : 'Semester Aktif'
    return {
      totalMatkul: krsItems.length,
      totalSks,
      ips,
      ta,
    }
  }, [krsRaw, khsRaw])

  return (
    <div className="flex flex-col gap-6">
      <Card className="bg-primary text-primary-foreground">
        <CardContent className="flex flex-col justify-between gap-4 pt-6 sm:flex-row sm:items-center">
          <div className="flex flex-col gap-1">
            <p className="text-sm text-primary-foreground/80">{getGreeting()}</p>
            <h2 className="text-2xl font-bold tracking-tight">
              {mini?.nama ?? 'Mahasiswa SiAdin'}
            </h2>
            <p className="text-sm text-primary-foreground/80">
              Dashboard Akademik {mini?.nim ? `· ${mini.nim}` : ''}
            </p>
          </div>
          {!summaryLoading && (
            <div className="flex flex-col items-start gap-1 rounded-lg bg-primary-foreground/10 px-4 py-3 sm:items-end">
              <span className="text-xs text-primary-foreground/80">
                {summary.ket || 'Sisa Masa Studi Ideal'}
              </span>
              <span className="text-lg font-semibold tabular-nums">
                {summary.tahun} th {summary.bulan} bl {summary.hari} hr
              </span>
            </div>
          )}
        </CardContent>
      </Card>

      <div className="flex flex-col gap-3">
        <div className="flex items-center justify-between gap-2">
          <p className="text-sm font-medium text-muted-foreground">Statistik Akademik</p>
          <Badge variant="outline">{academicStats.ta}</Badge>
        </div>
        {loadingWidgets ? (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            {[1, 2, 3].map((i) => (
              <Skeleton key={i} className="h-28 w-full rounded-xl" />
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <Card>
              <CardHeader className="flex flex-row items-center justify-between pb-2">
                <CardDescription>Mata Kuliah Terdaftar</CardDescription>
                <BookOpen className="size-4 text-muted-foreground" />
              </CardHeader>
              <CardContent>
                <p className="text-2xl font-bold tabular-nums">{academicStats.totalMatkul}</p>
                <p className="text-xs text-muted-foreground">Terdaftar di KRS aktif</p>
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="flex flex-row items-center justify-between pb-2">
                <CardDescription>Total SKS</CardDescription>
                <Layers className="size-4 text-muted-foreground" />
              </CardHeader>
              <CardContent>
                <p className="text-2xl font-bold tabular-nums">{academicStats.totalSks} SKS</p>
                <p className="text-xs text-muted-foreground">Beban kredit semester ini</p>
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="flex flex-row items-center justify-between pb-2">
                <CardDescription>IPS Semester</CardDescription>
                <Sparkles className="size-4 text-muted-foreground" />
              </CardHeader>
              <CardContent>
                <p className="text-2xl font-bold tabular-nums">{academicStats.ips}</p>
                <p className="text-xs text-muted-foreground">Indeks prestasi semester berjalan</p>
              </CardContent>
            </Card>
          </div>
        )}
      </div>

      <SectionCards summary={summary} loading={summaryLoading} />

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-7">
        <Card className="lg:col-span-3">
          <CardHeader className="flex flex-row items-center justify-between gap-2">
            <div className="flex flex-col gap-1">
              <CardTitle>Jadwal Hari Ini</CardTitle>
              <CardDescription>Agenda perkuliahan hari ini</CardDescription>
            </div>
            <Button variant="outline" size="sm" onClick={() => onNavigate('presensi')}>
              Semua
              <ArrowRight data-icon="inline-end" />
            </Button>
          </CardHeader>
          <CardContent>
            {loadingWidgets ? (
              <div className="flex flex-col gap-3">
                {[1, 2, 3].map((i) => (
                  <Skeleton key={i} className="h-14 w-full rounded-lg" />
                ))}
              </div>
            ) : jadwalList.length === 0 ? (
              <div className="flex h-[200px] flex-col items-center justify-center gap-2 rounded-lg border border-dashed text-center">
                <div className="rounded-full bg-muted p-3">
                  <Clock className="size-5 text-muted-foreground" />
                </div>
                <div className="flex flex-col gap-0.5 px-4">
                  <p className="text-sm font-medium">Tidak ada jadwal hari ini</p>
                  <p className="text-xs text-muted-foreground">
                    Cek jadwal UTS atau UAS untuk melihat agenda ujian mendatang.
                  </p>
                </div>
              </div>
            ) : (
              <div className="flex flex-col gap-3">
                {jadwalList.slice(0, 4).map((item, idx) => {
                  const matkul = String(
                    item.nmmk ?? item.nama_mk ?? item.matkul ?? item.mata_kuliah ?? `Mata Kuliah ${idx + 1}`
                  )
                  const jam = String(item.sesi1 ?? item.jam ?? item.waktu ?? '—')
                  const ruang = String(item.ruang1 ?? item.ruang ?? item.ruangan ?? '—')
                  const klpk = item.klpk ? String(item.klpk) : ''
                  const hadir =
                    item.prsn_hadir !== null && item.prsn_hadir !== undefined
                      ? Number(item.prsn_hadir)
                      : null
                  return (
                    <div
                      key={idx}
                      className="flex items-center justify-between gap-3 rounded-lg border p-3"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium">{matkul}</p>
                        <p className="truncate text-xs text-muted-foreground">
                          {klpk ? `${klpk} · ` : ''}Ruang {ruang}
                          {hadir !== null ? ` · Hadir ${hadir.toFixed(0)}%` : ''}
                        </p>
                      </div>
                      <Badge variant="secondary">{jam}</Badge>
                    </div>
                  )
                })}
              </div>
            )}
          </CardContent>
          <CardFooter className="gap-2">
            <Button variant="ghost" size="sm" onClick={() => onNavigate('jadwal-uts')}>
              <CalendarDays data-icon="inline-start" />
              Jadwal UTS
            </Button>
            <Button variant="ghost" size="sm" onClick={() => onNavigate('jadwal-uas')}>
              <CalendarDays data-icon="inline-start" />
              Jadwal UAS
            </Button>
          </CardFooter>
        </Card>

        <Card className="lg:col-span-4">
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
          <CardContent>
            {loadingWidgets ? (
              <Skeleton className="h-[240px] w-full rounded-lg" />
            ) : chartData.length === 0 ? (
              <div className="flex h-[240px] flex-col items-center justify-center gap-2 rounded-lg border border-dashed text-center">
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
              <ChartContainer config={chartConfig} className="h-[240px] w-full">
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
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-7">
        <Card className="lg:col-span-5">
          <CardHeader className="flex flex-row items-center justify-between gap-2">
            <div className="flex flex-col gap-1">
              <CardTitle>Kalender Akademik</CardTitle>
              <CardDescription>Jadwal & kegiatan akademik UDINUS</CardDescription>
            </div>
            <Badge variant="outline">
              <CalendarDays />
              Jadwal & Kegiatan
            </Badge>
          </CardHeader>
          <CardContent>
            <iframe
              title="Kalender Akademik UDINUS"
              src={KALENDER_AKADEMIK_URL}
              className="h-[420px] w-full rounded-lg border bg-white"
            />
          </CardContent>
        </Card>

        <div className="flex flex-col gap-4 lg:col-span-2">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <GraduationCap className="size-4" />
                Panduan Akademik
              </CardTitle>
              <CardDescription>Panduan Akademik 2021–2024</CardDescription>
            </CardHeader>
            <CardContent>
              <Button variant="outline" className="w-full" asChild>
                <a href={PANDUAN_AKADEMIK_URL} target="_blank" rel="noreferrer">
                  <ExternalLink data-icon="inline-start" />
                  Buka panduan di tab baru
                </a>
              </Button>
            </CardContent>
          </Card>

          <Card className="flex-1">
            <CardHeader>
              <CardTitle className="text-base">Akses Cepat</CardTitle>
              <CardDescription>Layanan akademik & keuangan</CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col gap-2">
              {QUICK_LINKS.map((link) => {
                const Icon = link.icon
                return (
                  <Button
                    key={link.value}
                    variant="outline"
                    className="justify-start"
                    onClick={() => onNavigate(link.value)}
                  >
                    <Icon data-icon="inline-start" />
                    <span className="truncate">{link.label}</span>
                  </Button>
                )
              })}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  )
}
