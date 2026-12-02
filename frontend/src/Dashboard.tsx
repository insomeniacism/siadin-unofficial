import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { AlertCircle, RefreshCw } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { SidebarInset, SidebarProvider } from '@/components/ui/sidebar'
import { Skeleton } from '@/components/ui/skeleton'
import { Toaster } from '@/components/ui/sonner'
import { DataView } from '@/components/DataView'
import { AppSidebar, type MiniProfileData } from '@/components/app-sidebar'
import { findNavItem } from '@/components/nav-config'
import { KulinoView } from '@/components/kulino-view'
import { OverviewView } from '@/components/overview-view'
import { type DashboardSummary } from '@/components/section-cards'
import { SiteHeader } from '@/components/site-header'
import { clearApiCache, getCachedJson, getJson } from './api'
import {
  GrafikView,
  InfoPembayaranView,
  JadwalPresensiView,
  JadwalUjianView,
  KhsView,
  KrsView,
  MateriAjarView,
  PermohonanSuratView,
  ProfileView,
  SkripsiView,
  TagihanView,
  TranskripView,
} from './views'

type Props = {
  token: string
  onLogout: () => void
}

type MiniProfile = {
  data?: MiniProfileData
}

type ViewCtx = {
  token: string
  refreshKey: number
  onUpdated: () => void
}

const VIEWS: Record<string, (d: unknown, ctx: ViewCtx) => ReactNode> = {
  profile: (d, ctx) => <ProfileView data={d} token={ctx.token} onUpdated={ctx.onUpdated} />,
  grafik: (d) => <GrafikView data={d} />,
  transkrip: (d) => <TranskripView data={d} />,
  'materi-ajar': (d) => <MateriAjarView data={d} />,
  presensi: (d, ctx) => (
    <JadwalPresensiView presensiData={d} token={ctx.token} refreshKey={ctx.refreshKey} />
  ),
  krs: (d) => <KrsView data={d} />,
  khs: (d) => <KhsView data={d} />,
  'jadwal-uts': (d) => <JadwalUjianView data={d} kind="uts" />,
  'jadwal-uas': (d) => <JadwalUjianView data={d} kind="uas" />,
  tagihan: (d) => <TagihanView data={d} />,
  'info-pembayaran': (d) => <InfoPembayaranView data={d} />,
  skripsi: (d) => <SkripsiView data={d} />,
  'permohonan-surat': (d) => <PermohonanSuratView data={d} />,
}

function unwrapData(data: unknown): Record<string, unknown> | null {
  if (data && typeof data === 'object' && !Array.isArray(data)) {
    const obj = data as Record<string, unknown>
    if ('data' in obj && typeof obj.data === 'object' && !Array.isArray(obj.data)) {
      return obj.data as Record<string, unknown>
    }
    return obj
  }
  return null
}

function toNum(v: unknown): number {
  const n = Number(v)
  return Number.isFinite(n) ? n : 0
}

function TabContent({
  path,
  token,
  refreshKey,
  onRetry,
}: {
  path: string
  token: string
  refreshKey: number
  onRetry: () => void
}) {
  const cached = getCachedJson<unknown>(path, token)
  const [data, setData] = useState<unknown>(cached ?? null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(cached === undefined)

  useEffect(() => {
    let alive = true
    const hit = getCachedJson<unknown>(path, token)
    if (hit !== undefined) {
      setData(hit)
      setError('')
      setLoading(false)
      return
    }
    setLoading(true)
    setError('')
    getJson<unknown>(path, token)
      .then((d) => alive && setData(d))
      .catch((e) => alive && setError((e as Error).message))
      .finally(() => alive && setLoading(false))
    return () => {
      alive = false
    }
  }, [path, token, refreshKey])

  const view = VIEWS[path.slice(1)]

  if (loading) {
    return (
      <div className="flex flex-col gap-4">
        <Skeleton className="h-32 w-full rounded-xl" />
        <Skeleton className="h-64 w-full rounded-xl" />
      </div>
    )
  }

  if (error) {
    return (
      <Card className="border-destructive/50 bg-destructive/5">
        <CardContent className="flex items-center justify-between gap-4 py-6">
          <div className="flex items-center gap-3">
            <AlertCircle className="size-5 shrink-0 text-destructive" />
            <div>
              <p className="font-medium text-destructive">Gagal memuat data</p>
              <p className="text-sm text-muted-foreground">{error}</p>
            </div>
          </div>
          <Button variant="outline" size="sm" onClick={onRetry}>
            <RefreshCw data-icon="inline-start" />
            Coba Lagi
          </Button>
        </CardContent>
      </Card>
    )
  }

  return view ? <>{view(data, { token, refreshKey, onUpdated: onRetry })}</> : <DataView data={data} />
}

export function Dashboard({ token, onLogout }: Props) {
  const [activeTab, setActiveTab] = useState<string>('overview')
  const [refreshKey, setRefreshKey] = useState(0)
  const [mini, setMini] = useState<MiniProfileData>()
  const [tagihan, setTagihan] = useState<unknown>()
  const [sisa, setSisa] = useState<unknown>()

  const handleRefresh = useCallback(() => {
    clearApiCache()
    setRefreshKey((k) => k + 1)
  }, [])

  useEffect(() => {
    let alive = true
    getJson<MiniProfile>('/mini-profile', token)
      .then((r) => alive && setMini(r.data))
      .catch(() => {})
    getJson<unknown>('/tagihan', token)
      .then((r) => alive && setTagihan(r))
      .catch(() => alive && setTagihan({}))
    getJson<unknown>('/sisa-masa-studi', token)
      .then((r) => alive && setSisa(r))
      .catch(() => alive && setSisa({}))
    return () => {
      alive = false
    }
  }, [token, refreshKey])

  const summary = useMemo<DashboardSummary>(() => {
    const b1 = unwrapData(tagihan) ?? {}
    const b2 = unwrapData(sisa) ?? {}
    const totalTagih = toNum(b1.total_tagih)
    const rawTerbayar = toNum(b1.terbayar)
    const rawSisa = toNum(b1.sisa)
    const isLunas =
      ('is_adatagihan' in b1 && toNum(b1.is_adatagihan) === 0) ||
      toNum(b1.status_code) === 1 ||
      String(b1.status ?? '').toUpperCase().includes('TERBAYAR')

    return {
      total_tagih: totalTagih,
      terbayar: isLunas && rawTerbayar === 0 ? totalTagih : rawTerbayar,
      sisa: isLunas ? 0 : rawSisa,
      tahun: toNum(b2.tahun),
      bulan: toNum(b2.bulan),
      hari: toNum(b2.hari),
      ket: String(b2.ket ?? b1.ket ?? ''),
      is_bayar: isLunas || Boolean(b1.is_bayar),
    }
  }, [tagihan, sisa])

  const summaryLoading = tagihan === undefined || sisa === undefined
  const activeNav = findNavItem(activeTab)
  const groupTitle = activeTab === 'profile' ? 'Akademik' : (activeNav?.group ?? 'Utama')
  const pageTitle = activeTab === 'profile' ? 'Profil Mahasiswa' : (activeNav?.item.label ?? 'Dashboard')

  return (
    <SidebarProvider>
      <AppSidebar
        mini={mini}
        activeTab={activeTab}
        onSelect={setActiveTab}
        onLogout={onLogout}
      />
      <SidebarInset>
        <SiteHeader
          groupTitle={groupTitle}
          pageTitle={pageTitle}
          onNavigateHome={() => setActiveTab('overview')}
          onRefresh={handleRefresh}
        />
        <main className="@container/main flex flex-1 flex-col gap-6 p-4 lg:p-6">
          {activeTab === 'overview' ? (
            <OverviewView
              token={token}
              refreshKey={refreshKey}
              mini={mini}
              summary={summary}
              summaryLoading={summaryLoading}
              onNavigate={setActiveTab}
            />
          ) : activeTab === 'kulino' ? (
            <KulinoView defaultUsername={mini?.nim} refreshKey={refreshKey} />
          ) : (
            <TabContent
              path={`/${activeTab}`}
              token={token}
              refreshKey={refreshKey}
              onRetry={handleRefresh}
            />
          )}
        </main>
      </SidebarInset>
      <Toaster />
    </SidebarProvider>
  )
}
