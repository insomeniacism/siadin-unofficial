import { useState } from 'react'
import { LoginPage } from './LoginPage'
import { Dashboard } from './Dashboard'

export default function App() {
  const [token, setToken] = useState(localStorage.getItem('siadin_token') ?? '')

  function handleLogin(t: string) {
    localStorage.setItem('siadin_token', t)
    setToken(t)
  }

  function handleLogout() {
    localStorage.removeItem('siadin_token')
    localStorage.removeItem('kulino_token')
    localStorage.removeItem('kulino_userid')
    setToken('')
  }

  return token ? <Dashboard token={token} onLogout={handleLogout} /> : <LoginPage onLogin={handleLogin} />
}
