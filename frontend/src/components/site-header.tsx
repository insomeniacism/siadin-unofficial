import { useEffect, useMemo, useState } from 'react'
import { toast } from 'sonner'
import { Moon, RefreshCw, Search, Sun, UserCircle } from 'lucide-react'
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from '@/components/ui/breadcrumb'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Separator } from '@/components/ui/separator'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { SidebarTrigger } from '@/components/ui/sidebar'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { getIsDark, toggleThemeWithTransition } from '@/lib/theme'
import { NAV_GROUPS } from './nav-config'

type SiteHeaderProps = {
  groupTitle: string
  pageTitle: string
  onNavigateHome: () => void
  onRefresh: () => void
  onSelectTab?: (value: string) => void
}

export function SiteHeader({
  groupTitle,
  pageTitle,
  onNavigateHome,
  onRefresh,
  onSelectTab,
}: SiteHeaderProps) {
  const [dark, setDark] = useState(getIsDark)
  const [jumpOpen, setJumpOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [activeIndex, setActiveIndex] = useState(0)
  const [refreshing, setRefreshing] = useState(false)

  function handleRefreshClick() {
    setRefreshing(true)
    onRefresh()
    toast.success('Memperbarui data...')
    setTimeout(() => setRefreshing(false), 600)
  }

  useEffect(() => {
    const saved = localStorage.getItem('siadin_theme')
    if (saved === 'dark') {
      document.documentElement.classList.add('dark')
      setDark(true)
    } else if (saved === 'light') {
      document.documentElement.classList.remove('dark')
      setDark(false)
    }
  }, [])

  useEffect(() => {
    if (!onSelectTab) return
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setJumpOpen((prev) => !prev)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [onSelectTab])

  function toggleTheme(e: React.MouseEvent<HTMLButtonElement>) {
    toggleThemeWithTransition(e, setDark)
  }

  const allItems = useMemo(() => {
    const items = NAV_GROUPS.flatMap((group) =>
      group.items.map((item) => ({
        group: group.title,
        value: item.value,
        label: item.label,
        icon: item.icon,
      }))
    )
    items.push({
      group: 'Akademik',
      value: 'profile',
      label: 'Profil Mahasiswa',
      icon: UserCircle,
    })
    return items
  }, [])

  const filteredItems = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return allItems
    return allItems.filter(
      (item) =>
        item.label.toLowerCase().includes(q) ||
        item.group.toLowerCase().includes(q) ||
        item.value.toLowerCase().includes(q)
    )
  }, [allItems, query])

  useEffect(() => {
    setActiveIndex(0)
  }, [query, jumpOpen])

  function handleSelect(value: string) {
    setJumpOpen(false)
    setQuery('')
    setActiveIndex(0)
    onSelectTab?.(value)
  }

  return (
    <>
      <header className="flex h-12 shrink-0 items-center justify-between gap-2 border-b bg-background/95 px-4 backdrop-blur transition-[width,height] ease-linear lg:px-6">
        <div className="flex min-w-0 items-center gap-2">
          <SidebarTrigger className="-ml-1" />
          <Separator orientation="vertical" className="mx-1 data-[orientation=vertical]:h-4" />
          <Breadcrumb className="min-w-0">
            <BreadcrumbList className="flex-nowrap">
              <BreadcrumbItem className="hidden md:block">
                <BreadcrumbLink asChild>
                  <button type="button" onClick={onNavigateHome}>
                    SiAdin+
                  </button>
                </BreadcrumbLink>
              </BreadcrumbItem>
              <BreadcrumbSeparator className="hidden md:block" />
              <BreadcrumbItem className="hidden sm:block">
                <span className="text-muted-foreground">{groupTitle}</span>
              </BreadcrumbItem>
              <BreadcrumbSeparator className="hidden sm:block" />
              <BreadcrumbItem className="min-w-0">
                <BreadcrumbPage className="truncate">{pageTitle}</BreadcrumbPage>
              </BreadcrumbItem>
            </BreadcrumbList>
          </Breadcrumb>
        </div>

        <div className="flex shrink-0 items-center gap-1">
          {onSelectTab && (
            <Button
              variant="outline"
              size="sm"
              className="mr-1 h-8 gap-2 px-2.5 text-xs text-muted-foreground"
              onClick={() => {
                setQuery('')
                setJumpOpen(true)
              }}
            >
              <Search className="size-3.5" />
              <span className="hidden sm:inline">Cari menu...</span>
              <kbd className="hidden rounded border bg-muted px-1.5 py-0.5 text-[10px] font-medium text-foreground/70 md:inline">
                ⌘K
              </kbd>
            </Button>
          )}

          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="ghost"
                size="icon"
                onClick={handleRefreshClick}
                aria-label="Muat ulang data"
              >
                <RefreshCw className={refreshing ? 'animate-spin' : ''} />
              </Button>
            </TooltipTrigger>
            <TooltipContent>Muat ulang data</TooltipContent>
          </Tooltip>

          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="ghost"
                size="icon"
                onClick={toggleTheme}
                aria-label="Ubah tema"
                className="transition-transform duration-300 active:scale-90"
              >
                {dark ? <Sun className="transition-transform duration-300" /> : <Moon className="transition-transform duration-300" />}
              </Button>
            </TooltipTrigger>
            <TooltipContent>{dark ? 'Mode Terang' : 'Mode Gelap'}</TooltipContent>
          </Tooltip>
        </div>
      </header>

      <Dialog open={jumpOpen} onOpenChange={setJumpOpen}>
        <DialogContent
          showCloseButton={false}
          className="gap-0 overflow-hidden p-0 sm:max-w-lg"
        >
          <DialogHeader className="sr-only">
            <DialogTitle>Navigasi Cepat</DialogTitle>
            <DialogDescription>
              Ketik nama menu untuk berpindah halaman dengan cepat (Ctrl+K / ⌘K)
            </DialogDescription>
          </DialogHeader>

          <div className="flex items-center gap-2 border-b px-3.5 py-2.5">
            <Search className="size-4 shrink-0 text-muted-foreground" />
            <Input
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'ArrowDown' && filteredItems.length > 0) {
                  e.preventDefault()
                  setActiveIndex((prev) => (prev + 1) % filteredItems.length)
                } else if (e.key === 'ArrowUp' && filteredItems.length > 0) {
                  e.preventDefault()
                  setActiveIndex(
                    (prev) => (prev - 1 + filteredItems.length) % filteredItems.length
                  )
                } else if (e.key === 'Enter' && filteredItems.length > 0) {
                  e.preventDefault()
                  const picked = filteredItems[activeIndex] ?? filteredItems[0]
                  if (picked) handleSelect(picked.value)
                }
              }}
              placeholder="Cari KRS, Presensi, Kulino, API Docs..."
              className="h-9 border-0 bg-transparent px-0 shadow-none focus-visible:ring-0"
            />
            <kbd className="hidden shrink-0 rounded border bg-muted px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground sm:inline">
              ESC
            </kbd>
          </div>

          <div className="max-h-[340px] overflow-y-auto p-2">
            {filteredItems.length === 0 ? (
              <p className="py-10 text-center text-sm text-muted-foreground">
                Tidak ada menu yang cocok.
              </p>
            ) : (
              <div className="flex flex-col gap-0.5">
                {filteredItems.map((item, idx) => {
                  const Icon = item.icon
                  const isActive = idx === activeIndex
                  return (
                    <button
                      key={item.value}
                      type="button"
                      onMouseEnter={() => setActiveIndex(idx)}
                      onClick={() => handleSelect(item.value)}
                      className={`flex w-full items-center justify-between rounded-lg px-3 py-2.5 text-left text-sm transition-colors ${
                        isActive
                          ? 'bg-accent text-accent-foreground'
                          : 'text-foreground hover:bg-muted/60'
                      }`}
                    >
                      <span className="flex items-center gap-2.5">
                        <Icon
                          className={`size-4 ${
                            isActive ? 'text-primary' : 'text-muted-foreground'
                          }`}
                        />
                        <span className="font-medium">{item.label}</span>
                      </span>
                      <span className="rounded-md border bg-background/70 px-2 py-0.5 text-[11px] text-muted-foreground">
                        {item.group}
                      </span>
                    </button>
                  )
                })}
              </div>
            )}
          </div>

          <div className="flex items-center justify-between border-t bg-muted/30 px-3.5 py-2 text-[11px] text-muted-foreground">
            <span>Navigasi cepat SiAdin+</span>
            <span>↑↓ navigasi · Enter buka · Esc tutup</span>
          </div>
        </DialogContent>
      </Dialog>
    </>
  )
}
