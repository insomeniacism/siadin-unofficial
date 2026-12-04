import { useEffect, useState } from 'react'
import { Toaster } from '@/components/ui/sonner'
import { ApiDocsView } from '@/components/api-docs-view'
import { clearApiCache } from './api'
import { LoginPage } from './LoginPage'
import { Dashboard } from './Dashboard'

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

  function openDocs() {
    window.history.pushState({}, '', '/docs')
    setShowDocs(true)
  }

  function closeDocs() {
    window.history.pushState({}, '', '/')
    setShowDocs(false)
  }

  function handleLogin(t: string) {
    localStorage.setItem('siadin_token', t)
    setToken(t)
    if (window.location.pathname === '/docs') {
      window.history.replaceState({}, '', '/')
      setShowDocs(false)
    }
  }

  function handleLogout() {
    clearApiCache()
    localStorage.removeItem('siadin_token')
    localStorage.removeItem('kulino_token')
    localStorage.removeItem('kulino_userid')
    setToken('')
  }

  if (!token && showDocs) {
    return (
      <>
        <ApiDocsView onBack={closeDocs} />
        <Toaster />
      </>
    )
  }

  return token ? (
    <Dashboard token={token} onLogout={handleLogout} initialTab={showDocs ? 'api-docs' : 'overview'} />
  ) : (
    <LoginPage onLogin={handleLogin} onOpenDocs={openDocs} />
  )
}
