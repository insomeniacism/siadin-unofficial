import {
  Award,
  BookOpen,
  CalendarCheck,
  CalendarDays,
  CreditCard,
  FileText,
  FolderOpen,
  GraduationCap,
  Laptop,
  LayoutDashboard,
  Mail,
  Receipt,
  TrendingUp,
  type LucideIcon,
} from 'lucide-react'

export type NavItem = {
  value: string
  label: string
  icon: LucideIcon
}

export type NavGroup = {
  title: string
  items: NavItem[]
}

export const NAV_GROUPS: NavGroup[] = [
  {
    title: 'Utama',
    items: [
      { value: 'overview', label: 'Dashboard', icon: LayoutDashboard },
    ],
  },
  {
    title: 'Akademik',
    items: [
      { value: 'grafik', label: 'Grafik IP', icon: TrendingUp },
      { value: 'transkrip', label: 'Transkrip', icon: Award },
      { value: 'materi-ajar', label: 'Materi Ajar', icon: FolderOpen },
    ],
  },
  {
    title: 'Perkuliahan',
    items: [
      { value: 'presensi', label: 'Jadwal & Presensi', icon: CalendarCheck },
      { value: 'krs', label: 'KRS', icon: FileText },
      { value: 'khs', label: 'KHS', icon: BookOpen },
      { value: 'jadwal-uts', label: 'Jadwal UTS', icon: CalendarDays },
      { value: 'jadwal-uas', label: 'Jadwal UAS', icon: CalendarDays },
      { value: 'kulino', label: 'Kulino (LMS)', icon: Laptop },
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

export function findNavItem(value: string): { group: string; item: NavItem } | undefined {
  for (const group of NAV_GROUPS) {
    const item = group.items.find((i) => i.value === value)
    if (item) {
      return { group: group.title, item }
    }
  }
  return undefined
}
