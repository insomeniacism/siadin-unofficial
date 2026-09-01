import { useState } from 'react'
import { GraduationCap, LockKeyhole, UserRound, Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import {
  Field,
  FieldGroup,
  FieldLabel,
} from '@/components/ui/field'
import { login } from './api'

type Props = {
  onLogin: (token: string) => void
}

export function LoginPage({ onLogin }: Props) {
  const [nim, setNim] = useState('')
  const [pass, setPass] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setError('')
    setLoading(true)
    try {
      const res = await login(nim, pass)
      onLogin(res.data.access_token)
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="flex min-h-svh w-full items-center justify-center bg-muted/30 p-6 md:p-10">
      <div className="w-full max-w-sm">
        <div className="mb-8 flex flex-col items-center gap-3 text-center">
          <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-primary text-primary-foreground shadow-lg">
            <GraduationCap className="size-7" />
          </div>
          <div>
            <h1 className="text-2xl font-bold">SiAdin</h1>
            <p className="text-sm text-muted-foreground">
              Portal Akademik Mahasiswa
            </p>
          </div>
        </div>

        <Card>
          <CardHeader>
            <CardTitle>Masuk ke akun Anda</CardTitle>
            <CardDescription>
              Masukkan NIM dan password untuk mengakses portal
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
                      className="pointer-events-none absolute inset-y-0 left-3 my-auto"
                    />
                    <Input
                      id="nim"
                      value={nim}
                      onChange={(e) => setNim(e.target.value)}
                      placeholder="Masukkan NIM"
                      autoComplete="username"
                      required
                      className="pl-10"
                    />
                  </div>
                </Field>
                <Field>
                  <FieldLabel htmlFor="pass">Password</FieldLabel>
                  <div className="relative">
                    <LockKeyhole
                      data-icon="inline-start"
                      className="pointer-events-none absolute inset-y-0 left-3 my-auto"
                    />
                    <Input
                      id="pass"
                      type="password"
                      value={pass}
                      onChange={(e) => setPass(e.target.value)}
                      placeholder="Masukkan password"
                      autoComplete="current-password"
                      required
                      className="pl-10"
                    />
                  </div>
                </Field>

                {error && (
                  <p className="rounded-md border border-destructive/50 bg-destructive/5 px-3 py-2 text-sm text-destructive">
                    {error}
                  </p>
                )}

                <Button type="submit" disabled={loading} className="w-full">
                  {loading && <Loader2 data-icon="inline-start" className="animate-spin" />}
                  {loading ? 'Memproses...' : 'Masuk'}
                </Button>
              </FieldGroup>
            </form>
          </CardContent>
        </Card>

        <p className="mt-6 text-center text-xs text-muted-foreground">
          Universitas Dian Nuswantoro
        </p>
      </div>
    </div>
  )
}
