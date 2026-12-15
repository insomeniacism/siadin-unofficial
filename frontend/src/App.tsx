import { Suspense, lazy, useCallback, useEffect, useLayoutEffect, useState } from 'react'
import { Loader2 } from 'lucide-react'
import { toast } from 'sonner'
import { Toaster } from '@/components/ui/sonner'
import { clearApiCache, isJwtExpired, resetAuthExpiredGuard, setAuthExpiredHandler } from './api'
import { LoginPage } from './LoginPage'
import { registerWebMcpTools } from '@/lib/webmcp'

const Dashboard = lazy(() =>
  import('./Dashboard').then((m) => ({ default: m.Dashboard }))
)
const ApiDocsView = lazy(() =>
  import('@/components/api-docs-view').then((m) => ({ default: m.ApiDocsView }))
)

function FullPageLoader({ label }: { label: string }) {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-3 bg-background text-sm text-muted-foreground">
      <Loader2 className="size-6 animate-spin text-primary" />
      <span>{label}</span>
    </div>
  )
}

function readInitialTab(): string {
  if (window.location.pathname === '/docs') return 'api-docs'
  const tab = new URLSearchParams(window.location.search).get('tab')
  return tab || 'overview'
}

function readValidStoredToken(): string {
  const saved = localStorage.getItem('siadin_token') ?? ''
  if (!saved || isJwtExpired(saved)) {
    if (saved) {
      localStorage.removeItem('siadin_token')
      localStorage.removeItem('kulino_token')
      localStorage.removeItem('kulino_userid')
    }
    return ''
  }
  return saved
}

export default function App() {
  const [token, setToken] = useState(readValidStoredToken)
  const [showDocs, setShowDocs] = useState(() => window.location.pathname === '/docs')

  useEffect(() => {
    const onPopState = () => {
      setShowDocs(window.location.pathname === '/docs')
    }
    window.addEventListener('popstate', onPopState)
    return () => window.removeEventListener('popstate', onPopState)
  }, [])

  const clearSession = useCallback(() => {
    clearApiCache()
    localStorage.removeItem('siadin_token')
    localStorage.removeItem('kulino_token')
    localStorage.removeItem('kulino_userid')
    setToken('')
    if (window.location.search || window.location.pathname !== '/') {
      window.history.replaceState({}, '', '/')
    }
  }, [])

  useLayoutEffect(() => {
    if (!token) {
      setAuthExpiredHandler(null)
      return
    }
    setAuthExpiredHandler(() => {
      clearSession()
      toast.error('Sesi login telah berakhir. Silakan masuk kembali.')
    })
    return () => setAuthExpiredHandler(null)
  }, [token, clearSession])

  // WebMCP: tool SiAdin+ tersedia untuk agen AI di browser selama sesi login aktif.
  useEffect(() => {
    if (!token) return
    return registerWebMcpTools(token)
  }, [token])

  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === 'siadin_token' && !e.newValue) {
        clearSession()
      }
    }
    window.addEventListener('storage', onStorage)
    return () => window.removeEventListener('storage', onStorage)
  }, [clearSession])

  function openDocs() {
    window.history.pushState({}, '', '/docs')
    setShowDocs(true)
  }

  function closeDocs() {
    window.history.pushState({}, '', '/')
    setShowDocs(false)
  }

  function handleLogin(t: string) {
    resetAuthExpiredGuard()
    localStorage.setItem('siadin_token', t)
    setToken(t)
    if (window.location.pathname === '/docs') {
      window.history.replaceState({}, '', '/')
      setShowDocs(false)
    }
  }

  function handleLogout() {
    resetAuthExpiredGuard()
    clearSession()
  }

  if (!token && showDocs) {
    return (
      <>
        <Suspense fallback={<FullPageLoader label="Memuat dokumentasi API..." />}>
          <ApiDocsView onBack={closeDocs} />
        </Suspense>
        <Toaster />
      </>
    )
  }

  return token ? (
    <Suspense fallback={<FullPageLoader label="Memuat portal SiAdin+..." />}>
      <Dashboard token={token} onLogout={handleLogout} initialTab={readInitialTab()} />
    </Suspense>
  ) : (
    <>
      <LoginPage onLogin={handleLogin} onOpenDocs={openDocs} />
      <Toaster />
    </>
  )
}
