import { Suspense, lazy, useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import {
  AlertCircle,
  CalendarCheck,
  Laptop,
  LayoutDashboard,
  Megaphone,
  RefreshCw,
  UserCircle,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader } from '@/components/ui/card'
import { SidebarInset, SidebarProvider } from '@/components/ui/sidebar'
import { Skeleton } from '@/components/ui/skeleton'
import { Toaster } from '@/components/ui/sonner'
import { DataView } from '@/components/DataView'
import { AppFooter } from '@/components/app-footer'
import { AppSidebar, type MiniProfileData } from '@/components/app-sidebar'
import { findNavItem } from '@/components/nav-config'
import { type DashboardSummary } from '@/components/section-cards'
import { SiteHeader } from '@/components/site-header'

const ApiDocsView = lazy(() =>
  import('@/components/api-docs-view').then((m) => ({ default: m.ApiDocsView }))
)
const KulinoView = lazy(() =>
  import('@/components/kulino-view').then((m) => ({ default: m.KulinoView }))
)
const OverviewView = lazy(() =>
  import('@/components/overview-view').then((m) => ({ default: m.OverviewView }))
)
import { clearApiCache, getCachedJson, getJson } from './api'
import {
  GrafikView,
  InfoPembayaranView,
  JadwalPresensiView,
  JadwalUjianView,
  KhsView,
  KrsView,
  MateriAjarView,
  PengumumanView,
  PermohonanSuratView,
  ProfileView,
  SkripsiView,
  TagihanView,
  TranskripView,
} from './views'

type Props = {
  token: string
  onLogout: () => void
  initialTab?: string
}

type MiniProfile = {
  data?: MiniProfileData
}

type ViewCtx = {
  token: string
  refreshKey: number
  onUpdated: () => void
  onOpenKulinoCourse: (kdmk?: string) => void
}

const VIEWS: Record<string, (d: unknown, ctx: ViewCtx) => ReactNode> = {
  profile: (d, ctx) => <ProfileView data={d} token={ctx.token} onUpdated={ctx.onUpdated} />,
  'pengumuman-dosen': (d, ctx) => <PengumumanView data={d} token={ctx.token} />,
  grafik: (d) => <GrafikView data={d} />,
  transkrip: (d, ctx) => <TranskripView data={d} token={ctx.token} />,
  'materi-ajar': (d) => <MateriAjarView data={d} />,
  presensi: (d, ctx) => (
    <JadwalPresensiView presensiData={d} token={ctx.token} refreshKey={ctx.refreshKey} />
  ),
  krs: (d, ctx) => (
    <KrsView data={d} token={ctx.token} onOpenKulinoCourse={ctx.onOpenKulinoCourse} />
  ),
  khs: (d, ctx) => <KhsView data={d} token={ctx.token} />,
  'jadwal-uts': (d, ctx) => <JadwalUjianView data={d} kind="uts" token={ctx.token} />,
  'jadwal-uas': (d, ctx) => <JadwalUjianView data={d} kind="uas" token={ctx.token} />,
  tagihan: (d) => <TagihanView data={d} />,
  'info-pembayaran': (d) => <InfoPembayaranView data={d} />,
  skripsi: (d) => <SkripsiView data={d} />,
  'permohonan-surat': (d, ctx) => <PermohonanSuratView data={d} token={ctx.token} />,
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

function TabSkeleton({ tab }: { tab: string }) {
  if (tab === 'profile') {
    return (
      <div className="flex flex-col gap-6">
        <Card>
          <CardContent className="flex flex-wrap items-center justify-between gap-4 pt-6">
            <div className="flex items-center gap-4">
              <Skeleton className="size-16 rounded-full" />
              <div className="flex flex-col gap-2">
                <Skeleton className="h-6 w-48" />
                <Skeleton className="h-4 w-32" />
              </div>
            </div>
            <div className="flex gap-2">
              <Skeleton className="h-6 w-20 rounded-full" />
              <Skeleton className="h-6 w-28 rounded-full" />
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="gap-2">
            <Skeleton className="h-5 w-36" />
            <Skeleton className="h-4 w-56" />
          </CardHeader>
          <CardContent className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {[1, 2, 3, 4, 5, 6].map((i) => (
              <div key={i} className="flex flex-col gap-1.5">
                <Skeleton className="h-3 w-24" />
                <Skeleton className="h-4 w-40" />
              </div>
            ))}
          </CardContent>
        </Card>
      </div>
    )
  }

  if (tab === 'pengumuman-dosen') {
    return (
      <div className="flex flex-col gap-6">
        <div className="flex flex-col gap-1.5">
          <Skeleton className="h-6 w-44" />
          <Skeleton className="h-4 w-64" />
        </div>
        <div className="grid gap-4 md:grid-cols-2">
          {[1, 2].map((i) => (
            <Card key={i}>
              <CardHeader className="gap-2 pb-2">
                <Skeleton className="h-3.5 w-36" />
                <Skeleton className="h-5 w-52" />
              </CardHeader>
              <CardContent className="flex flex-col gap-2">
                <Skeleton className="h-4 w-full" />
                <Skeleton className="h-8 w-28" />
              </CardContent>
            </Card>
          ))}
        </div>
        <div className="flex flex-col gap-3">
          {[1, 2].map((i) => (
            <Card key={i}>
              <CardHeader className="pb-2">
                <Skeleton className="h-5 w-64" />
              </CardHeader>
              <CardContent className="flex flex-col gap-2">
                <Skeleton className="h-4 w-full" />
                <Skeleton className="h-4 w-4/5" />
              </CardContent>
            </Card>
          ))}
        </div>
      </div>
    )
  }

  if (tab === 'grafik') {
    return (
      <Card>
        <CardHeader className="gap-2">
          <Skeleton className="h-5 w-48" />
          <Skeleton className="h-4 w-64" />
        </CardHeader>
        <CardContent>
          <Skeleton className="h-72 w-full rounded-lg" />
        </CardContent>
      </Card>
    )
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-col gap-1.5">
          <Skeleton className="h-6 w-52" />
          <Skeleton className="h-4 w-72 max-w-full" />
        </div>
        <div className="flex gap-2">
          <Skeleton className="h-8 w-28 rounded-md" />
          <Skeleton className="h-8 w-28 rounded-md" />
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        {[1, 2, 3].map((i) => (
          <Card key={i}>
            <CardHeader className="gap-2 pb-3">
              <Skeleton className="h-3.5 w-28" />
              <Skeleton className="h-7 w-24" />
            </CardHeader>
          </Card>
        ))}
      </div>

      <Card>
        <CardHeader className="gap-2">
          <Skeleton className="h-5 w-44" />
          <Skeleton className="h-4 w-60" />
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          {[1, 2, 3, 4, 5].map((i) => (
            <div key={i} className="flex items-center justify-between gap-4 border-b pb-3 last:border-b-0 last:pb-0">
              <div className="flex flex-col gap-1.5">
                <Skeleton className="h-4 w-48" />
                <Skeleton className="h-3 w-28" />
              </div>
              <Skeleton className="h-5 w-16 rounded-full" />
            </div>
          ))}
        </CardContent>
      </Card>
    </div>
  )
}

function TabContent({
  path,
  token,
  refreshKey,
  onRetry,
  onOpenKulinoCourse,
}: {
  path: string
  token: string
  refreshKey: number
  onRetry: () => void
  onOpenKulinoCourse: (kdmk?: string) => void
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
    return <TabSkeleton tab={path.slice(1)} />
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

  return view ? (
    <>{view(data, { token, refreshKey, onUpdated: onRetry, onOpenKulinoCourse })}</>
  ) : (
    <DataView data={data} />
  )
}

const MOBILE_NAV = [
  { value: 'overview', label: 'Beranda', icon: LayoutDashboard },
  { value: 'presensi', label: 'Presensi', icon: CalendarCheck },
  { value: 'kulino', label: 'Kulino', icon: Laptop },
  { value: 'pengumuman-dosen', label: 'Info', icon: Megaphone },
  { value: 'profile', label: 'Profil', icon: UserCircle },
] as const

function tabToUrl(tab: string): string {
  if (!tab || tab === 'overview') return '/'
  if (tab === 'api-docs') return '/docs'
  return `/?tab=${encodeURIComponent(tab)}`
}

function urlToTab(): string {
  if (window.location.pathname === '/docs') return 'api-docs'
  return new URLSearchParams(window.location.search).get('tab') || 'overview'
}

export function Dashboard({ token, onLogout, initialTab = 'overview' }: Props) {
  const [activeTab, setActiveTab] = useState<string>(initialTab)
  const [prevTab, setPrevTab] = useState<string>('overview')
  const [kulinoTargetCode, setKulinoTargetCode] = useState<string | null>(null)
  const [refreshKey, setRefreshKey] = useState(0)

  const navigateTab = useCallback(
    (next: string) => {
      if (next === 'api-docs' && activeTab !== 'api-docs') {
        setPrevTab(activeTab)
      }
      if (next !== activeTab) {
        const nextUrl = tabToUrl(next)
        if (`${window.location.pathname}${window.location.search}` !== nextUrl) {
          window.history.pushState({ tab: next }, '', nextUrl)
        }
      }
      setActiveTab(next)
    },
    [activeTab]
  )

  useEffect(() => {
    const onPopState = () => {
      setActiveTab(urlToTab())
    }
    window.addEventListener('popstate', onPopState)
    return () => window.removeEventListener('popstate', onPopState)
  }, [])

  const openKulinoCourse = useCallback(
    (kdmk?: string) => {
      setKulinoTargetCode(kdmk || null)
      navigateTab('kulino')
    },
    [navigateTab]
  )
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

  if (activeTab === 'api-docs') {
    return (
      <>
        <Suspense
          fallback={
            <div className="flex min-h-screen items-center justify-center text-sm text-muted-foreground">
              Memuat dokumentasi API...
            </div>
          }
        >
          <ApiDocsView
            token={token}
            onBack={() => navigateTab(prevTab === 'api-docs' ? 'overview' : prevTab)}
          />
        </Suspense>
        <Toaster />
      </>
    )
  }

  return (
    <SidebarProvider>
      <AppSidebar
        mini={mini}
        activeTab={activeTab}
        onSelect={navigateTab}
        onLogout={onLogout}
      />
      <SidebarInset>
        <SiteHeader
          groupTitle={groupTitle}
          pageTitle={pageTitle}
          onNavigateHome={() => navigateTab('overview')}
          onRefresh={handleRefresh}
          onSelectTab={navigateTab}
        />
        <main className="@container/main flex flex-1 flex-col gap-6 p-4 lg:p-6">
          {activeTab === 'overview' ? (
            <Suspense fallback={<TabSkeleton tab="overview" />}>
              <OverviewView
                token={token}
                refreshKey={refreshKey}
                mini={mini}
                summary={summary}
                summaryLoading={summaryLoading}
                onNavigate={navigateTab}
                onOpenKulinoCourse={openKulinoCourse}
              />
            </Suspense>
          ) : activeTab === 'kulino' ? (
            <Suspense fallback={<TabSkeleton tab="kulino" />}>
              <KulinoView
                defaultUsername={mini?.nim}
                refreshKey={refreshKey}
                siadinToken={token}
                initialCourseCode={kulinoTargetCode}
                onConsumeInitialCourse={() => setKulinoTargetCode(null)}
              />
            </Suspense>
          ) : (
            <TabContent
              path={`/${activeTab}`}
              token={token}
              refreshKey={refreshKey}
              onRetry={handleRefresh}
              onOpenKulinoCourse={openKulinoCourse}
            />
          )}
        </main>
        <div className="pb-16 md:pb-0">
          <AppFooter onOpenDocs={() => navigateTab('api-docs')} />
        </div>
      </SidebarInset>
      <nav
        aria-label="Navigasi cepat mobile"
        className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t bg-background/95 backdrop-blur md:hidden"
      >
        {MOBILE_NAV.map((item) => {
          const Icon = item.icon
          const active = activeTab === item.value
          return (
            <button
              key={item.value}
              type="button"
              onClick={() => navigateTab(item.value)}
              className={`flex flex-col items-center justify-center gap-1 py-2 text-[11px] font-medium transition-colors ${
                active ? 'text-primary' : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              <Icon className="size-4" />
              <span>{item.label}</span>
            </button>
          )
        })}
      </nav>
      <Toaster />
    </SidebarProvider>
  )
}
