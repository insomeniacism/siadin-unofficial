import { useEffect, useState, type ReactNode } from 'react'
import { Card, CardContent } from '@/components/ui/card'
import { DataView } from '@/components/DataView'
import { getJson } from './api'
import { photoUrl } from '@/lib/format'
import {
  ProfileView,
  SisaMasaStudiView,
  KrsView,
  KhsView,
  JadwalUjianView,
  TagihanView,
  InfoPembayaranView,
  SkripsiView,
  PermohonanSuratView,
} from './views'
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarInset,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
  SidebarRail,
  SidebarTrigger,
  useSidebar,
} from '@/components/ui/sidebar'
import { Separator } from '@/components/ui/separator'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import {
  UserCircle,
  CalendarClock,
  FileText,
  BookOpen,
  CalendarDays,
  Receipt,
  CreditCard,
  GraduationCap,
  Mail,
  HelpCircle,
  LogOut,
  GraduationCap as LogoIcon,
} from 'lucide-react'

type Props = {
  token: string
  onLogout: () => void
}

type MiniProfile = {
  data?: { nim?: string; nama?: string; foto?: string }
}

type MenuItem = { value: string; label: string; icon: typeof UserCircle }

const MENU_GROUPS: { title: string; items: MenuItem[] }[] = [
  {
    title: 'Akademik',
    items: [
      { value: 'profile', label: 'Profil', icon: UserCircle },
      { value: 'sisa-masa-studi', label: 'Sisa Masa Studi', icon: CalendarClock },
    ],
  },
  {
    title: 'Perkuliahan',
    items: [
      { value: 'krs', label: 'KRS', icon: FileText },
      { value: 'khs', label: 'KHS', icon: BookOpen },
      { value: 'jadwal-uts', label: 'Jadwal UTS', icon: CalendarDays },
      { value: 'jadwal-uas', label: 'Jadwal UAS', icon: CalendarDays },
    ],
  },
  {
    title: 'Keuangan',
    items: [
      { value: 'tagihan', label: 'Tagihan', icon: Receipt },
      { value: 'info-pembayaran', label: 'Info Pembayaran', icon: CreditCard },
    ],
  },
  {
    title: 'Lainnya',
    items: [
      { value: 'skripsi', label: 'Skripsi', icon: GraduationCap },
      { value: 'permohonan-surat', label: 'Permohonan Surat', icon: Mail },
    ],
  },
]

const VIEWS: Record<string, (d: unknown) => ReactNode> = {
  profile: (d) => <ProfileView data={d} />,
  'sisa-masa-studi': (d) => <SisaMasaStudiView data={d} />,
  krs: (d) => <KrsView data={d} />,
  khs: (d) => <KhsView data={d} />,
  'jadwal-uts': (d) => <JadwalUjianView data={d} kind="uts" />,
  'jadwal-uas': (d) => <JadwalUjianView data={d} kind="uas" />,
  tagihan: (d) => <TagihanView data={d} />,
  'info-pembayaran': (d) => <InfoPembayaranView data={d} />,
  skripsi: (d) => <SkripsiView data={d} />,
  'permohonan-surat': (d) => <PermohonanSuratView data={d} />,
}

function Skeleton() {
  return (
    <div className="space-y-4">
      <div className="h-8 w-48 animate-pulse rounded-md bg-muted" />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {[1, 2, 3].map((i) => (
          <div key={i} className="h-24 animate-pulse rounded-xl bg-muted" />
        ))}
      </div>
    </div>
  )
}

function JsonCard({ title: _title, path, token }: { title: string; path: string; token: string }) {
  const [data, setData] = useState<unknown>(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let alive = true
    setLoading(true)
    setError('')
    getJson<unknown>(path, token)
      .then((d) => alive && setData(d))
      .catch((e) => alive && setError((e as Error).message))
      .finally(() => alive && setLoading(false))
    return () => { alive = false }
  }, [path, token])

  const view = VIEWS[path.slice(1)]
  return (
    <div className="space-y-6">
      {loading && <Skeleton />}
      {error && (
        <Card className="border-destructive/50 bg-destructive/5">
          <CardContent className="flex items-center gap-3 py-6">
            <HelpCircle className="size-5 text-destructive" />
            <div>
              <p className="font-medium text-destructive">Gagal memuat data</p>
              <p className="text-sm text-muted-foreground">{error}</p>
            </div>
          </CardContent>
        </Card>
      )}
      {!loading && !error && view?.(data)}
      {!loading && !error && !view && <DataView data={data} />}
    </div>
  )
}

function SidebarUser({ mini }: { mini: MiniProfile['data'] }) {
  const name = mini?.nama
  const nim = mini?.nim
  const initials = (name ?? '?').charAt(0).toUpperCase()

  return (
    <div className="flex items-center gap-3 rounded-lg bg-sidebar-accent p-2.5">
      <Avatar className="size-9 rounded-lg">
        {mini?.foto ? <AvatarImage src={photoUrl(mini.foto)} alt={name ?? ''} /> : null}
        <AvatarFallback className="rounded-lg">{initials}</AvatarFallback>
      </Avatar>
      <div className="grid flex-1 text-left text-sm leading-tight">
        <span className="truncate font-medium">{name}</span>
        <span className="truncate text-xs text-muted-foreground">{nim}</span>
      </div>
    </div>
  )
}

function AppSidebar({ mini, activeTab, onSelect, onLogout }: {
  mini: MiniProfile['data']
  activeTab: string
  onSelect: (v: string) => void
  onLogout: () => void
}) {
  const { isMobile } = useSidebar()

  return (
    <Sidebar collapsible="offcanvas">
      <SidebarHeader>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton size="lg" asChild>
              <a href="#">
                <div className="flex aspect-square size-8 items-center justify-center rounded-lg bg-primary text-primary-foreground">
                  <LogoIcon className="size-4" />
                </div>
                <div className="grid flex-1 text-left text-sm leading-tight">
                  <span className="truncate font-semibold">SiAdin</span>
                  <span className="truncate text-xs text-muted-foreground">
                    Portal Mahasiswa
                  </span>
                </div>
              </a>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>

      <SidebarContent>
        {MENU_GROUPS.map((group) => (
          <SidebarGroup key={group.title}>
            <SidebarGroupLabel>{group.title}</SidebarGroupLabel>
            <SidebarMenu>
              {group.items.map((item) => {
                const Icon = item.icon
                const isActive = activeTab === item.value
                return (
                  <SidebarMenuItem key={item.value}>
                    <SidebarMenuButton
                      onClick={() => onSelect(item.value)}
                      isActive={isActive}
                      tooltip={item.label}
                    >
                      <Icon />
                      <span>{item.label}</span>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                )
              })}
            </SidebarMenu>
          </SidebarGroup>
        ))}
      </SidebarContent>

      <SidebarFooter>
        {mini && <SidebarUser mini={mini} />}
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton onClick={onLogout} className="text-destructive hover:bg-destructive/10">
              <LogOut />
              <span>{isMobile ? 'Keluar' : 'Keluar'}</span>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  )
}

export function Dashboard({ token, onLogout }: Props) {
  const [activeTab, setActiveTab] = useState<string>('profile')
  const [mini, setMini] = useState<MiniProfile['data']>()

  useEffect(() => {
    getJson<MiniProfile>('/mini-profile', token)
      .then((r) => setMini(r.data))
      .catch(() => {})
  }, [token])

  const activeLabel =
    MENU_GROUPS.flatMap((g) => g.items).find((i) => i.value === activeTab)?.label ?? 'Dashboard'

  return (
    <SidebarProvider>
      <AppSidebar
        mini={mini}
        activeTab={activeTab}
        onSelect={setActiveTab}
        onLogout={onLogout}
      />
      <SidebarInset>
        <header className="sticky top-0 z-10 flex h-16 shrink-0 items-center gap-2 border-b bg-background px-4 transition-[width,height] ease-linear group-has-data-[collapsible=icon]/sidebar-wrapper:h-16 md:px-6">
          <SidebarTrigger className="-ml-1" />
          <Separator orientation="vertical" className="mr-2 h-4" />
          <div>
            <h1 className="text-lg font-semibold">{activeLabel}</h1>
            <p className="text-xs text-muted-foreground">
              {new Date().toLocaleDateString('id-ID', {
                weekday: 'long',
                day: 'numeric',
                month: 'long',
                year: 'numeric',
              })}
            </p>
          </div>
        </header>
        <div className="flex flex-1 flex-col gap-4 p-4 md:p-6">
          <JsonCard title={activeLabel} path={`/${activeTab}`} token={token} />
        </div>
      </SidebarInset>
    </SidebarProvider>
  )
}
