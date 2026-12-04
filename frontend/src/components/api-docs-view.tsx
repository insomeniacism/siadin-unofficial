import { useEffect, useState } from 'react'
import { ArrowLeft, Copy, Download, Moon, Sun } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Separator } from '@/components/ui/separator'

type ApiDocsViewProps = {
  token?: string
  onBack?: () => void
}

export function ApiDocsView({ token, onBack }: ApiDocsViewProps) {
  const [isDark, setIsDark] = useState(() =>
    typeof document !== 'undefined' && document.documentElement.classList.contains('dark')
  )

  useEffect(() => {
    const el = document.documentElement
    const update = () => setIsDark(el.classList.contains('dark'))
    update()
    const observer = new MutationObserver(update)
    observer.observe(el, { attributes: true, attributeFilter: ['class'] })
    return () => observer.disconnect()
  }, [])

  function toggleTheme() {
    const next = !isDark
    setIsDark(next)
    document.documentElement.classList.toggle('dark', next)
    localStorage.setItem('siadin_theme', next ? 'dark' : 'light')
  }

  async function handleCopyToken() {
    if (!token) return
    try {
      await navigator.clipboard.writeText(token)
      toast.success('Token Bearer SiAdin berhasil disalin')
    } catch {
      toast.error('Gagal menyalin token ke clipboard')
    }
  }

  return (
    <div className="flex h-svh w-full flex-col bg-background">
      <header className="flex h-12 shrink-0 items-center justify-between gap-3 border-b bg-background/95 px-4 backdrop-blur">
        <div className="flex items-center gap-2.5">
          {onBack && (
            <>
              <Button variant="ghost" size="sm" onClick={onBack}>
                <ArrowLeft data-icon="inline-start" />
                Kembali
              </Button>
              <Separator orientation="vertical" className="h-4" />
            </>
          )}
          <div className="flex items-baseline gap-2">
            <span className="text-sm font-semibold tracking-tight">SiAdin+ API Docs</span>
            <span className="hidden text-xs text-muted-foreground sm:inline">
              OpenAPI 3.1 · Scalar
            </span>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          {token && (
            <Button variant="outline" size="sm" onClick={handleCopyToken}>
              <Copy data-icon="inline-start" />
              <span className="hidden sm:inline">Salin Token Sesi</span>
              <span className="sm:hidden">Token</span>
            </Button>
          )}
          <Button variant="outline" size="sm" asChild>
            <a href="/api/openapi.json" target="_blank" rel="noreferrer">
              <Download data-icon="inline-start" />
              <span className="hidden sm:inline">OpenAPI JSON</span>
              <span className="sm:hidden">JSON</span>
            </a>
          </Button>
          <Button
            variant="ghost"
            size="icon"
            onClick={toggleTheme}
            aria-label={isDark ? 'Mode Terang' : 'Mode Gelap'}
          >
            {isDark ? <Sun /> : <Moon />}
          </Button>
        </div>
      </header>

      <iframe
        src={`/api/docs?theme=${isDark ? 'dark' : 'light'}`}
        title="SiAdin+ API Docs"
        className="w-full flex-1 border-0 bg-background"
      />
    </div>
  )
}
