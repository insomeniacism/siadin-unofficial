import { Suspense, lazy, useCallback, useEffect, useState } from 'react'
import { Loader2 } from 'lucide-react'
import { toast } from 'sonner'
import { Toaster } from '@/components/ui/sonner'
import { clearApiCache, resetAuthExpiredGuard, setAuthExpiredHandler } from './api'
import { LoginPage } from './LoginPage'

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

export default function App() {
  const [token, setToken] = useState(localStorage.getItem('siadin_token') ?? '')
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
  }, [])

  useEffect(() => {
    if (!token) {
      setAuthExpiredHandler(null)
      return
    }
    setAuthExpiredHandler(() => {
      clearSession()
      toast.error('Sesi SIADIN telah berakhir. Silakan login kembali.')
    })
    return () => setAuthExpiredHandler(null)
  }, [token, clearSession])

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
    if (window.location.search || window.location.pathname !== '/') {
      window.history.replaceState({}, '', '/')
    }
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
