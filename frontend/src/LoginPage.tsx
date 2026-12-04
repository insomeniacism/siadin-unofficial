import { useState } from 'react'
import {
  Code2,
  Eye,
  EyeOff,
  Loader2,
  LockKeyhole,
  Moon,
  ShieldCheck,
  Sun,
  UserRound,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Field, FieldGroup, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { AppFooter } from '@/components/app-footer'
import { login } from './api'

type Props = {
  onLogin: (token: string) => void
  onOpenDocs?: () => void
}

export function LoginPage({ onLogin, onOpenDocs }: Props) {
  const [nim, setNim] = useState('')
  const [pass, setPass] = useState('')
  const [showPass, setShowPass] = useState(false)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const [dark, setDark] = useState(() =>
    typeof document !== 'undefined' && document.documentElement.classList.contains('dark')
  )

  function toggleTheme() {
    const next = !dark
    setDark(next)
    document.documentElement.classList.toggle('dark', next)
    localStorage.setItem('siadin_theme', next ? 'dark' : 'light')
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setError('')
    setLoading(true)
    try {
      const res = await login(nim, pass)
      if (res.kulino?.wstoken) {
        localStorage.setItem('kulino_token', res.kulino.wstoken)
        localStorage.setItem('kulino_userid', String(res.kulino.userid))
      }
      onLogin(res.data.access_token)
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="grid min-h-svh w-full lg:grid-cols-12">
      {/* Left Video Panel */}
      <aside className="relative hidden overflow-hidden bg-gradient-to-br from-[#0b2545] via-[#114d91] to-[#0f3566] p-10 text-white lg:col-span-6 lg:block xl:col-span-7">
        <video
          autoPlay
          loop
          muted
          playsInline
          preload="auto"
          poster="/login-bg-poster.jpg"
          src="/login-bg.mp4"
          className="absolute inset-0 h-full w-full object-cover"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#0b2545]/70 via-[#0b2545]/25 to-[#0b2545]/45"
        />
        <div className="relative z-10">
          <p className="text-lg font-bold tracking-tight">SiAdin+</p>
          <p className="text-xs text-sky-100/80">SiAdin &amp; LMS Kulino</p>
        </div>
      </aside>

      {/* Right Login Form Panel */}
      <main className="flex flex-col justify-between bg-background p-6 md:p-10 lg:col-span-6 xl:col-span-5">
        <div className="flex items-center justify-between gap-2">
          <div className="lg:invisible">
            <span className="font-bold tracking-tight">SiAdin+</span>
          </div>

          <div className="flex items-center gap-1.5">
            {onOpenDocs && (
              <Button variant="ghost" size="sm" onClick={onOpenDocs}>
                <Code2 data-icon="inline-start" />
                API Docs
              </Button>
            )}
            <Button
              variant="ghost"
              size="icon"
              onClick={toggleTheme}
              aria-label={dark ? 'Mode Terang' : 'Mode Gelap'}
            >
              {dark ? <Sun /> : <Moon />}
            </Button>
          </div>
        </div>

        <div className="mx-auto my-8 w-full max-w-sm">
          <div className="mb-6 flex flex-col gap-1.5">
            <h2 className="text-2xl font-bold tracking-tight">Selamat datang kembali</h2>
            <p className="text-sm text-muted-foreground">
              Masuk dengan NIM dan password akun SiAdin Anda
            </p>
          </div>

          <Card className="shadow-sm">
            <CardHeader className="pb-4">
              <CardTitle className="text-base">Masuk ke Portal</CardTitle>
              <CardDescription>
                Sesi SiAdin &amp; Kulino akan terhubung otomatis
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={submit}>
                <FieldGroup>
                  <Field>
                    <FieldLabel htmlFor="nim">Nomor Induk Mahasiswa</FieldLabel>
                    <div className="relative">
                      <UserRound
                        data-icon="inline-start"
                        className="pointer-events-none absolute inset-y-0 left-3 my-auto size-4 text-muted-foreground"
                      />
                      <Input
                        id="nim"
                        value={nim}
                        onChange={(e) => setNim(e.target.value)}
                        placeholder="A11.2026.00001"
                        autoComplete="username"
                        required
                        className="pl-10 font-mono"
                      />
                    </div>
                  </Field>

                  <Field>
                    <FieldLabel htmlFor="pass">Password</FieldLabel>
                    <div className="relative">
                      <LockKeyhole
                        data-icon="inline-start"
                        className="pointer-events-none absolute inset-y-0 left-3 my-auto size-4 text-muted-foreground"
                      />
                      <Input
                        id="pass"
                        type={showPass ? 'text' : 'password'}
                        value={pass}
                        onChange={(e) => setPass(e.target.value)}
                        placeholder="Masukkan password"
                        autoComplete="current-password"
                        required
                        className="pl-10 pr-10"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPass((v) => !v)}
                        aria-label={showPass ? 'Sembunyikan password' : 'Tampilkan password'}
                        className="absolute inset-y-0 right-1.5 my-auto flex size-7 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                      >
                        {showPass ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                      </button>
                    </div>
                  </Field>

                  {error && (
                    <div
                      role="alert"
                      className="rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive"
                    >
                      {error}
                    </div>
                  )}

                  <Button type="submit" disabled={loading} className="w-full">
                    {loading && <Loader2 data-icon="inline-start" className="animate-spin" />}
                    {loading ? 'Memproses...' : 'Masuk ke Portal'}
                  </Button>
                </FieldGroup>
              </form>

              <p className="mt-4 flex items-center gap-1.5 whitespace-nowrap text-[11px] text-muted-foreground">
                <ShieldCheck className="size-3.5 shrink-0 text-primary" />
                <span>Langsung ke server resmi · kredensial tidak disimpan.</span>
              </p>
            </CardContent>
          </Card>
        </div>

        <AppFooter compact onOpenDocs={onOpenDocs} />
      </main>
    </div>
  )
}
