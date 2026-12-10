import { useEffect, useState, type ReactNode } from 'react'
import { Area, AreaChart, CartesianGrid, XAxis, YAxis } from 'recharts'
import { toast } from 'sonner'
import {
  AlertCircleIcon,
  AwardIcon,
  BanknoteIcon,
  BookOpenIcon,
  CalendarCheckIcon,
  CalendarIcon,
  CheckCircleIcon,
  ClockIcon,
  CopyIcon,
  CreditCardIcon,
  DownloadIcon,
  ExternalLinkIcon,
  EyeIcon,
  EyeOffIcon,
  FileTextIcon,
  FolderOpenIcon,
  GraduationCapIcon,
  InboxIcon,
  MailIcon,
  MapPinIcon,
  MegaphoneIcon,
  MessageSquareIcon,
  PencilIcon,
  PhoneIcon,
  SaveIcon,
  SearchIcon,
  TrendingUpIcon,
  UserIcon,
  UsersIcon,
  XCircleIcon,
} from 'lucide-react'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from '@/components/ui/chart'
import { Field as FormField, FieldGroup, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { IpkSimulator } from '@/components/ipk-simulator'
import { RichHtml } from '@/components/rich-html'
import { Separator } from '@/components/ui/separator'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Skeleton } from '@/components/ui/skeleton'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { DataView } from '@/components/DataView'
import { clearApiCache, downloadSiadinPdf, getJson, postJson } from '@/api'
import { label, photoUrl, rupiah, tanggal } from '@/lib/format'
import { exportExamsToIcs, exportKrsToIcs } from '@/lib/ics-export'

type AnyObj = Record<string, unknown>

function unwrap(data: unknown): { body: unknown; code?: number } {
  if (data && typeof data === 'object' && !Array.isArray(data) && 'data' in data) {
    const o = data as AnyObj
    return { body: o.data, code: typeof o.code === 'number' ? o.code : undefined }
  }
  return { body: data }
}

function isObj(v: unknown): v is AnyObj {
  return typeof v === 'object' && v !== null && !Array.isArray(v)
}

function asArray(v: unknown): AnyObj[] {
  return Array.isArray(v) ? v.filter(isObj) : []
}

function str(v: unknown, fallback = '—'): string {
  if (v === null || v === undefined || v === '') return fallback
  return String(v)
}

function formatSchedules(row: AnyObj): string[] {
  const out: string[] = []
  for (const idx of [1, 2, 3]) {
    const hari = row[`hari${idx}`]
    const sesi = row[`sesi${idx}`]
    const ruang = row[`ruang${idx}`]
    if (sesi || (hari && hari !== '-')) {
      const parts = [
        hari && hari !== '-' ? String(hari) : '',
        sesi ? String(sesi) : '',
        ruang ? `(${String(ruang)})` : '',
      ].filter(Boolean)
      if (parts.length > 0) out.push(parts.join(' · '))
    }
  }
  return out
}

export function EmptyState({
  title,
  hint,
  icon: Icon = InboxIcon,
}: {
  title: string
  hint?: string
  icon?: typeof InboxIcon
}) {
  return (
    <Card className="border-dashed">
      <CardContent className="flex flex-col items-center justify-center gap-2 py-12 text-center">
        <div className="rounded-full bg-muted p-3">
          <Icon className="size-6 text-muted-foreground" />
        </div>
        <div className="flex flex-col gap-1">
          <p className="font-medium">{title}</p>
          {hint && <p className="text-sm text-muted-foreground">{hint}</p>}
        </div>
      </CardContent>
    </Card>
  )
}

function StatusBadge({ ok, children }: { ok: boolean | number; children: ReactNode }) {
  const isTrue = Boolean(ok)
  return (
    <Badge
      variant="outline"
      className={
        isTrue
          ? 'border-emerald-500/30 bg-emerald-500/12 text-emerald-700 dark:border-emerald-400/30 dark:bg-emerald-500/15 dark:text-emerald-300'
          : 'border-destructive/30 bg-destructive/10 text-destructive dark:border-red-400/30 dark:bg-red-500/15 dark:text-red-300'
      }
    >
      {isTrue ? <CheckCircleIcon /> : <XCircleIcon />}
      {children}
    </Badge>
  )
}

function Field({ k, v, icon: Icon }: { k: string; v: ReactNode; icon?: typeof UserIcon }) {
  return (
    <div className="flex flex-col gap-1">
      <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">{label(k)}</p>
      <div className="flex items-center gap-2">
        {Icon && <Icon className="size-4 shrink-0 text-muted-foreground" />}
        <p className="text-sm font-medium">{v === null || v === undefined || v === '' ? '—' : v}</p>
      </div>
    </div>
  )
}

function jenisKelamin(v: unknown): string {
  if (v === null || v === undefined) return '—'
  const s = String(v).toUpperCase()
  if (s === 'P' || s === 'F' || s === '2' || s === 'PEREMPUAN' || s === 'WANITA' || s === 'FEMALE') {
    return 'Perempuan'
  }
  if (s === 'L' || s === 'M' || s === '1' || s === 'LAKI-LAKI' || s === 'LAKI LAKI' || s === 'PRIA' || s === 'MALE') {
    return 'Laki-laki'
  }
  return '—'
}

/* ---------- Profil ---------- */
function EditBiodataForm({
  body,
  token,
  onCancel,
  onSaved,
}: {
  body: AnyObj
  token: string
  onCancel: () => void
  onSaved: () => void
}) {
  const [saving, setSaving] = useState(false)
  const [form, setForm] = useState({
    nisn: String(body.nisn ?? ''),
    nik: String(body.nik ?? ''),
    agama: String(body.agama_num ?? ''),
    gol_darah: String(body.gol_darah_num ?? ''),
    wn: String(body.warga_negara ?? ''),
    email_lain: String(body.email_lain ?? ''),
    url_blog: String(body.url_blog ?? ''),
    hp_mhs: String(body.hp_mhs ?? ''),
    alm_asal: String(body.alamat_asal ?? ''),
    kdpos_asal: String(body.kodepos_asal ?? ''),
    kecamatan: String(body.kecamatan ?? ''),
    telp_asal: String(body.telp_asal ?? ''),
    alm_smg: String(body.alamat_smg ?? ''),
    kdpos_smg: String(body.kodepos_smg ?? ''),
    telp_smg: String(body.telp_smg ?? ''),
    nm_ortu: String(body.nm_ayah ?? ''),
    tgllahir_ortu: String(body.tgllahir_ayah ?? ''),
    nm_ibu_kandung: String(body.nm_ibu_kandung ?? ''),
    tgllahir_ibu: String(body.tgllahir_ibu ?? ''),
    nm_wali: String(body.nm_wali ?? ''),
    tgllahir_wali: String(body.tgllahir_wali ?? ''),
    alm_ortu: String(body.alamat_ortu ?? ''),
    telp_ortu: String(body.telp_ortu ?? ''),
  })

  function setField(key: keyof typeof form) {
    return (e: React.ChangeEvent<HTMLInputElement>) => {
      setForm((prev) => ({ ...prev, [key]: e.target.value }))
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setSaving(true)
    try {
      await postJson('/update-profile', form, token)
      clearApiCache(`siadin:${token}:/profile`)
      clearApiCache(`siadin:${token}:/mini-profile`)
      toast.success('Biodata berhasil diperbarui')
      onSaved()
    } catch (err) {
      toast.error((err as Error).message || 'Gagal memperbarui biodata')
    } finally {
      setSaving(false)
    }
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-6">
      <Card>
        <CardHeader>
          <CardTitle>Edit Data Pribadi & Kontak</CardTitle>
          <CardDescription>Perbarui informasi identitas dan kontak mahasiswa</CardDescription>
        </CardHeader>
        <CardContent>
          <FieldGroup className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <FormField>
              <FieldLabel htmlFor="nisn">NISN</FieldLabel>
              <Input id="nisn" value={form.nisn} onChange={setField('nisn')} />
            </FormField>
            <FormField>
              <FieldLabel htmlFor="nik">NIK</FieldLabel>
              <Input id="nik" value={form.nik} onChange={setField('nik')} />
            </FormField>
            <FormField>
              <FieldLabel htmlFor="hp_mhs">No. HP Mahasiswa</FieldLabel>
              <Input id="hp_mhs" value={form.hp_mhs} onChange={setField('hp_mhs')} />
            </FormField>
            <FormField>
              <FieldLabel htmlFor="email_lain">Email Pribadi</FieldLabel>
              <Input id="email_lain" type="email" value={form.email_lain} onChange={setField('email_lain')} />
            </FormField>
            <FormField>
              <FieldLabel htmlFor="url_blog">URL Blog / Website</FieldLabel>
              <Input id="url_blog" value={form.url_blog} onChange={setField('url_blog')} />
            </FormField>
            <FormField>
              <FieldLabel htmlFor="wn">Kewarganegaraan</FieldLabel>
              <Input id="wn" value={form.wn} onChange={setField('wn')} />
            </FormField>
          </FieldGroup>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Edit Alamat</CardTitle>
          <CardDescription>Alamat asal dan alamat tinggal di Semarang</CardDescription>
        </CardHeader>
        <CardContent>
          <FieldGroup className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <FormField>
              <FieldLabel htmlFor="alm_asal">Alamat Asal</FieldLabel>
              <Input id="alm_asal" value={form.alm_asal} onChange={setField('alm_asal')} />
            </FormField>
            <FormField>
              <FieldLabel htmlFor="kdpos_asal">Kode Pos Asal</FieldLabel>
              <Input id="kdpos_asal" value={form.kdpos_asal} onChange={setField('kdpos_asal')} />
            </FormField>
            <FormField>
              <FieldLabel htmlFor="telp_asal">Telepon Asal</FieldLabel>
              <Input id="telp_asal" value={form.telp_asal} onChange={setField('telp_asal')} />
            </FormField>
            <FormField>
              <FieldLabel htmlFor="alm_smg">Alamat Semarang</FieldLabel>
              <Input id="alm_smg" value={form.alm_smg} onChange={setField('alm_smg')} />
            </FormField>
            <FormField>
              <FieldLabel htmlFor="kdpos_smg">Kode Pos Semarang</FieldLabel>
              <Input id="kdpos_smg" value={form.kdpos_smg} onChange={setField('kdpos_smg')} />
            </FormField>
            <FormField>
              <FieldLabel htmlFor="telp_smg">Telepon Semarang</FieldLabel>
              <Input id="telp_smg" value={form.telp_smg} onChange={setField('telp_smg')} />
            </FormField>
          </FieldGroup>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Edit Orang Tua / Wali</CardTitle>
          <CardDescription>Informasi orang tua atau wali mahasiswa</CardDescription>
        </CardHeader>
        <CardContent>
          <FieldGroup className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <FormField>
              <FieldLabel htmlFor="nm_ortu">Nama Ayah</FieldLabel>
              <Input id="nm_ortu" value={form.nm_ortu} onChange={setField('nm_ortu')} />
            </FormField>
            <FormField>
              <FieldLabel htmlFor="tgllahir_ortu">Tanggal Lahir Ayah</FieldLabel>
              <Input id="tgllahir_ortu" type="date" value={form.tgllahir_ortu} onChange={setField('tgllahir_ortu')} />
            </FormField>
            <FormField>
              <FieldLabel htmlFor="nm_ibu_kandung">Nama Ibu Kandung</FieldLabel>
              <Input id="nm_ibu_kandung" value={form.nm_ibu_kandung} onChange={setField('nm_ibu_kandung')} />
            </FormField>
            <FormField>
              <FieldLabel htmlFor="tgllahir_ibu">Tanggal Lahir Ibu</FieldLabel>
              <Input id="tgllahir_ibu" type="date" value={form.tgllahir_ibu} onChange={setField('tgllahir_ibu')} />
            </FormField>
            <FormField>
              <FieldLabel htmlFor="nm_wali">Nama Wali</FieldLabel>
              <Input id="nm_wali" value={form.nm_wali} onChange={setField('nm_wali')} />
            </FormField>
            <FormField>
              <FieldLabel htmlFor="tgllahir_wali">Tanggal Lahir Wali</FieldLabel>
              <Input id="tgllahir_wali" type="date" value={form.tgllahir_wali} onChange={setField('tgllahir_wali')} />
            </FormField>
            <FormField>
              <FieldLabel htmlFor="alm_ortu">Alamat Orang Tua</FieldLabel>
              <Input id="alm_ortu" value={form.alm_ortu} onChange={setField('alm_ortu')} />
            </FormField>
            <FormField>
              <FieldLabel htmlFor="telp_ortu">Telepon Orang Tua</FieldLabel>
              <Input id="telp_ortu" value={form.telp_ortu} onChange={setField('telp_ortu')} />
            </FormField>
          </FieldGroup>
        </CardContent>
      </Card>

      <div className="flex items-center justify-end gap-2">
        <Button type="button" variant="outline" onClick={onCancel} disabled={saving}>
          Batal
        </Button>
        <Button type="submit" disabled={saving}>
          <SaveIcon data-icon="inline-start" />
          {saving ? 'Menyimpan...' : 'Simpan Perubahan'}
        </Button>
      </div>
    </form>
  )
}

export function ProfileView({
  data,
  token,
  onUpdated,
}: {
  data: unknown
  token?: string
  onUpdated?: () => void
}) {
  const [editing, setEditing] = useState(false)
  const { body } = unwrap(data)
  if (!isObj(body)) return <DataView data={data} />
  const nama = str(body.nama, 'Mahasiswa')
  const initials = nama.charAt(0).toUpperCase()

  return (
    <div className="flex flex-col gap-6">
      <Card>
        <CardContent className="flex flex-col gap-4 pt-6 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-4">
            <Avatar className="size-16 rounded-full">
              {body.foto ? (
                <AvatarImage
                  src={photoUrl(String(body.foto))}
                  alt={nama}
                  referrerPolicy="no-referrer"
                  className="object-cover object-top"
                />
              ) : null}
              <AvatarFallback className="text-xl">{initials}</AvatarFallback>
            </Avatar>
            <div className="flex flex-col gap-1">
              <h2 className="text-xl font-bold">{nama}</h2>
              <p className="text-sm text-muted-foreground">NIM {str(body.nim)}</p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="outline">{str(body.akdm_stat, 'Status')}</Badge>
            {body.kelas ? (
              <Badge variant="outline">Kelas {String(body.kelas)}</Badge>
            ) : null}
            {body.status_foto ? (
              <Badge variant="secondary">{String(body.status_foto)}</Badge>
            ) : null}
            <StatusBadge ok={Number(body.is_bayar)}>
              {Number(body.is_bayar) ? 'Pembayaran Lunas' : 'Belum Lunas'}
            </StatusBadge>
            {token && !editing && (
              <Button variant="outline" size="sm" onClick={() => setEditing(true)}>
                <PencilIcon data-icon="inline-start" />
                Edit Biodata
              </Button>
            )}
          </div>
        </CardContent>
      </Card>

      {editing && token ? (
        <EditBiodataForm
          body={body}
          token={token}
          onCancel={() => setEditing(false)}
          onSaved={() => {
            setEditing(false)
            onUpdated?.()
          }}
        />
      ) : (
        <Tabs defaultValue="biodata" className="w-full">
          <TabsList className="w-full sm:w-fit">
            <TabsTrigger value="biodata">Biodata &amp; Alamat</TabsTrigger>
            {Boolean(body.dosen || body.npp_dosen || body.email_dosen || body.wa_dosen || body.hp_dosen) && (
              <TabsTrigger value="wali">Dosen Wali</TabsTrigger>
            )}
            <TabsTrigger value="keluarga">Orang Tua / Wali</TabsTrigger>
            {token && <TabsTrigger value="admin">Administrasi &amp; KTM</TabsTrigger>}
          </TabsList>

          <TabsContent value="biodata" className="mt-4 flex flex-col gap-4">
            <Card>
              <CardHeader>
                <CardTitle>Data Pribadi</CardTitle>
                <CardDescription>Informasi identitas mahasiswa</CardDescription>
              </CardHeader>
              <CardContent className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                <Field k="NIM" v={str(body.nim)} icon={UserIcon} />
                <Field k="Nama Lengkap" v={str(body.nama)} icon={UserIcon} />
                <Field k="Email Kampus" v={str(body.email_mhs)} icon={MailIcon} />
                <Field k="Jenis Kelamin" v={jenisKelamin(body.sex)} icon={UsersIcon} />
                <Field k="Tempat Lahir" v={str(body.tmp_lahir)} icon={MapPinIcon} />
                <Field k="Tanggal Lahir" v={tanggal(String(body.tgl_lahir ?? ''))} icon={CalendarIcon} />
                <Field k="Agama" v={str(body.agama)} icon={UsersIcon} />
                <Field k="Golongan Darah" v={str(body.gol_darah)} icon={AlertCircleIcon} />
                <Field k="Kewarganegaraan" v={str(body.warga_negara)} icon={UsersIcon} />
                <Field k="Status Pernikahan" v={str(body.marital)} icon={UsersIcon} />
                <Field k="Status Akademik" v={str(body.akdm_stat)} icon={FileTextIcon} />
                {body.nisn ? <Field k="NISN" v={String(body.nisn)} icon={FileTextIcon} /> : null}
                {body.nik ? <Field k="NIK" v={String(body.nik)} icon={FileTextIcon} /> : null}
                {body.email_lain_1 ? (
                  <Field k="Email Alternatif" v={String(body.email_lain_1)} icon={MailIcon} />
                ) : null}
                {body.url_blog ? (
                  <Field k="Blog / Website" v={String(body.url_blog)} icon={ExternalLinkIcon} />
                ) : null}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Alamat</CardTitle>
                <CardDescription>Informasi alamat asal dan domisili Semarang</CardDescription>
              </CardHeader>
              <CardContent className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <Field k="Alamat Asal" v={str(body.alamat_asal)} icon={MapPinIcon} />
                <Field k="Kecamatan Asal" v={str(body.nm_kecamatan ?? body.kecamatan)} icon={MapPinIcon} />
                <Field k="Kode Pos Asal" v={str(body.kodepos_asal)} icon={MapPinIcon} />
                <Field k="Telepon Asal" v={str(body.telp_asal)} icon={PhoneIcon} />
                <Field k="Alamat Semarang" v={str(body.alamat_smg)} icon={MapPinIcon} />
                <Field k="Kode Pos Semarang" v={str(body.kodepos_smg)} icon={MapPinIcon} />
                <Field k="Telepon Semarang" v={str(body.telp_smg)} icon={PhoneIcon} />
                <Field k="Nomor HP Mahasiswa" v={str(body.hp_mhs)} icon={PhoneIcon} />
              </CardContent>
            </Card>
          </TabsContent>

          {Boolean(body.dosen || body.npp_dosen || body.email_dosen || body.wa_dosen || body.hp_dosen) && (
            <TabsContent value="wali" className="mt-4">
              <DosenWaliCard body={body} />
            </TabsContent>
          )}

          <TabsContent value="keluarga" className="mt-4">
            <Card>
              <CardHeader>
                <CardTitle>Orang Tua / Wali</CardTitle>
                <CardDescription>Data orang tua atau wali mahasiswa</CardDescription>
              </CardHeader>
              <CardContent className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <Field k="Nama Ayah" v={str(body.nm_ayah)} icon={UsersIcon} />
                <Field k="Tanggal Lahir Ayah" v={tanggal(String(body.tgllahir_ayah ?? ''))} icon={CalendarIcon} />
                <Field k="Nama Ibu Kandung" v={str(body.nm_ibu_kandung)} icon={UsersIcon} />
                <Field k="Tanggal Lahir Ibu" v={tanggal(String(body.tgllahir_ibu ?? ''))} icon={CalendarIcon} />
                <Field k="Nama Wali" v={str(body.nm_wali)} icon={UsersIcon} />
                <Field k="Alamat Orang Tua" v={str(body.alamat_ortu)} icon={MapPinIcon} />
                <Field k="Telepon Orang Tua" v={str(body.telp_ortu)} icon={PhoneIcon} />
              </CardContent>
            </Card>
          </TabsContent>

          {token && (
            <TabsContent value="admin" className="mt-4">
              <ProfileAdminCard token={token} />
            </TabsContent>
          )}
        </Tabs>
      )}
    </div>
  )
}

function normalizeWaDigits(raw: unknown): string {
  const digits = String(raw ?? '').replace(/\D/g, '')
  if (!digits) return ''
  return digits.startsWith('0') ? `62${digits.slice(1)}` : digits
}

function DosenWaliCard({ body }: { body: AnyObj }) {
  const waDigits = normalizeWaDigits(body.wa_dosen || body.hp_dosen)
  const email = typeof body.email_dosen === 'string' ? body.email_dosen.trim() : ''

  return (
    <Card>
      <CardHeader className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <CardTitle>Dosen Wali</CardTitle>
          <CardDescription>Informasi &amp; kontak dosen pembimbing akademik</CardDescription>
        </div>
        <div className="flex flex-wrap gap-2">
          {email && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                navigator.clipboard.writeText(email).then(
                  () => toast.success('Email dosen wali disalin'),
                  () => toast.error('Gagal menyalin email')
                )
              }}
            >
              <CopyIcon data-icon="inline-start" />
              Salin Email
            </Button>
          )}
          {waDigits && (
            <Button size="sm" asChild>
              <a href={`https://wa.me/${waDigits}`} target="_blank" rel="noreferrer">
                <MessageSquareIcon data-icon="inline-start" />
                Chat WhatsApp
              </a>
            </Button>
          )}
        </div>
      </CardHeader>
      <CardContent className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <Field k="Nama Dosen" v={str(body.dosen)} icon={UserIcon} />
        <Field k="NPP" v={str(body.npp_dosen)} icon={FileTextIcon} />
        <Field k="Email Dosen" v={str(body.email_dosen)} icon={MailIcon} />
        <Field k="No. HP / WA" v={str(body.wa_dosen ?? body.hp_dosen)} icon={PhoneIcon} />
        {body.telp_dosen ? (
          <Field k="Telepon" v={String(body.telp_dosen)} icon={PhoneIcon} />
        ) : null}
      </CardContent>
    </Card>
  )
}

function ProfileAdminCard({ token }: { token: string }) {
  const [ktm, setKtm] = useState<AnyObj | null>(null)
  const [eticket, setEticket] = useState<AnyObj | null>(null)
  const [hereg, setHereg] = useState<AnyObj | null>(null)

  useEffect(() => {
    let alive = true
    Promise.allSettled([
      getJson<{ data?: AnyObj }>('/no-ktm', token),
      getJson<{ data?: AnyObj }>('/status-eticket', token),
      getJson<{ data?: AnyObj }>('/heregistrasi', token),
    ]).then(([a, b, c]) => {
      if (!alive) return
      if (a.status === 'fulfilled') setKtm(a.value?.data ?? null)
      if (b.status === 'fulfilled') setEticket(b.value?.data ?? null)
      if (c.status === 'fulfilled') setHereg(c.value?.data ?? null)
    })
    return () => {
      alive = false
    }
  }, [token])

  if (!ktm && !eticket && !hereg) return null

  return (
    <Card>
      <CardHeader>
        <CardTitle>Status Administrasi & Dokumen</CardTitle>
        <CardDescription>KTM, kelengkapan berkas e-ticket, dan heregistrasi</CardDescription>
      </CardHeader>
      <CardContent className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        {ktm && (
          <Field
            k="Nomor KTM"
            v={str(ktm.no_ktm, ktm.is_submitted ? 'Menunggu penerbitan' : 'Belum tersedia')}
            icon={CreditCardIcon}
          />
        )}
        {hereg && (
          <Field
            k="Heregistrasi"
            v={hereg.is_show ? 'Aktif / Perlu Heregistrasi' : 'Tidak ada tagihan heregistrasi'}
            icon={CheckCircleIcon}
          />
        )}
        {eticket && (
          <div className="sm:col-span-2 flex flex-wrap gap-2 pt-1">
            <StatusBadge ok={Boolean(eticket.is_ktp_exist)}>KTP</StatusBadge>
            <StatusBadge ok={Boolean(eticket.kk_exist)}>Kartu Keluarga</StatusBadge>
            <StatusBadge ok={Boolean(eticket.is_ijazah_depan_exist)}>Ijazah Depan</StatusBadge>
            <StatusBadge ok={Boolean(eticket.is_ijazah_belakang_exist)}>Ijazah Belakang</StatusBadge>
          </div>
        )}
      </CardContent>
    </Card>
  )
}

/* ---------- Sisa masa studi ---------- */
export function SisaMasaStudiView({ data }: { data: unknown }) {
  const { body } = unwrap(data)
  if (!isObj(body)) return <DataView data={data} />
  const parts = [
    { n: Number(body.tahun ?? 0), l: 'Tahun' },
    { n: Number(body.bulan ?? 0), l: 'Bulan' },
    { n: Number(body.hari ?? 0), l: 'Hari' },
  ]
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-lg font-semibold">Sisa Masa Studi</h3>
          <p className="text-sm text-muted-foreground">Waktu tersisa untuk menyelesaikan studi</p>
        </div>
        <Badge variant="secondary">{str(body.ket, 'Masa Studi')}</Badge>
      </div>
      <div className="grid gap-4 sm:grid-cols-3">
        {parts.map((p) => (
          <Card key={p.l}>
            <CardContent className="flex flex-col items-center justify-center py-6 text-center">
              <p className="text-4xl font-bold tabular-nums">{p.n}</p>
              <p className="text-sm font-medium text-muted-foreground">{p.l}</p>
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  )
}

/* ---------- Presensi / Kehadiran ---------- */
export function PresensiView({ data }: { data: unknown }) {
  const { body } = unwrap(data)
  const rows = asArray(body)
  if (rows.length === 0) {
    return (
      <EmptyState
        title="Data presensi belum tersedia"
        hint="Rekap kehadiran perkuliahan akan tampil di sini."
        icon={CalendarCheckIcon}
      />
    )
  }

  const withStats = rows.filter((r) => r.prsn_hadir !== null && r.prsn_hadir !== undefined)
  const avgHadir =
    withStats.length > 0
      ? withStats.reduce((acc, r) => acc + Number(r.prsn_hadir ?? 0), 0) / withStats.length
      : 0
  const totalHadir = rows.reduce((acc, r) => acc + Number(r.jml_hadir ?? 0), 0)
  const totalBolos = rows.reduce((acc, r) => acc + Number(r.jml_bolos ?? 0), 0)

  return (
    <div className="flex flex-col gap-6">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Total Mata Kuliah</CardDescription>
            <CardTitle className="text-2xl tabular-nums">{rows.length}</CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Rata-rata Kehadiran</CardDescription>
            <CardTitle className="text-2xl tabular-nums">
              {withStats.length > 0 ? `${avgHadir.toFixed(1)}%` : '—'}
            </CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Total Hadir</CardDescription>
            <CardTitle className="text-2xl tabular-nums">{totalHadir} pertemuan</CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Total Tidak Hadir</CardDescription>
            <CardTitle className="text-2xl tabular-nums">{totalBolos} pertemuan</CardTitle>
          </CardHeader>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Rekap Presensi per Mata Kuliah</CardTitle>
          <CardDescription>
            Minimal kehadiran ujian umumnya 75% (zona kuning: 75%–84%)
          </CardDescription>
        </CardHeader>
        <CardContent>
          {/* Mobile stacked cards */}
          <div className="flex flex-col gap-3 md:hidden">
            {rows.map((r, i) => {
              const pct =
                r.prsn_hadir !== null && r.prsn_hadir !== undefined ? Number(r.prsn_hadir) : null
              const jadwals = [r.jadwal1, r.jadwal2, r.jadwal3].filter(
                (j): j is string => typeof j === 'string' && j.trim() !== ''
              )
              const tier =
                pct === null ? null : pct >= 85 ? 'safe' : pct >= 75 ? 'warn' : 'danger'
              return (
                <div key={i} className="flex flex-col gap-2.5 rounded-lg border p-3.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <p className="font-medium leading-snug">{str(r.nama_matkul ?? r.nmmk)}</p>
                      <p className="text-xs text-muted-foreground">{str(r.kdmk)}</p>
                    </div>
                    {pct === null ? (
                      <Badge variant="outline">Belum ada data</Badge>
                    ) : tier === 'safe' ? (
                      <Badge variant="secondary" className="tabular-nums">
                        {pct.toFixed(1)}%
                      </Badge>
                    ) : tier === 'warn' ? (
                      <Badge
                        variant="outline"
                        className="border-amber-500/40 bg-amber-500/10 text-amber-700 tabular-nums dark:text-amber-300"
                      >
                        {pct.toFixed(1)}%
                      </Badge>
                    ) : (
                      <Badge variant="destructive" className="tabular-nums">
                        {pct.toFixed(1)}%
                      </Badge>
                    )}
                  </div>
                  {jadwals.length > 0 && (
                    <p className="text-xs text-muted-foreground">{jadwals.join(' · ')}</p>
                  )}
                  <div className="flex items-center justify-between text-xs text-muted-foreground">
                    <span>
                      Hadir:{' '}
                      <strong className="text-foreground">
                        {r.jml_hadir !== null && r.jml_hadir !== undefined ? String(r.jml_hadir) : '—'}
                      </strong>{' '}
                      · Bolos:{' '}
                      <strong className="text-foreground">
                        {r.jml_bolos !== null && r.jml_bolos !== undefined ? String(r.jml_bolos) : '—'}
                      </strong>
                    </span>
                    {tier === 'warn' && (
                      <span className="text-amber-600 dark:text-amber-400">Mendekati batas 75%</span>
                    )}
                    {tier === 'danger' && (
                      <span className="text-destructive">Di bawah syarat 75%</span>
                    )}
                  </div>
                  {pct !== null && (
                    <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
                      <div
                        className={`h-full rounded-full ${
                          tier === 'safe'
                            ? 'bg-primary'
                            : tier === 'warn'
                              ? 'bg-amber-500'
                              : 'bg-destructive'
                        }`}
                        style={{ width: `${Math.min(100, Math.max(0, pct))}%` }}
                      />
                    </div>
                  )}
                </div>
              )
            })}
          </div>

          {/* Desktop table */}
          <div className="hidden md:block">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Mata Kuliah</TableHead>
                  <TableHead>Jadwal</TableHead>
                  <TableHead className="text-center">Hadir</TableHead>
                  <TableHead className="text-center">Bolos</TableHead>
                  <TableHead className="w-[210px]">Persentase</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((r, i) => {
                  const pct =
                    r.prsn_hadir !== null && r.prsn_hadir !== undefined ? Number(r.prsn_hadir) : null
                  const tier =
                    pct === null ? null : pct >= 85 ? 'safe' : pct >= 75 ? 'warn' : 'danger'
                  const jadwals = [r.jadwal1, r.jadwal2, r.jadwal3].filter(
                    (j): j is string => typeof j === 'string' && j.trim() !== ''
                  )
                  return (
                    <TableRow key={i}>
                      <TableCell>
                        <div className="flex flex-col gap-0.5">
                          <span className="font-medium">{str(r.nama_matkul ?? r.nmmk)}</span>
                          <span className="text-xs text-muted-foreground">{str(r.kdmk)}</span>
                        </div>
                      </TableCell>
                      <TableCell>
                        <div className="flex flex-col gap-0.5 text-xs text-muted-foreground">
                          {jadwals.length > 0 ? (
                            jadwals.map((j, idx) => <span key={idx}>{j}</span>)
                          ) : (
                            <span>—</span>
                          )}
                        </div>
                      </TableCell>
                      <TableCell className="text-center tabular-nums">
                        {r.jml_hadir !== null && r.jml_hadir !== undefined ? String(r.jml_hadir) : '—'}
                      </TableCell>
                      <TableCell className="text-center tabular-nums">
                        {r.jml_bolos !== null && r.jml_bolos !== undefined ? String(r.jml_bolos) : '—'}
                      </TableCell>
                      <TableCell>
                        {pct === null ? (
                          <Badge variant="outline">Belum ada data</Badge>
                        ) : (
                          <div className="flex flex-col gap-1">
                            <div className="flex items-center gap-2">
                              <div className="h-2 flex-1 overflow-hidden rounded-full bg-muted">
                                <div
                                  className={`h-full rounded-full ${
                                    tier === 'safe'
                                      ? 'bg-primary'
                                      : tier === 'warn'
                                        ? 'bg-amber-500'
                                        : 'bg-destructive'
                                  }`}
                                  style={{ width: `${Math.min(100, Math.max(0, pct))}%` }}
                                />
                              </div>
                              {tier === 'safe' ? (
                                <Badge variant="secondary" className="tabular-nums">
                                  {pct.toFixed(1)}%
                                </Badge>
                              ) : tier === 'warn' ? (
                                <Badge
                                  variant="outline"
                                  className="border-amber-500/40 bg-amber-500/10 text-amber-700 tabular-nums dark:text-amber-300"
                                >
                                  {pct.toFixed(1)}%
                                </Badge>
                              ) : (
                                <Badge variant="destructive" className="tabular-nums">
                                  {pct.toFixed(1)}%
                                </Badge>
                              )}
                            </div>
                            {tier === 'warn' && (
                              <span className="text-[11px] text-amber-600 dark:text-amber-400">
                                Mendekati batas minimal 75%
                              </span>
                            )}
                            {tier === 'danger' && (
                              <span className="text-[11px] text-destructive">
                                Di bawah syarat minimal 75%
                              </span>
                            )}
                          </div>
                        )}
                      </TableCell>
                    </TableRow>
                  )
                })}
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>
    </div>
  )
}

/* ---------- Jadwal Hari Ini ---------- */
export function JadwalHariIniView({ data }: { data: unknown }) {
  const { body } = unwrap(data)
  const rows = asArray(body)
  if (rows.length === 0) {
    return (
      <EmptyState
        title="Tidak ada jadwal kuliah hari ini"
        hint="Nikmati waktu belajarmu atau cek jadwal UTS/UAS."
        icon={ClockIcon}
      />
    )
  }

  return (
    <div className="flex flex-col gap-4">
      <div>
        <h3 className="text-lg font-semibold">Jadwal Kuliah Hari Ini</h3>
        <p className="text-sm text-muted-foreground">{rows.length} mata kuliah terjadwal</p>
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        {rows.map((r, i) => {
          const schedules = formatSchedules(r)
          const pct =
            r.prsn_hadir !== null && r.prsn_hadir !== undefined ? Number(r.prsn_hadir) : null
          return (
            <Card key={i}>
              <CardHeader>
                <div className="flex items-start justify-between gap-2">
                  <div className="flex flex-col gap-1">
                    <CardTitle className="text-base">{str(r.nmmk)}</CardTitle>
                    <CardDescription>
                      {str(r.kdmk)} · Kelas {str(r.klpk)} · {str(r.sks)} SKS
                    </CardDescription>
                  </div>
                  <Badge variant="outline">{str(r.tp, 'Kuliah')}</Badge>
                </div>
              </CardHeader>
              <CardContent className="flex flex-col gap-2">
                <div className="flex flex-col gap-1 text-sm">
                  {schedules.length > 0 ? (
                    schedules.map((s, idx) => (
                      <div key={idx} className="flex items-center gap-2 text-muted-foreground">
                        <ClockIcon className="size-4 shrink-0" />
                        <span>{s}</span>
                      </div>
                    ))
                  ) : (
                    <span className="text-muted-foreground">Jadwal belum ditentukan</span>
                  )}
                </div>
                {pct !== null && (
                  <div className="flex items-center justify-between pt-2 text-xs">
                    <span className="text-muted-foreground">Kehadiran</span>
                    <Badge variant={pct >= 75 ? 'secondary' : 'destructive'}>
                      {pct.toFixed(1)}%
                    </Badge>
                  </div>
                )}
              </CardContent>
            </Card>
          )
        })}
      </div>
    </div>
  )
}

/* ---------- Presensi Kuliah Online (SIADIN) ---------- */
type JenisPresensi = 'online' | 'matr' | 'sa'

type PresensiOnlineItem = {
  prsn_hadir?: number | null
  nmmk?: string
  klpk?: string
  kdmk?: string
  kdds?: number | string
  id_jadwal?: number | string
  jam_mulai?: string | null
  jam_selesai?: string | null
  tgl_kuliah?: string
  id_master?: number | string
  rencana_rps?: string | null
  realisasi_rps?: string | null
  flag_konfirmasi?: number | null
  jam_kul?: number | null
  is_attend?: number | null
  flag_kesesuaian_rps?: number | null
}

type PresensiOnlineGroup = {
  jenis: JenisPresensi
  title: string
  items: PresensiOnlineItem[]
}

const PRESENSI_ONLINE_SOURCES: { jenis: JenisPresensi; title: string }[] = [
  { jenis: 'online', title: 'Presensi Kuliah Online' },
  { jenis: 'matr', title: 'Presensi Matrikulasi' },
  { jenis: 'sa', title: 'Presensi Semester Antara' },
]

function RpsTextBlock({ label: heading, text }: { label: string; text?: string | null }) {
  const lines = (text ?? '')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
  return (
    <div className="rounded-lg border bg-muted/40 p-3">
      <p className="mb-1.5 text-xs font-semibold text-foreground">{heading}</p>
      {lines.length > 0 ? (
        <ul className="space-y-1 text-sm text-muted-foreground">
          {lines.map((line, idx) => (
            <li key={idx} className="flex items-start gap-2">
              <span className="mt-0.5 text-primary">•</span>
              <span>{line.startsWith('-') ? line.slice(1).trim() : line}</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted-foreground">Belum ada catatan.</p>
      )}
    </div>
  )
}

export function PresensiOnlineSection({
  token,
  refreshKey,
  onSubmitted,
}: {
  token: string
  refreshKey: number
  onSubmitted: () => void
}) {
  const [groups, setGroups] = useState<PresensiOnlineGroup[]>([])
  const [loading, setLoading] = useState(true)
  const [localRefresh, setLocalRefresh] = useState(0)

  const [attendTarget, setAttendTarget] = useState<{
    jenis: JenisPresensi
    item: PresensiOnlineItem
  } | null>(null)
  const [attendComment, setAttendComment] = useState('')
  const [submittingAttend, setSubmittingAttend] = useState(false)

  const [rpsTarget, setRpsTarget] = useState<{
    jenis: JenisPresensi
    item: PresensiOnlineItem
  } | null>(null)
  const [rpsSesuai, setRpsSesuai] = useState<boolean | null>(null)
  const [rpsComment, setRpsComment] = useState('')
  const [submittingRps, setSubmittingRps] = useState(false)

  useEffect(() => {
    let alive = true
    setLoading(true)
    Promise.allSettled(
      PRESENSI_ONLINE_SOURCES.map(async (src) => {
        const res = await getJson<{
          data?: { is_show?: number; jadwal?: PresensiOnlineItem[] }
        }>(`/krs-online?jenis=${src.jenis}`, token)
        return { src, data: res?.data }
      })
    )
      .then((results) => {
        if (!alive) return
        const next: PresensiOnlineGroup[] = []
        for (const r of results) {
          if (r.status !== 'fulfilled') continue
          const { src, data } = r.value
          const jadwal = Array.isArray(data?.jadwal) ? data.jadwal : []
          if (data?.is_show !== 0 && jadwal.length > 0) {
            next.push({ jenis: src.jenis, title: src.title, items: jadwal })
          }
        }
        setGroups(next)
      })
      .finally(() => alive && setLoading(false))
    return () => {
      alive = false
    }
  }, [token, refreshKey, localRefresh])

  const reloadAll = () => {
    clearApiCache(`siadin:${token}:/krs-online`)
    clearApiCache(`siadin:${token}:/presensi`)
    clearApiCache(`siadin:${token}:/jadwal-hari-ini`)
    setLocalRefresh((n) => n + 1)
    onSubmitted()
  }

  const handleConfirmAttend = async () => {
    if (!attendTarget) return
    setSubmittingAttend(true)
    try {
      await postJson(
        '/absensi-online',
        {
          jenis: attendTarget.jenis,
          comment: attendComment,
          id_master: attendTarget.item.id_master,
          kdds: attendTarget.item.kdds,
        },
        token
      )
      toast.success(`Presensi ${str(attendTarget.item.nmmk)} berhasil dicatat`)
      setAttendTarget(null)
      setAttendComment('')
      reloadAll()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Gagal mengirim presensi')
    } finally {
      setSubmittingAttend(false)
    }
  }

  const handleConfirmRps = async () => {
    if (!rpsTarget || rpsSesuai === null) return
    if (!rpsSesuai && !rpsComment.trim()) {
      toast.error('Harap isi alasan ketidaksesuaian RPS')
      return
    }
    setSubmittingRps(true)
    try {
      await postJson(
        '/konfirmasi-rps',
        {
          jenis: rpsTarget.jenis,
          id_master: rpsTarget.item.id_master,
          kesesuaian: rpsSesuai ? 1 : 0,
          comment: rpsComment,
        },
        token
      )
      toast.success('Konfirmasi realisasi RPS berhasil dikirim')
      setRpsTarget(null)
      setRpsSesuai(null)
      setRpsComment('')
      reloadAll()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Gagal mengirim konfirmasi RPS')
    } finally {
      setSubmittingRps(false)
    }
  }

  if (loading) {
    return (
      <div className="grid gap-4 md:grid-cols-2">
        {[1, 2].map((i) => (
          <Card key={i}>
            <CardHeader className="pb-3">
              <div className="flex items-start justify-between gap-2">
                <div className="flex flex-col gap-1.5">
                  <Skeleton className="h-5 w-44" />
                  <Skeleton className="h-3.5 w-32" />
                </div>
                <Skeleton className="h-5 w-14 rounded-full" />
              </div>
            </CardHeader>
            <CardContent className="flex items-center justify-between border-t pt-3">
              <Skeleton className="h-4 w-28" />
              <Skeleton className="h-8 w-28 rounded-md" />
            </CardContent>
          </Card>
        ))}
      </div>
    )
  }

  if (groups.length === 0) {
    return (
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">Presensi Kuliah Online</CardTitle>
          <CardDescription>
            Belum ada sesi presensi online yang aktif hari ini.
          </CardDescription>
        </CardHeader>
      </Card>
    )
  }

  return (
    <div className="flex flex-col gap-6">
      {groups.map((group) => (
        <div key={group.jenis} className="flex flex-col gap-3">
          <div>
            <h3 className="text-lg font-semibold">{group.title}</h3>
            <p className="text-sm text-muted-foreground">
              {group.items.length} mata kuliah terjadwal
            </p>
          </div>
          <div className="grid gap-4 md:grid-cols-2">
            {group.items.map((item, idx) => {
              const pct =
                item.prsn_hadir !== null && item.prsn_hadir !== undefined
                  ? Number(item.prsn_hadir)
                  : null
              const isOpen = Number(item.jam_kul ?? 0) !== 0
              const isAttend = Number(item.is_attend ?? 0) !== 0
              const kesesuaian = item.flag_kesesuaian_rps
              const canConfirmRps =
                Number(item.flag_konfirmasi ?? 0) === 1 &&
                (kesesuaian === null || kesesuaian === undefined)

              return (
                <Card key={`${group.jenis}-${String(item.id_master ?? idx)}`}>
                  <CardHeader className="pb-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex flex-col gap-1">
                        <CardTitle className="text-base">{str(item.nmmk)}</CardTitle>
                        <CardDescription>
                          {str(item.kdmk)} · Kelas {str(item.klpk)}
                        </CardDescription>
                      </div>
                      {pct !== null && (
                        <Badge variant={pct >= 75 ? 'secondary' : 'destructive'}>
                          {pct.toFixed(1)}%
                        </Badge>
                      )}
                    </div>
                  </CardHeader>
                  <CardContent className="flex flex-col gap-3">
                    <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
                      <span className="flex items-center gap-1.5">
                        <CalendarIcon className="size-3.5" />
                        {str(item.tgl_kuliah)}
                      </span>
                      {item.jam_mulai && item.jam_selesai && (
                        <span className="flex items-center gap-1.5">
                          <ClockIcon className="size-3.5" />
                          {item.jam_mulai} - {item.jam_selesai}
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-3">
                      <div className="flex items-center gap-2 text-xs">
                        <span className="text-muted-foreground">Realisasi RPS:</span>
                        {kesesuaian === 1 ? (
                          <Badge variant="secondary">Sesuai</Badge>
                        ) : kesesuaian === 0 ? (
                          <Badge variant="destructive">Tidak Sesuai</Badge>
                        ) : (
                          <Badge variant="outline">Belum Dikonfirmasi</Badge>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        {canConfirmRps && (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => {
                              setRpsTarget({ jenis: group.jenis, item })
                              setRpsSesuai(null)
                              setRpsComment('')
                            }}
                          >
                            Konfirmasi RPS
                          </Button>
                        )}

                        {!isOpen ? (
                          <Button size="sm" variant="secondary" disabled>
                            Belum Jadwalnya
                          </Button>
                        ) : isAttend ? (
                          <Button size="sm" variant="secondary" disabled>
                            <CheckCircleIcon className="mr-1.5 size-4" />
                            Berhasil Presensi
                          </Button>
                        ) : (
                          <Button
                            size="sm"
                            onClick={() => {
                              setAttendTarget({ jenis: group.jenis, item })
                              setAttendComment('')
                            }}
                          >
                            Presensi Sekarang
                          </Button>
                        )}
                      </div>
                    </div>
                  </CardContent>
                </Card>
              )
            })}
          </div>
        </div>
      ))}

      <Dialog
        open={Boolean(attendTarget)}
        onOpenChange={(open) => !open && !submittingAttend && setAttendTarget(null)}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Konfirmasi Presensi</DialogTitle>
            <DialogDescription>
              Pastikan jadwal kuliah sesuai sebelum mencatat kehadiran.
            </DialogDescription>
          </DialogHeader>

          <div className="flex flex-col gap-4">
            {attendTarget && (
              <div className="flex flex-col gap-1.5 rounded-lg border bg-muted/40 p-3.5">
                <p className="text-sm font-semibold text-foreground">
                  {str(attendTarget.item.nmmk)}
                </p>
                <p className="text-xs text-muted-foreground">
                  {str(attendTarget.item.kdmk)} · Kelas {str(attendTarget.item.klpk)}
                </p>
                <div className="mt-1 flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
                  <span className="flex items-center gap-1.5">
                    <CalendarIcon className="size-3.5" />
                    {str(attendTarget.item.tgl_kuliah)}
                  </span>
                  {attendTarget.item.jam_mulai && attendTarget.item.jam_selesai && (
                    <span className="flex items-center gap-1.5">
                      <ClockIcon className="size-3.5" />
                      {attendTarget.item.jam_mulai} - {attendTarget.item.jam_selesai}
                    </span>
                  )}
                </div>
              </div>
            )}

            <FormField>
              <FieldLabel htmlFor="attend-comment">Catatan (Opsional)</FieldLabel>
              <Input
                id="attend-comment"
                placeholder="Tambahkan catatan jika diperlukan"
                value={attendComment}
                onChange={(e) => setAttendComment(e.target.value)}
              />
            </FormField>
          </div>

          <DialogFooter>
            <Button
              variant="outline"
              disabled={submittingAttend}
              onClick={() => setAttendTarget(null)}
            >
              Batal
            </Button>
            <Button disabled={submittingAttend} onClick={handleConfirmAttend}>
              {!submittingAttend && <CheckCircleIcon className="mr-1.5 size-4" />}
              {submittingAttend ? 'Memproses...' : 'Ya, Presensi'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={Boolean(rpsTarget)}
        onOpenChange={(open) => !open && !submittingRps && setRpsTarget(null)}
      >
        <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Konfirmasi Realisasi RPS</DialogTitle>
            <DialogDescription>
              Apakah Rencana RPS mata kuliah{' '}
              <span className="font-semibold text-foreground">
                {str(rpsTarget?.item.nmmk)}
              </span>{' '}
              ({str(rpsTarget?.item.kdmk)} · Kelas {str(rpsTarget?.item.klpk)}) hari ini sesuai
              dengan pembelajaran?
            </DialogDescription>
          </DialogHeader>

          <div className="flex flex-col gap-4">
            <RpsTextBlock label="Rencana RPS" text={rpsTarget?.item.rencana_rps} />
            <RpsTextBlock label="Realisasi RPS" text={rpsTarget?.item.realisasi_rps} />

            <div className="grid grid-cols-2 gap-2">
              <Button
                type="button"
                variant={rpsSesuai === true ? 'default' : 'outline'}
                onClick={() => setRpsSesuai(true)}
              >
                Sesuai
              </Button>
              <Button
                type="button"
                variant={rpsSesuai === false ? 'destructive' : 'outline'}
                onClick={() => setRpsSesuai(false)}
              >
                Tidak Sesuai
              </Button>
            </div>

            {rpsSesuai === false && (
              <FormField>
                <FieldLabel htmlFor="rps-comment">Alasan Ketidaksesuaian</FieldLabel>
                <Input
                  id="rps-comment"
                  placeholder="Jelaskan alasan ketidaksesuaian"
                  value={rpsComment}
                  onChange={(e) => setRpsComment(e.target.value)}
                />
              </FormField>
            )}
          </div>

          <DialogFooter>
            <Button
              variant="outline"
              disabled={submittingRps}
              onClick={() => setRpsTarget(null)}
            >
              Batal
            </Button>
            <Button
              disabled={
                submittingRps ||
                rpsSesuai === null ||
                (rpsSesuai === false && !rpsComment.trim())
              }
              onClick={handleConfirmRps}
            >
              {submittingRps ? 'Mengirim...' : 'Kirim Konfirmasi'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}

/* ---------- Gabungan Jadwal Hari Ini & Presensi ---------- */
export function JadwalPresensiView({
  presensiData,
  token,
  refreshKey,
}: {
  presensiData: unknown
  token: string
  refreshKey: number
}) {
  const [jadwalData, setJadwalData] = useState<unknown>(null)
  const [loadingJadwal, setLoadingJadwal] = useState(true)
  const [localTick, setLocalTick] = useState(0)

  useEffect(() => {
    let alive = true
    setLoadingJadwal(true)
    getJson<unknown>('/jadwal-hari-ini', token)
      .then((d) => alive && setJadwalData(d))
      .catch(() => alive && setJadwalData([]))
      .finally(() => alive && setLoadingJadwal(false))
    return () => {
      alive = false
    }
  }, [token, refreshKey, localTick])

  return (
    <div className="flex flex-col gap-6">
      <PresensiOnlineSection
        token={token}
        refreshKey={refreshKey}
        onSubmitted={() => setLocalTick((n) => n + 1)}
      />
      <Separator />
      {loadingJadwal ? (
        <div className="grid gap-4 md:grid-cols-2">
          {[1, 2].map((i) => (
            <Card key={i}>
              <CardHeader className="gap-2">
                <Skeleton className="h-5 w-48" />
                <Skeleton className="h-3.5 w-36" />
              </CardHeader>
              <CardContent className="flex flex-col gap-2">
                <Skeleton className="h-4 w-44" />
                <Skeleton className="h-4 w-24" />
              </CardContent>
            </Card>
          ))}
        </div>
      ) : (
        <JadwalHariIniView data={jadwalData} />
      )}
      <Separator />
      <PresensiView data={presensiData} />
    </div>
  )
}

function PdfDownloadButton({
  path,
  filename,
  label: text,
  token,
  variant = 'outline',
  size = 'sm',
}: {
  path: string
  filename: string
  label: string
  token: string
  variant?: 'default' | 'outline' | 'secondary'
  size?: 'sm' | 'default'
}) {
  const [downloading, setDownloading] = useState(false)
  const handleDownload = async () => {
    setDownloading(true)
    try {
      await downloadSiadinPdf(path, filename, token)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Gagal mengunduh PDF')
    } finally {
      setDownloading(false)
    }
  }
  return (
    <Button size={size} variant={variant} disabled={downloading} onClick={handleDownload}>
      <DownloadIcon className="mr-1.5 size-4" />
      {downloading ? 'Mengunduh...' : text}
    </Button>
  )
}

/* ---------- Pengumuman ---------- */
function detectLinkLabel(rawUrl: string): string {
  const u = rawUrl.toLowerCase()
  if (u.includes('chat.whatsapp.com') || u.includes('wa.me') || u.includes('whatsapp.com')) {
    return 'Grup WhatsApp'
  }
  if (u.includes('meet.google.com')) return 'Google Meet'
  if (u.includes('zoom.us')) return 'Zoom Meeting'
  if (u.includes('drive.google.com') || u.includes('docs.google.com')) return 'Google Drive'
  if (u.includes('classroom.google.com')) return 'Google Classroom'
  if (u.includes('kulino.dinus.ac.id')) return 'Kulino'
  if (u.includes('t.me')) return 'Telegram'
  return 'Buka Tautan'
}

export function PengumumanView({
  data,
  token,
}: {
  data: unknown
  token: string
}) {
  const { body: dosenBody } = unwrap(data)
  const dosenRows = asArray(dosenBody)
  const [akdmkRows, setAkdmkRows] = useState<AnyObj[]>([])
  const [infoRows, setInfoRows] = useState<AnyObj[]>([])
  const [loadingExtra, setLoadingExtra] = useState(true)
  const [query, setQuery] = useState('')
  const [activeTab, setActiveTab] = useState('semua')

  useEffect(() => {
    let alive = true
    setLoadingExtra(true)
    Promise.allSettled([
      getJson<{ data?: AnyObj[] }>('/pengumuman-akademik', token),
      getJson<{ data?: AnyObj[] }>('/info-akademik', token),
    ])
      .then(([a, b]) => {
        if (!alive) return
        if (a.status === 'fulfilled') setAkdmkRows(asArray(a.value?.data))
        if (b.status === 'fulfilled') setInfoRows(asArray(b.value?.data))
      })
      .finally(() => alive && setLoadingExtra(false))
    return () => {
      alive = false
    }
  }, [token])

  const q = query.trim().toLowerCase()
  const filteredDosen = q
    ? dosenRows.filter((r) =>
        `${str(r.judul, '')} ${str(r.nmmk, '')} ${str(r.isi, '')}`.toLowerCase().includes(q)
      )
    : dosenRows
  const filteredInfo = q
    ? infoRows.filter((r) =>
        `${str(r.judul, '')} ${str(r.konten, '')}`.toLowerCase().includes(q)
      )
    : infoRows
  const filteredAkdmk = q
    ? akdmkRows.filter((r) =>
        `${str(r.judul, '')} ${str(r.info, '')}`.toLowerCase().includes(q)
      )
    : akdmkRows

  const showDosen = activeTab === 'semua' || activeTab === 'dosen'
  const showAkademik = activeTab === 'semua' || activeTab === 'akademik'

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h3 className="text-lg font-semibold">Pusat Pengumuman</h3>
          <p className="text-sm text-muted-foreground">
            Informasi resmi dari dosen pengampu, fakultas, dan program studi
          </p>
        </div>
        <div className="relative w-full sm:w-72">
          <SearchIcon className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Cari pengumuman atau matkul..."
            className="pl-9"
          />
        </div>
      </div>

      <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full">
        <TabsList className="w-full sm:w-fit">
          <TabsTrigger value="semua">
            Semua ({filteredDosen.length + filteredInfo.length + filteredAkdmk.length})
          </TabsTrigger>
          <TabsTrigger value="dosen">Dosen ({filteredDosen.length})</TabsTrigger>
          <TabsTrigger value="akademik">
            Akademik ({filteredInfo.length + filteredAkdmk.length})
          </TabsTrigger>
        </TabsList>
      </Tabs>

      {showDosen && (
        <div className="flex flex-col gap-3">
          <div>
            <h4 className="text-base font-semibold">Pengumuman Dosen</h4>
            <p className="text-xs text-muted-foreground">
              Catatan kelas &amp; tautan grup dari dosen pengampu
            </p>
          </div>
          {filteredDosen.length === 0 ? (
            <EmptyState
              title={q ? 'Pengumuman dosen tidak ditemukan' : 'Belum ada pengumuman dosen'}
              hint="Pengumuman atau link grup mata kuliah akan tampil di sini."
              icon={MegaphoneIcon}
            />
          ) : (
            <div className="grid gap-4 md:grid-cols-2">
              {filteredDosen.map((r, i) => {
                const links = asArray(r.links)
                return (
                  <Card key={i}>
                    <CardHeader className="pb-2">
                      <CardDescription>{str(r.nmmk)}</CardDescription>
                      <CardTitle className="text-base">{str(r.judul)}</CardTitle>
                    </CardHeader>
                    <CardContent className="flex flex-col gap-3 text-sm">
                      {typeof r.isi === 'string' && r.isi.trim() !== '' && (
                        <RichHtml html={r.isi} className="text-sm text-muted-foreground" />
                      )}
                      {links.length > 0 && (
                        <div className="flex flex-wrap gap-2">
                          {links.map((lk, idx) =>
                            typeof lk.link === 'string' && lk.link ? (
                              <Button key={idx} size="sm" variant="outline" asChild>
                                <a href={lk.link} target="_blank" rel="noreferrer">
                                  <ExternalLinkIcon className="mr-1.5 size-3.5" />
                                  {detectLinkLabel(lk.link)}
                                </a>
                              </Button>
                            ) : null
                          )}
                        </div>
                      )}
                    </CardContent>
                  </Card>
                )
              })}
            </div>
          )}
        </div>
      )}

      {showDosen && showAkademik && <Separator />}

      {showAkademik && (
        <div className="flex flex-col gap-3">
          <div>
            <h4 className="text-base font-semibold">Pengumuman Akademik</h4>
            <p className="text-xs text-muted-foreground">
              Pengumuman resmi dari fakultas dan program studi
            </p>
          </div>
          {loadingExtra ? (
            <div className="flex flex-col gap-3">
              {[1, 2].map((i) => (
                <Card key={i}>
                  <CardHeader className="pb-2">
                    <Skeleton className="h-5 w-64" />
                  </CardHeader>
                  <CardContent className="flex flex-col gap-2">
                    <Skeleton className="h-4 w-full" />
                    <Skeleton className="h-4 w-3/4" />
                  </CardContent>
                </Card>
              ))}
            </div>
          ) : filteredAkdmk.length === 0 && filteredInfo.length === 0 ? (
            <EmptyState
              title={q ? 'Pengumuman akademik tidak ditemukan' : 'Belum ada pengumuman akademik'}
              icon={MegaphoneIcon}
            />
          ) : (
            <div className="flex flex-col gap-3">
              {filteredInfo.map((r, i) => (
                <Card key={`info-${String(r.id ?? i)}`}>
                  <CardHeader className="pb-2">
                    <div className="flex items-center justify-between gap-2">
                      <CardTitle className="text-base">{str(r.judul)}</CardTitle>
                      <Badge variant="secondary">Info Penting</Badge>
                    </div>
                  </CardHeader>
                  <CardContent>
                    <RichHtml
                      html={String(r.konten ?? '')}
                      className="text-sm text-muted-foreground"
                    />
                  </CardContent>
                </Card>
              ))}
              {filteredAkdmk.map((r, i) => (
                <Card key={`akd-${String(r.id ?? i)}`}>
                  <CardHeader className="pb-2">
                    <CardTitle className="text-base">{str(r.judul)}</CardTitle>
                  </CardHeader>
                  <CardContent>
                    <RichHtml
                      html={String(r.info ?? '')}
                      className="text-sm text-muted-foreground"
                    />
                  </CardContent>
                </Card>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  )
}

/* ---------- KRS ---------- */
export function KrsView({
  data,
  token,
  onOpenKulinoCourse,
}: {
  data: unknown
  token?: string
  onOpenKulinoCourse?: (kdmk?: string) => void
}) {
  const { body } = unwrap(data)
  if (!isObj(body)) return <DataView data={data} />
  const rows = asArray(body.krs)
  const totalSks = rows.reduce((acc, r) => acc + Number(r.sks ?? 0), 0)
  const kodeTa = str(body.kode_ta, '')

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-lg font-semibold">Kartu Rencana Studi (KRS)</h3>
          <p className="text-sm text-muted-foreground">
            Tahun Ajaran {str(body.ta)} · Total {totalSks} SKS ({rows.length} Mata Kuliah)
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {rows.length > 0 && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                const count = exportKrsToIcs(rows, str(body.ta, ''))
                if (count > 0) {
                  toast.success(`${count} jadwal kuliah diekspor ke file .ics`)
                } else {
                  toast.error('Tidak ada jadwal hari/jam yang valid untuk diekspor')
                }
              }}
            >
              <CalendarIcon data-icon="inline-start" />
              Ekspor .ics
            </Button>
          )}
          {token && kodeTa && (
            <PdfDownloadButton
              path={`/kartu-krs?ta=${encodeURIComponent(kodeTa)}`}
              filename={`kartu-krs-${kodeTa}.pdf`}
              label="Unduh KRS (PDF)"
              token={token}
            />
          )}
          <StatusBadge ok={Number(body.is_verif)}>
            {Number(body.is_verif) ? 'Terverifikasi' : 'Belum Verifikasi'}
          </StatusBadge>
          <StatusBadge ok={Number(body.is_have_krs)}>
            {Number(body.is_have_krs) ? 'KRS Terisi' : 'KRS Kosong'}
          </StatusBadge>
        </div>
      </div>

      {rows.length === 0 ? (
        <EmptyState
          title="Belum ada mata kuliah di KRS"
          hint={`Periode ${str(body.ta)}`}
          icon={FileTextIcon}
        />
      ) : (
        <Card className="py-3 md:py-6">
          <CardContent className="px-3 md:px-6">
            {/* Mobile stacked cards */}
            <div className="flex flex-col gap-3 md:hidden">
              {rows.map((r, i) => {
                const schedules = formatSchedules(r)
                const pct =
                  r.prsn_hadir !== null && r.prsn_hadir !== undefined
                    ? Number(r.prsn_hadir)
                    : null
                return (
                  <div key={i} className="flex flex-col gap-2.5 rounded-lg border p-3.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <p className="font-medium leading-snug break-words">{str(r.nmmk)}</p>
                        <p className="text-xs text-muted-foreground">
                          {str(r.kdmk)} · Kelas {str(r.klpk)}
                        </p>
                      </div>
                      {pct !== null && (
                        <Badge
                          variant={pct >= 75 ? 'secondary' : 'destructive'}
                          className="shrink-0 tabular-nums"
                        >
                          {pct.toFixed(0)}%
                        </Badge>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Badge variant="outline" className="tabular-nums">
                        {str(r.sks)} SKS
                      </Badge>
                      <Badge variant="outline">{str(r.tp)}</Badge>
                      {Number(r.open_class) === 1 && (
                        <Badge variant="secondary" className="text-[10px]">
                          Open Class
                        </Badge>
                      )}
                    </div>
                    {schedules.length > 0 && (
                      <div className="flex flex-col gap-0.5 text-xs text-muted-foreground">
                        {schedules.map((s, idx) => (
                          <span key={idx}>{s}</span>
                        ))}
                      </div>
                    )}
                    {onOpenKulinoCourse && (
                      <Button
                        variant="outline"
                        size="sm"
                        className="w-full"
                        onClick={() => onOpenKulinoCourse(str(r.kdmk, ''))}
                      >
                        Buka di Kulino
                      </Button>
                    )}
                  </div>
                )
              })}
            </div>

            <div className="hidden md:block">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Mata Kuliah</TableHead>
                  <TableHead>Kelas</TableHead>
                  <TableHead className="text-center">SKS</TableHead>
                  <TableHead>Jenis</TableHead>
                  <TableHead>Jadwal & Ruang</TableHead>
                  <TableHead className="text-right">Hadir</TableHead>
                  {onOpenKulinoCourse && <TableHead className="text-right">Kulino</TableHead>}
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((r, i) => {
                  const schedules = formatSchedules(r)
                  const pct =
                    r.prsn_hadir !== null && r.prsn_hadir !== undefined
                      ? Number(r.prsn_hadir)
                      : null
                  return (
                    <TableRow key={i}>
                      <TableCell>
                        <div className="flex flex-col gap-0.5">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-medium">{str(r.nmmk)}</span>
                            {Number(r.open_class) === 1 && (
                              <Badge variant="secondary" className="text-[10px]">
                                Open Class
                              </Badge>
                            )}
                          </div>
                          <span className="text-xs text-muted-foreground">{str(r.kdmk)}</span>
                        </div>
                      </TableCell>
                      <TableCell>{str(r.klpk)}</TableCell>
                      <TableCell className="text-center tabular-nums">{str(r.sks)}</TableCell>
                      <TableCell>
                        <Badge variant="outline">{str(r.tp)}</Badge>
                      </TableCell>
                      <TableCell>
                        <div className="flex flex-col gap-0.5 text-xs text-muted-foreground">
                          {schedules.length > 0 ? (
                            schedules.map((s, idx) => <span key={idx}>{s}</span>)
                          ) : (
                            <span>—</span>
                          )}
                        </div>
                      </TableCell>
                      <TableCell className="text-right">
                        {pct !== null ? (
                          <Badge variant={pct >= 75 ? 'secondary' : 'destructive'}>
                            {pct.toFixed(0)}%
                          </Badge>
                        ) : (
                          <span className="text-xs text-muted-foreground">—</span>
                        )}
                      </TableCell>
                      {onOpenKulinoCourse && (
                        <TableCell className="text-right">
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => onOpenKulinoCourse(str(r.kdmk, ''))}
                          >
                            Buka
                          </Button>
                        </TableCell>
                      )}
                    </TableRow>
                  )
                })}
              </TableBody>
            </Table>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  )
}

/* ---------- KHS ---------- */
export function KhsView({ data, token }: { data: unknown; token?: string }) {
  const { body } = unwrap(data)
  if (!isObj(body)) return <DataView data={data} />

  const matkul = asArray(body.mata_kuliah)
  const kodeTa = str(body.kode_ta ?? body.ta, '')
  if (matkul.length > 0) {
    const totalSks = matkul.reduce((acc, m) => acc + Number(m.sks ?? 0), 0)
    return (
      <div className="flex flex-col gap-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-lg font-semibold">Kartu Hasil Studi (KHS)</h3>
            <p className="text-sm text-muted-foreground">Tahun Ajaran {str(body.ta)}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {token && kodeTa && /^\d+$/.test(kodeTa) && (
              <PdfDownloadButton
                path={`/kartu-khs?ta=${encodeURIComponent(kodeTa)}`}
                filename={`kartu-khs-${kodeTa}.pdf`}
                label="Unduh KHS (PDF)"
                token={token}
              />
            )}
            <StatusBadge ok={Number(body.is_bayar)}>
              {Number(body.is_bayar) ? 'Pembayaran Lunas' : 'Belum Lunas'}
            </StatusBadge>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <Card>
            <CardHeader className="pb-2">
              <CardDescription>Indeks Prestasi Semester (IPS)</CardDescription>
              <CardTitle className="text-2xl tabular-nums">
                {(() => {
                  const n = Number(body.ips)
                  return body.ips !== undefined && body.ips !== null && Number.isFinite(n) && n > 0
                    ? n.toFixed(2)
                    : '--'
                })()}
              </CardTitle>
            </CardHeader>
          </Card>
          <Card>
            <CardHeader className="pb-2">
              <CardDescription>Total SKS Diambil</CardDescription>
              <CardTitle className="text-2xl tabular-nums">{totalSks} SKS</CardTitle>
            </CardHeader>
          </Card>
          <Card>
            <CardHeader className="pb-2">
              <CardDescription>Batas Maksimal SKS Berikutnya</CardDescription>
              <CardTitle className="text-2xl tabular-nums">{str(body.max_sks, '—')} SKS</CardTitle>
            </CardHeader>
          </Card>
        </div>

        <Card>
          <CardHeader>
            <CardTitle>Daftar Nilai Mata Kuliah</CardTitle>
            <CardDescription>{matkul.length} mata kuliah semester ini</CardDescription>
          </CardHeader>
          <CardContent>
            {/* Mobile stacked cards */}
            <div className="flex flex-col gap-3 md:hidden">
              {matkul.map((m, i) => (
                <div key={i} className="flex flex-col gap-2.5 rounded-lg border p-3.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <p className="font-medium leading-snug break-words">{str(m.nmmk)}</p>
                      <p className="text-xs text-muted-foreground">
                        {str(m.kdmk)} · {str(m.klpk)} · {str(m.sks)} SKS
                      </p>
                    </div>
                    <Badge variant="secondary" className="shrink-0 text-sm font-semibold tabular-nums">
                      {str(m.nakh)}
                    </Badge>
                  </div>
                  {Boolean(m.nama_dosen) && (
                    <p className="text-xs break-words text-muted-foreground">{str(m.nama_dosen)}</p>
                  )}
                  <div className="grid grid-cols-3 gap-2 rounded-md bg-muted/40 p-2 text-center">
                    {(
                      [
                        ['Tugas', m.n_tgs],
                        ['UTS', m.n_uts],
                        ['UAS', m.n_uas],
                      ] as const
                    ).map(([label, val]) => (
                      <div key={label} className="flex flex-col">
                        <span className="text-[11px] text-muted-foreground">{label}</span>
                        <span className="text-sm font-medium tabular-nums">{str(val)}</span>
                      </div>
                    ))}
                  </div>
                  {Boolean(m.sts || m.ket_uts || m.ket_uas) && (
                    <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground">
                      {m.sts ? (
                        <Badge variant="outline" className="text-[10px]">
                          {String(m.sts)}
                        </Badge>
                      ) : null}
                      {m.ket_uts ? <span>UTS: {String(m.ket_uts)}</span> : null}
                      {m.ket_uas ? <span>UAS: {String(m.ket_uas)}</span> : null}
                    </div>
                  )}
                </div>
              ))}
            </div>

            <div className="hidden md:block">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Mata Kuliah</TableHead>
                  <TableHead>Dosen</TableHead>
                  <TableHead className="text-center">SKS</TableHead>
                  <TableHead className="text-center">Tugas</TableHead>
                  <TableHead className="text-center">UTS</TableHead>
                  <TableHead className="text-center">UAS</TableHead>
                  <TableHead className="text-right">Nilai Akhir</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {matkul.map((m, i) => (
                  <TableRow key={i}>
                    <TableCell>
                      <div className="flex flex-col gap-0.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-medium">{str(m.nmmk)}</span>
                          {m.sts ? (
                            <Badge variant="outline" className="text-[10px]">
                              {String(m.sts)}
                            </Badge>
                          ) : null}
                        </div>
                        <span className="text-xs text-muted-foreground">
                          {str(m.kdmk)} · {str(m.klpk)}
                        </span>
                        {Boolean(m.ket_uts || m.ket_uas) && (
                          <span className="text-[11px] text-muted-foreground">
                            {[
                              m.ket_uts ? `UTS: ${String(m.ket_uts)}` : '',
                              m.ket_uas ? `UAS: ${String(m.ket_uas)}` : '',
                            ]
                              .filter(Boolean)
                              .join(' · ')}
                          </span>
                        )}
                      </div>
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground">
                      {str(m.nama_dosen)}
                    </TableCell>
                    <TableCell className="text-center tabular-nums">{str(m.sks)}</TableCell>
                    <TableCell className="text-center tabular-nums">{str(m.n_tgs)}</TableCell>
                    <TableCell className="text-center tabular-nums">{str(m.n_uts)}</TableCell>
                    <TableCell className="text-center tabular-nums">{str(m.n_uas)}</TableCell>
                    <TableCell className="text-right font-medium tabular-nums">
                      {str(m.nakh)}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            </div>
          </CardContent>
        </Card>
      </div>
    )
  }

  if (typeof body.fill === 'string' && body.fill.trim()) {
    return (
      <div className="flex flex-col gap-4">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-lg font-semibold">{str(body.title, 'Kartu Hasil Studi')}</h3>
            <p className="text-sm text-muted-foreground">Rekam jejak nilai akademik</p>
          </div>
          <StatusBadge ok={Number(body.is_bayar)}>
            {Number(body.is_bayar) ? 'Lunas' : 'Belum Lunas'}
          </StatusBadge>
        </div>
        <Card>
          <CardContent className="p-0">
            <iframe
              title="khs"
              sandbox=""
              srcDoc={body.fill}
              className="h-[600px] w-full rounded-lg bg-white"
            />
          </CardContent>
        </Card>
      </div>
    )
  }

  return (
    <EmptyState
      title="KHS belum tersedia"
      hint={str(body.title ?? body.ta, 'Nilai semester belum diterbitkan')}
      icon={BookOpenIcon}
    />
  )
}

/* ---------- Jadwal UTS / UAS ---------- */
function KuisionerStatusBanner({ kind, token }: { kind: 'uts' | 'uas'; token: string }) {
  const [info, setInfo] = useState<AnyObj | null>(null)

  useEffect(() => {
    let alive = true
    getJson<{ data?: AnyObj }>(`/kuisioner-${kind}`, token)
      .then((res) => alive && setInfo(res?.data ?? null))
      .catch(() => {})
    return () => {
      alive = false
    }
  }, [kind, token])

  if (!info || Number(info.is_show_kuisioner ?? 0) === 0) return null

  const allFilled = Number(info.all_filled ?? 0) === 1
  const filled = Number(info.filled ?? 0)
  const total = Number(info.total ?? 0)

  return (
    <Card>
      <CardContent className="flex flex-wrap items-center justify-between gap-3 py-4">
        <div className="flex flex-col gap-0.5">
          <span className="text-sm font-medium">Kuisioner {kind.toUpperCase()}</span>
          <span className="text-xs text-muted-foreground">
            Terisi {filled} dari {total} mata kuliah
          </span>
        </div>
        <StatusBadge ok={allFilled}>
          {allFilled ? 'Semua Kuisioner Terisi' : 'Belum Lengkap'}
        </StatusBadge>
      </CardContent>
    </Card>
  )
}

export function JadwalUjianView({
  data,
  kind,
  token,
}: {
  data: unknown
  kind: 'uts' | 'uas'
  token?: string
}) {
  const { body } = unwrap(data)
  if (!isObj(body)) return <DataView data={data} />
  const key = kind === 'uts' ? 'jadwal_uts' : 'jadwal_uas'
  const periode = kind === 'uts' ? 'periode_uts' : 'periode_uas'
  const rows = asArray(body[key])
  const title = kind === 'uts' ? 'Jadwal Ujian Tengah Semester (UTS)' : 'Jadwal Ujian Akhir Semester (UAS)'

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-2 md:flex-row md:items-center md:justify-between">
        <div>
          <h3 className="text-lg font-semibold">{title}</h3>
          <p className="text-sm text-muted-foreground">Daftar jadwal & kelayakan mengikuti ujian</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {rows.length > 0 && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                const count = exportExamsToIcs(rows, kind)
                if (count > 0) {
                  toast.success(`${count} jadwal ${kind.toUpperCase()} diekspor ke file .ics`)
                } else {
                  toast.error(`Jadwal tanggal/jam ${kind.toUpperCase()} belum lengkap untuk diekspor`)
                }
              }}
            >
              <CalendarIcon data-icon="inline-start" />
              Ekspor .ics
            </Button>
          )}
          <StatusBadge ok={Number(body.is_krs_verified)}>KRS Terverifikasi</StatusBadge>
          <StatusBadge ok={Number(body[periode])}>Periode Ujian</StatusBadge>
          {'is_bayar' in body && (
            <StatusBadge ok={Number(body.is_bayar)}>
              {Number(body.is_bayar) ? 'Pembayaran Lunas' : 'Belum Lunas'}
            </StatusBadge>
          )}
          {'quiz_terisi' in body && (
            <StatusBadge ok={Number(body.quiz_terisi)}>
              {Number(body.quiz_terisi) ? 'Kuisioner Terisi' : 'Kuisioner Belum Lengkap'}
            </StatusBadge>
          )}
        </div>
      </div>

      {token && <KuisionerStatusBanner kind={kind} token={token} />}

      {rows.length === 0 ? (
        <EmptyState
          title={`Jadwal ${kind.toUpperCase()} belum tersedia`}
          hint="Akan muncul saat jadwal diterbitkan"
          icon={CalendarIcon}
        />
      ) : (
        <Card className="py-3 md:py-6">
          <CardContent className="px-3 md:px-6">
            {/* Mobile stacked cards */}
            <div className="flex flex-col gap-3 md:hidden">
              {rows.map((r, i) => {
                const teori = [r.t_tglhari, r.t_jam].filter(Boolean).join(' · ')
                const praktek = [r.p_tglhari, r.p_jam].filter(Boolean).join(' · ')
                const ruangKursi = [
                  r.ruang ? String(r.ruang) : '',
                  r.no_kursi ? `Kursi ${String(r.no_kursi)}` : '',
                ]
                  .filter(Boolean)
                  .join(' · ')
                const allow = r.allow_uji
                return (
                  <div key={i} className="flex flex-col gap-2.5 rounded-lg border p-3.5">
                    <div className="flex flex-col gap-1.5">
                      <div className="min-w-0">
                        <p className="font-medium leading-snug break-words">{str(r.nmmk)}</p>
                        <p className="text-xs text-muted-foreground">
                          {[
                            r.kdmk ? String(r.kdmk) : '',
                            r.klpk ? String(r.klpk) : '',
                            r.sks ? `${String(r.sks)} SKS` : '',
                          ]
                            .filter(Boolean)
                            .join(' · ') || '—'}
                        </p>
                      </div>
                      <div>
                        {allow === null || allow === undefined ? (
                          <Badge variant="outline">Menunggu</Badge>
                        ) : (
                          <StatusBadge ok={Number(allow)}>
                            {Number(allow) ? 'Diizinkan' : 'Belum Memenuhi'}
                          </StatusBadge>
                        )}
                      </div>
                    </div>
                    <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-xs">
                      <dt className="text-muted-foreground">Teori</dt>
                      <dd className="break-words">{teori || 'Belum dijadwalkan'}</dd>
                      {praktek && (
                        <>
                          <dt className="text-muted-foreground">Praktek</dt>
                          <dd className="break-words">{praktek}</dd>
                        </>
                      )}
                      <dt className="text-muted-foreground">Ruang</dt>
                      <dd className="break-words font-medium">{ruangKursi || '—'}</dd>
                      {r.prsn_hadir !== null && r.prsn_hadir !== undefined && (
                        <>
                          <dt className="text-muted-foreground">Kehadiran</dt>
                          <dd className="tabular-nums">{Number(r.prsn_hadir).toFixed(0)}%</dd>
                        </>
                      )}
                    </dl>
                  </div>
                )
              })}
            </div>

            <div className="hidden md:block">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Mata Kuliah</TableHead>
                  <TableHead>Kelas</TableHead>
                  <TableHead className="text-center">SKS</TableHead>
                  <TableHead>Ujian Teori</TableHead>
                  <TableHead>Ujian Praktek</TableHead>
                  <TableHead>Ruang / Kursi</TableHead>
                  <TableHead className="text-right">Status</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((r, i) => {
                  const teori = [r.t_tglhari, r.t_jam].filter(Boolean).join(' · ')
                  const praktek = [r.p_tglhari, r.p_jam].filter(Boolean).join(' · ')
                  const ruangKursi = [
                    r.ruang ? String(r.ruang) : '',
                    r.no_kursi ? `Kursi ${String(r.no_kursi)}` : '',
                  ]
                    .filter(Boolean)
                    .join(' · ')
                  const allow = r.allow_uji
                  return (
                    <TableRow key={i}>
                      <TableCell>
                        <div className="flex flex-col gap-0.5">
                          <span className="font-medium">{str(r.nmmk)}</span>
                          <span className="text-xs text-muted-foreground">
                            {[
                              r.kdmk ? String(r.kdmk) : '',
                              r.prsn_hadir !== null && r.prsn_hadir !== undefined
                                ? `Hadir ${Number(r.prsn_hadir).toFixed(0)}%`
                                : '',
                            ]
                              .filter(Boolean)
                              .join(' · ') || '—'}
                          </span>
                        </div>
                      </TableCell>
                      <TableCell>{str(r.klpk)}</TableCell>
                      <TableCell className="text-center tabular-nums">{str(r.sks)}</TableCell>
                      <TableCell className="text-xs text-muted-foreground">
                        {teori || 'Belum dijadwalkan'}
                      </TableCell>
                      <TableCell className="text-xs text-muted-foreground">
                        {praktek || '—'}
                      </TableCell>
                      <TableCell className="text-xs">{ruangKursi || '—'}</TableCell>
                      <TableCell className="text-right">
                        {allow === null || allow === undefined ? (
                          <Badge variant="outline">Menunggu</Badge>
                        ) : (
                          <StatusBadge ok={Number(allow)}>
                            {Number(allow) ? 'Diizinkan' : 'Belum Memenuhi'}
                          </StatusBadge>
                        )}
                      </TableCell>
                    </TableRow>
                  )
                })}
              </TableBody>
            </Table>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  )
}

/* ---------- Materi Ajar ---------- */
export function MateriAjarView({ data }: { data: unknown }) {
  const { body } = unwrap(data)
  const rows = asArray(body)
  if (rows.length === 0) {
    return (
      <EmptyState
        title="Belum ada materi ajar"
        hint="Materi kuliah dari dosen akan tampil di sini."
        icon={FolderOpenIcon}
      />
    )
  }

  return (
    <div className="flex flex-col gap-4">
      <div>
        <h3 className="text-lg font-semibold">Materi Ajar</h3>
        <p className="text-sm text-muted-foreground">Bahan perkuliahan per mata kuliah</p>
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        {rows.map((r, i) => {
          const files = asArray(r.files)
          const count = Number(r.jumlah_materi ?? files.length)
          return (
            <Card key={i}>
              <CardHeader>
                <div className="flex items-start justify-between gap-2">
                  <div className="flex flex-col gap-1">
                    <CardTitle className="text-base">{str(r.nmmk)}</CardTitle>
                    <CardDescription>{str(r.kdmk)}</CardDescription>
                  </div>
                  <Badge variant={count > 0 ? 'secondary' : 'outline'}>{count} Materi</Badge>
                </div>
              </CardHeader>
              <CardContent>
                {files.length === 0 ? (
                  <p className="text-xs text-muted-foreground">Belum ada file materi diunggah.</p>
                ) : (
                  <div className="flex flex-col gap-2">
                    {files.map((f, idx) => {
                      const title = str(f.judul ?? f.nama_file ?? f.title ?? `Materi ${idx + 1}`)
                      const url = typeof f.url === 'string' ? f.url : typeof f.file === 'string' ? f.file : ''
                      return (
                        <div
                          key={idx}
                          className="flex items-center justify-between gap-2 rounded-md border px-3 py-2 text-sm"
                        >
                          <span className="truncate">{title}</span>
                          {url && (
                            <Button variant="ghost" size="sm" asChild>
                              <a href={url} target="_blank" rel="noreferrer">
                                <ExternalLinkIcon data-icon="inline-start" />
                                Buka
                              </a>
                            </Button>
                          )}
                        </div>
                      )
                    })}
                  </div>
                )}
              </CardContent>
            </Card>
          )
        })}
      </div>
    </div>
  )
}

/* ---------- Grafik IP ---------- */
const grafikChartConfig = {
  ips: { label: 'IPS', color: 'var(--chart-1)' },
  ipk: { label: 'IPK', color: 'var(--chart-2)' },
} satisfies ChartConfig

export function GrafikView({ data }: { data: unknown }) {
  const { body } = unwrap(data)
  const rows = asArray(body)
  const points = rows
    .map((row, idx) => ({
      label: String(row.semester ?? row.smt ?? row.ta ?? row.label ?? `Smt ${idx + 1}`),
      ips: Number(row.ips ?? row.ip ?? row.nilai ?? 0),
      ipk: row.ipk !== undefined ? Number(row.ipk) : undefined,
    }))
    .filter((p) => p.ips > 0 || (p.ipk !== undefined && p.ipk > 0))

  if (points.length === 0) {
    return (
      <EmptyState
        title="Data grafik IP belum tersedia"
        hint="Grafik perkembangan IPS/IPK akan muncul setelah memiliki riwayat nilai semester."
        icon={TrendingUpIcon}
      />
    )
  }

  const hasIpk = points.some((p) => p.ipk !== undefined)

  return (
    <Card>
      <CardHeader>
        <CardTitle>Grafik Perkembangan IPS & IPK</CardTitle>
        <CardDescription>Riwayat indeks prestasi per semester</CardDescription>
      </CardHeader>
      <CardContent>
        <ChartContainer config={grafikChartConfig} className="h-[320px] w-full">
          <AreaChart data={points} margin={{ left: -12, right: 12, top: 8 }}>
            <CartesianGrid vertical={false} />
            <XAxis dataKey="label" tickLine={false} axisLine={false} tickMargin={8} />
            <YAxis domain={[0, 4]} tickLine={false} axisLine={false} tickMargin={8} />
            <ChartTooltip content={<ChartTooltipContent indicator="dot" />} />
            <Area
              dataKey="ips"
              type="monotone"
              fill="var(--color-ips)"
              fillOpacity={0.2}
              stroke="var(--color-ips)"
              strokeWidth={2}
            />
            {hasIpk && (
              <Area
                dataKey="ipk"
                type="monotone"
                fill="var(--color-ipk)"
                fillOpacity={0.15}
                stroke="var(--color-ipk)"
                strokeWidth={2}
              />
            )}
          </AreaChart>
        </ChartContainer>
      </CardContent>
    </Card>
  )
}

/* ---------- Transkrip ---------- */
const TRANSKRIP_WEIGHTS: Record<string, number> = {
  A: 4.0,
  AB: 3.5,
  B: 3.0,
  BC: 2.5,
  C: 2.0,
  D: 1.0,
  E: 0.0,
}

function gradeBadgeClass(letter: string): string {
  switch (letter) {
    case 'A':
    case 'AB':
      return 'border-primary/30 bg-primary/10 text-primary'
    case 'B':
    case 'BC':
      return 'border-border bg-muted/60 text-foreground'
    case 'C':
      return 'border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300'
    case 'D':
    case 'E':
      return 'border-destructive/40 bg-destructive/10 text-destructive'
    default:
      return ''
  }
}

export function TranskripView({ data, token }: { data: unknown; token?: string }) {
  const [search, setSearch] = useState('')
  const { body } = unwrap(data)
  const rows = asArray(body)

  let gradedSks = 0
  let totalPoints = 0
  let allSks = 0
  for (const r of rows) {
    const sks = Number(r.sks ?? 0)
    if (Number.isFinite(sks) && sks > 0) allSks += sks
    const g = String(r.nilai ?? r.huruf ?? r.nh ?? r.grade ?? r.nm_nilai ?? '')
      .trim()
      .toUpperCase()
    if (Number.isFinite(sks) && sks > 0 && g in TRANSKRIP_WEIGHTS) {
      gradedSks += sks
      totalPoints += TRANSKRIP_WEIGHTS[g] * sks
    }
  }
  const ipkDisplay = gradedSks > 0 ? (totalPoints / gradedSks).toFixed(2) : '--'

  const q = search.trim().toLowerCase()
  const filteredRows = q
    ? rows.filter((r) => {
        const hay = `${str(r.kdmk ?? r.kode_mk, '')} ${str(r.nmmk ?? r.nama_mk ?? r.matakuliah, '')}`.toLowerCase()
        return hay.includes(q)
      })
    : rows

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-lg font-semibold">Transkrip Nilai</h3>
          <p className="text-sm text-muted-foreground">Daftar nilai kumulatif seluruh semester</p>
        </div>
        {token && (
          <PdfDownloadButton
            path="/transkrip-pdf"
            filename="transkrip-nilai.pdf"
            label="Unduh Transkrip (PDF)"
            token={token}
          />
        )}
      </div>

      {rows.length > 0 && (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <Card>
            <CardHeader className="pb-2">
              <CardDescription>Total Mata Kuliah</CardDescription>
              <CardTitle className="text-2xl tabular-nums">{rows.length}</CardTitle>
            </CardHeader>
          </Card>
          <Card>
            <CardHeader className="pb-2">
              <CardDescription>Total SKS Tercatat</CardDescription>
              <CardTitle className="text-2xl tabular-nums">{allSks} SKS</CardTitle>
            </CardHeader>
          </Card>
          <Card>
            <CardHeader className="pb-2">
              <CardDescription>IPK Kumulatif</CardDescription>
              <CardTitle className="text-2xl tabular-nums">{ipkDisplay}</CardTitle>
            </CardHeader>
          </Card>
        </div>
      )}

      {rows.length === 0 ? (
        <EmptyState
          title="Transkrip nilai belum tersedia"
          hint="Transkrip akan muncul setelah nilai semester dipublikasikan."
          icon={AwardIcon}
        />
      ) : (
        <Card>
          <CardHeader className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
            <div>
              <CardTitle>Daftar Nilai Mata Kuliah</CardTitle>
              <CardDescription>{filteredRows.length} mata kuliah ditampilkan</CardDescription>
            </div>
            <div className="relative w-full sm:w-64">
              <SearchIcon className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Cari kode atau mata kuliah..."
                className="pl-9"
              />
            </div>
          </CardHeader>
          <CardContent>
            {filteredRows.length === 0 ? (
              <p className="py-8 text-center text-sm text-muted-foreground">
                Tidak ada mata kuliah yang cocok dengan pencarian.
              </p>
            ) : (
              <>
              {/* Mobile compact list */}
              <ul className="flex flex-col divide-y md:hidden">
                {filteredRows.map((r, i) => {
                  const kode = str(r.kdmk ?? r.kode_mk)
                  const nama = str(r.nmmk ?? r.nama_mk ?? r.matakuliah)
                  const smt = str(r.smt ?? r.semester ?? r.ta)
                  const nilai = str(r.nilai ?? r.huruf ?? r.nh ?? r.grade ?? r.nm_nilai)
                  return (
                    <li key={`${kode}-${i}`} className="flex items-center gap-3 py-2.5">
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-medium leading-snug break-words">{nama}</p>
                        <p className="text-xs text-muted-foreground">
                          <span className="font-mono">{kode}</span> · {str(r.sks)} SKS · Smt {smt}
                        </p>
                      </div>
                      <Badge
                        variant="outline"
                        className={`shrink-0 ${gradeBadgeClass(nilai.trim().toUpperCase())}`}
                      >
                        {nilai}
                      </Badge>
                    </li>
                  )
                })}
              </ul>
              <div className="hidden md:block">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Kode</TableHead>
                    <TableHead>Mata Kuliah</TableHead>
                    <TableHead className="text-center">SKS</TableHead>
                    <TableHead className="text-center">Semester</TableHead>
                    <TableHead className="text-right">Nilai</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredRows.map((r, i) => {
                    const kode = str(r.kdmk ?? r.kode_mk)
                    const nama = str(r.nmmk ?? r.nama_mk ?? r.matakuliah)
                    const sks = str(r.sks)
                    const smt = str(r.smt ?? r.semester ?? r.ta)
                    const nilai = str(r.nilai ?? r.huruf ?? r.nh ?? r.grade ?? r.nm_nilai)
                    const gradeUpper = nilai.trim().toUpperCase()
                    return (
                      <TableRow key={`${kode}-${i}`}>
                        <TableCell className="font-mono text-xs text-muted-foreground">
                          {kode}
                        </TableCell>
                        <TableCell className="font-medium">{nama}</TableCell>
                        <TableCell className="text-center tabular-nums">{sks}</TableCell>
                        <TableCell className="text-center text-xs text-muted-foreground tabular-nums">
                          {smt}
                        </TableCell>
                        <TableCell className="text-right">
                          <Badge variant="outline" className={gradeBadgeClass(gradeUpper)}>
                            {nilai}
                          </Badge>
                        </TableCell>
                      </TableRow>
                    )
                  })}
                </TableBody>
              </Table>
              </div>
              </>
            )}
          </CardContent>
        </Card>
      )}
      <IpkSimulator token={token} transkripRows={rows} />
    </div>
  )
}

/* ---------- Tagihan ---------- */
const KOMPONEN = [
  ['GDG', 'Gedung'],
  ['SPP', 'SPP'],
  ['POLI', 'Poliklinik'],
  ['SKS', 'SKS'],
  ['MOD', 'Modul'],
  ['BK', 'BKK'],
] as const

export function TagihanView({ data }: { data: unknown }) {
  const [hideNominal, setHideNominal] = useState(true)
  const { body } = unwrap(data)
  if (!isObj(body)) return <DataView data={data} />
  const num = (v: unknown) => Number(v ?? 0)
  const isLunas =
    ('is_adatagihan' in body && num(body.is_adatagihan) === 0) ||
    num(body.status_code) === 1 ||
    String(body.status ?? '').toUpperCase().includes('TERBAYAR')
  const totalTagihan = num(body.total_tagih)
  const rawTerbayar = num(body.terbayar)
  const rawSisa = num(body.sisa)
  const terbayar = isLunas && rawTerbayar === 0 ? totalTagihan : rawTerbayar
  const sisa = isLunas ? 0 : rawSisa
  const progressPercent = totalTagihan > 0 ? Math.round((terbayar / totalTagihan) * 100) : 0
  const maskRupiah = (amount: number) => (hideNominal ? 'Rp ••••••••' : rupiah(amount))

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-2 md:flex-row md:items-center md:justify-between">
        <div>
          <h3 className="text-lg font-semibold">Tagihan Pembayaran</h3>
          <p className="text-sm text-muted-foreground">
            TA {str(body.tahun_ajaran)}
            {body.via ? ` · via ${String(body.via)}` : ''}
            {body.tanggal ? ` · ${String(body.tanggal)}` : ''}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => setHideNominal((h) => !h)}
          >
            {hideNominal ? <EyeIcon data-icon="inline-start" /> : <EyeOffIcon data-icon="inline-start" />}
            {hideNominal ? 'Tampilkan Nominal' : 'Sembunyikan Nominal'}
          </Button>
          {'is_uas' in body && body.is_uas !== null && body.is_uas !== undefined && (
            <StatusBadge ok={Number(body.is_uas)}>
              {Number(body.is_uas) ? 'Syarat UAS Terpenuhi' : 'Belum Memenuhi Syarat UAS'}
            </StatusBadge>
          )}
          <StatusBadge ok={isLunas}>
            {str(body.status ?? body.status_pembayaran, isLunas ? 'Lunas' : 'Belum Lunas')}
          </StatusBadge>
        </div>
      </div>

      {isLunas && (
        <Card>
          <CardHeader>
            <div className="flex items-center gap-3">
              <div className="flex size-10 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
                <CheckCircleIcon className="size-5" />
              </div>
              <div className="flex flex-col gap-0.5">
                <CardTitle>Tagihan Sudah Lunas</CardTitle>
                <CardDescription>Belum ada tagihan lagi saat ini.</CardDescription>
              </div>
            </div>
          </CardHeader>
          <CardContent className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <Field
              k={`Status Pembayaran ${str(body.status_pembayaran, '')} ${str(body.tahun_ajaran, '')}`.trim()}
              v={str(body.status, 'TERBAYAR')}
              icon={CheckCircleIcon}
            />
            <Field
              k="Pembayaran Tercatat di BIKU"
              v={str(body.tanggal)}
              icon={CalendarIcon}
            />
            <Field
              k="Dicatat Oleh"
              v={str(body.via)}
              icon={CreditCardIcon}
            />
          </CardContent>
        </Card>
      )}

      <div className="grid gap-4 sm:grid-cols-3">
        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="flex items-center gap-2">
              <BanknoteIcon className="size-4" />
              Total Tagihan
            </CardDescription>
            <CardTitle className="text-2xl tabular-nums">{maskRupiah(totalTagihan)}</CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="flex items-center gap-2">
              <CheckCircleIcon className="size-4" />
              Terbayar
            </CardDescription>
            <CardTitle className="text-2xl tabular-nums">{maskRupiah(terbayar)}</CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="flex items-center gap-2">
              <AlertCircleIcon className="size-4" />
              Sisa Tagihan
            </CardDescription>
            <CardTitle className="text-2xl tabular-nums">{maskRupiah(sisa)}</CardTitle>
          </CardHeader>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <CardTitle>Rincian Komponen Biaya</CardTitle>
              <CardDescription>Rincian tagihan semester berjalan dan tunggakan</CardDescription>
            </div>
            {totalTagihan > 0 && (
              <Badge variant="outline" className="tabular-nums">
                Terbayar {progressPercent}%
              </Badge>
            )}
          </div>
          {totalTagihan > 0 && (
            <div className="pt-2">
              <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
                <div
                  className="h-full rounded-full bg-primary transition-all duration-500"
                  style={{ width: `${progressPercent}%` }}
                />
              </div>
            </div>
          )}
        </CardHeader>
        <CardContent>
          {/* Mobile list */}
          <ul className="flex flex-col divide-y rounded-lg border md:hidden">
            {KOMPONEN.map(([code, name]) => {
              const now = num(body[`${code}_sekarang`])
              const lalu = num(body[`${code}_lalu`])
              if (now === 0 && lalu === 0) return null
              return (
                <li key={code} className="flex flex-col gap-1 px-3 py-2.5 text-sm">
                  <span className="font-medium">{name}</span>
                  <div className="flex flex-wrap items-center justify-between gap-x-3 text-xs text-muted-foreground">
                    <span>Semester ini</span>
                    <span className="text-foreground tabular-nums">{maskRupiah(now)}</span>
                  </div>
                  {lalu > 0 && (
                    <div className="flex flex-wrap items-center justify-between gap-x-3 text-xs text-muted-foreground">
                      <span>Tunggakan</span>
                      <span className="font-medium text-destructive tabular-nums">{maskRupiah(lalu)}</span>
                    </div>
                  )}
                </li>
              )
            })}
            <li className="flex flex-col gap-1 bg-muted/50 px-3 py-2.5 text-sm font-semibold">
              <div className="flex flex-wrap items-center justify-between gap-x-3">
                <span>Total Wajib</span>
                <span className="tabular-nums">{maskRupiah(num(body.tot_wajib))}</span>
              </div>
              {num(body.tot_kurang) > 0 && (
                <div className="flex flex-wrap items-center justify-between gap-x-3 text-xs">
                  <span>Total Tunggakan</span>
                  <span className="text-destructive tabular-nums">{maskRupiah(num(body.tot_kurang))}</span>
                </div>
              )}
            </li>
          </ul>

          <div className="hidden md:block">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Komponen</TableHead>
                <TableHead className="text-right">Semester Ini</TableHead>
                <TableHead className="text-right">Tunggakan</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {KOMPONEN.map(([code, name]) => {
                const now = num(body[`${code}_sekarang`])
                const lalu = num(body[`${code}_lalu`])
                if (now === 0 && lalu === 0) return null
                return (
                  <TableRow key={code}>
                    <TableCell>{name}</TableCell>
                    <TableCell className="text-right tabular-nums">{maskRupiah(now)}</TableCell>
                    <TableCell
                      className={`text-right tabular-nums ${lalu > 0 ? 'font-medium text-destructive' : ''}`}
                    >
                      {maskRupiah(lalu)}
                    </TableCell>
                  </TableRow>
                )
              })}
              <TableRow className="bg-muted/50 font-semibold">
                <TableCell>Total Wajib</TableCell>
                <TableCell className="text-right tabular-nums">{maskRupiah(num(body.tot_wajib))}</TableCell>
                <TableCell className="text-right tabular-nums">{maskRupiah(num(body.tot_kurang))}</TableCell>
              </TableRow>
            </TableBody>
          </Table>
          </div>
        </CardContent>
      </Card>

      {body.informasi ? (
        <Card>
          <CardContent className="flex items-start gap-3 py-4">
            <AlertCircleIcon className="mt-0.5 size-5 shrink-0 text-muted-foreground" />
            <p className="text-sm text-muted-foreground">{String(body.informasi)}</p>
          </CardContent>
        </Card>
      ) : null}
    </div>
  )
}

/* ---------- Info pembayaran (virtual account) ---------- */
function parseCatatanHtml(raw: string): {
  notes: string[]
  heading: string
  contacts: { label: string; value: string }[]
  plainText: string
} {
  if (typeof DOMParser === 'undefined' || !raw.includes('<')) {
    return { notes: [], heading: '', contacts: [], plainText: raw }
  }
  const doc = new DOMParser().parseFromString(raw, 'text/html')
  const notes = Array.from(doc.querySelectorAll('li'))
    .map((el) => el.textContent?.trim() ?? '')
    .filter(Boolean)
  const heading = doc.querySelector('h4, h3, h2')?.textContent?.trim() ?? ''
  const contacts = Array.from(doc.querySelectorAll('tr'))
    .map((tr) => {
      const cells = Array.from(tr.querySelectorAll('td, th')).map(
        (td) => td.textContent?.trim().replace(/^:\s*/, '').trim() ?? ''
      )
      return cells.length >= 2 && cells[0] ? { label: cells[0], value: cells[1] } : null
    })
    .filter((item): item is { label: string; value: string } => item !== null)
  const plainText = doc.body.textContent?.trim() ?? raw
  return { notes, heading, contacts, plainText }
}

export function InfoPembayaranView({ data }: { data: unknown }) {
  const { body } = unwrap(data)
  if (!isObj(body)) return <DataView data={data} />
  const metode = asArray(body.metode_bayar)

  function copyVa(va: string, bank: string) {
    navigator.clipboard.writeText(va.replace(/\s+/g, ''))
    toast.success(`Nomor VA ${bank} disalin`)
  }

  return (
    <div className="flex flex-col gap-4">
      <div>
        <h3 className="text-lg font-semibold">Informasi Pembayaran</h3>
        <p className="text-sm text-muted-foreground">Virtual account untuk pembayaran kuliah</p>
      </div>
      {metode.length === 0 ? (
        <EmptyState title="Belum ada metode pembayaran aktif" icon={CreditCardIcon} />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {metode.map((m, i) => {
            const va = str(m.va, '')
            const bank = str(m.nama_bank, 'Bank')
            const auto = String(m.auto_validasi ?? '').toLowerCase()
            const isAuto = auto === 'y' || auto.includes('auto')
            const tutorial = typeof m.tutorial === 'string' ? m.tutorial : ''
            return (
              <Card key={i}>
                <CardHeader>
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <CreditCardIcon className="size-5 text-primary" />
                      <CardTitle className="text-base">{bank}</CardTitle>
                    </div>
                    <Badge variant={isAuto ? 'secondary' : 'outline'}>
                      {isAuto ? 'Auto Validasi' : str(m.auto_validasi, 'Manual')}
                    </Badge>
                  </div>
                </CardHeader>
                <CardContent className="flex flex-col gap-3">
                  <div>
                    <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                      Nomor Virtual Account
                    </p>
                    <p className="font-mono text-lg font-semibold tracking-wide">{va || '—'}</p>
                  </div>
                  <div>
                    <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                      Atas Nama
                    </p>
                    <p className="text-sm font-medium">{str(m.atas_nama)}</p>
                  </div>
                  <Separator />
                  <div className="flex flex-wrap gap-2">
                    {va && (
                      <Button variant="outline" size="sm" onClick={() => copyVa(va, bank)}>
                        <CopyIcon data-icon="inline-start" />
                        Salin VA
                      </Button>
                    )}
                    {tutorial && (
                      <Button variant="ghost" size="sm" asChild>
                        <a href={tutorial} target="_blank" rel="noreferrer">
                          <ExternalLinkIcon data-icon="inline-start" />
                          Tutorial
                        </a>
                      </Button>
                    )}
                  </div>
                </CardContent>
              </Card>
            )
          })}
        </div>
      )}
      {body.catatan ? (() => {
        const parsed = parseCatatanHtml(String(body.catatan))
        if (parsed.notes.length === 0 && parsed.contacts.length === 0) {
          return (
            <Card>
              <CardContent className="flex items-start gap-3 py-4">
                <AlertCircleIcon className="mt-0.5 size-5 shrink-0 text-muted-foreground" />
                <p className="text-sm text-muted-foreground">{parsed.plainText}</p>
              </CardContent>
            </Card>
          )
        }
        return (
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <AlertCircleIcon className="size-4 text-muted-foreground" />
                Catatan Pembayaran
              </CardTitle>
            </CardHeader>
            <CardContent className="flex flex-col gap-4">
              {parsed.notes.length > 0 && (
                <ol className="flex list-decimal flex-col gap-1.5 pl-5 text-sm text-muted-foreground">
                  {parsed.notes.map((note, idx) => (
                    <li key={idx}>{note}</li>
                  ))}
                </ol>
              )}
              {parsed.contacts.length > 0 && (
                <>
                  <Separator />
                  <div className="flex flex-col gap-3">
                    {parsed.heading && (
                      <h4 className="text-sm font-semibold">{parsed.heading}</h4>
                    )}
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      {parsed.contacts.map((c, idx) => (
                        <div key={idx} className="flex flex-col gap-0.5">
                          <span className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                            {c.label}
                          </span>
                          <span className="text-sm font-medium">{c.value}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                </>
              )}
            </CardContent>
          </Card>
        )
      })() : null}
    </div>
  )
}

/* ---------- Skripsi ---------- */
export function SkripsiView({ data }: { data: unknown }) {
  const { body } = unwrap(data)
  if (!isObj(body)) return <DataView data={data} />
  if (!Number(body.is_skripsi)) {
    return (
      <EmptyState
        title="Belum terdaftar skripsi"
        hint={str(body.message, '')}
        icon={GraduationCapIcon}
      />
    )
  }
  return (
    <div className="flex flex-col gap-4">
      <div>
        <h3 className="text-lg font-semibold">Informasi Skripsi</h3>
        <p className="text-sm text-muted-foreground">Status dan detail tugas akhir</p>
      </div>
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <GraduationCapIcon className="size-5" />
            Detail Skripsi
          </CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <Field k="judul" v={str(body.judul)} />
          <Field k="topik" v={str(body.topik)} />
          <Field k="dosen_pembimbing" v={str(body.nama_dsn)} />
        </CardContent>
      </Card>
    </div>
  )
}

/* ---------- Permohonan surat ---------- */
export function PermohonanSuratView({ data, token }: { data: unknown; token?: string }) {
  const { body } = unwrap(data)
  const baseObj = isObj(body) ? body : {}
  const rows = asArray(baseObj.data)
  const [historyRows, setHistoryRows] = useState<AnyObj[]>([])
  const [loadingHist, setLoadingHist] = useState(Boolean(token))

  useEffect(() => {
    if (!token) return
    let alive = true
    setLoadingHist(true)
    Promise.allSettled([
      getJson<{ data?: AnyObj[] }>('/permohonan-aktif', token),
      getJson<{ data?: AnyObj[] }>('/permohonan-cuti', token),
      getJson<{ data?: AnyObj[] }>('/permohonan-tunjangan', token),
    ])
      .then((results) => {
        if (!alive) return
        const merged: AnyObj[] = []
        for (const r of results) {
          if (r.status === 'fulfilled') {
            merged.push(...asArray(r.value?.data))
          }
        }
        setHistoryRows(merged)
      })
      .finally(() => alive && setLoadingHist(false))
    return () => {
      alive = false
    }
  }, [token])

  const allSurat = historyRows.length > 0 ? historyRows : rows

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-lg font-semibold">Permohonan Surat</h3>
          <p className="text-sm text-muted-foreground">
            Riwayat pengajuan surat keterangan aktif, cuti, dan tunjangan
          </p>
        </div>
        {isObj(body) && (
          <div className="flex flex-wrap gap-2">
            <StatusBadge ok={Boolean(baseObj.valid_cuti)}>Pengajuan Cuti</StatusBadge>
            <StatusBadge ok={Boolean(baseObj.periode_cuti)}>Periode Pengajuan</StatusBadge>
          </div>
        )}
      </div>

      {loadingHist ? (
        <Card>
          <CardContent className="flex flex-col gap-3 pt-6">
            {[1, 2, 3].map((i) => (
              <div
                key={i}
                className="flex items-center justify-between gap-4 border-b pb-3 last:border-b-0 last:pb-0"
              >
                <div className="flex flex-col gap-1.5">
                  <Skeleton className="h-4 w-36" />
                  <Skeleton className="h-3 w-48" />
                </div>
                <Skeleton className="h-8 w-24 rounded-md" />
              </div>
            ))}
          </CardContent>
        </Card>
      ) : allSurat.length === 0 ? (
        <EmptyState title="Belum ada riwayat permohonan surat" icon={FileTextIcon} />
      ) : (
        <Card className="py-3 md:py-6">
          <CardContent className="px-3 md:px-6">
            {/* Mobile stacked cards */}
            <div className="flex flex-col gap-3 md:hidden">
              {allSurat.map((s, idx) => {
                const id = str(s.id, '')
                const letterType = str(s.jenis_surat, 'aktif')
                const validated = Number(s.status_validasi ?? 0) === 1
                return (
                  <div key={id || idx} className="flex flex-col gap-2 rounded-lg border p-3.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <p className="font-medium capitalize leading-snug break-words">
                          {str(s.jenis_surat, 'Surat')}
                        </p>
                        <p className="text-xs break-all text-muted-foreground">{str(s.no_surat)}</p>
                        <p className="text-xs text-muted-foreground">{str(s.tgl_surat)}</p>
                      </div>
                      <div className="shrink-0">
                        <StatusBadge ok={validated}>
                          {str(s.status, validated ? 'Tervalidasi' : 'Menunggu')}
                        </StatusBadge>
                      </div>
                    </div>
                    {token && id && validated && (
                      <PdfDownloadButton
                        path={`/surat-pdf?id=${encodeURIComponent(id)}&letter_type=${encodeURIComponent(letterType)}`}
                        filename={`surat-${letterType}-${id}.pdf`}
                        label="Unduh PDF"
                        token={token}
                      />
                    )}
                  </div>
                )
              })}
            </div>

            <div className="hidden md:block">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Jenis</TableHead>
                  <TableHead>No. Surat</TableHead>
                  <TableHead>Tanggal</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Aksi</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {allSurat.map((s, idx) => {
                  const id = str(s.id, '')
                  const letterType = str(s.jenis_surat, 'aktif')
                  const validated = Number(s.status_validasi ?? 0) === 1
                  return (
                    <TableRow key={id || idx}>
                      <TableCell className="font-medium capitalize">
                        {str(s.jenis_surat, 'Surat')}
                      </TableCell>
                      <TableCell className="text-xs text-muted-foreground">
                        {str(s.no_surat)}
                      </TableCell>
                      <TableCell className="text-xs text-muted-foreground">
                        {str(s.tgl_surat)}
                      </TableCell>
                      <TableCell>
                        <StatusBadge ok={validated}>
                          {str(s.status, validated ? 'Tervalidasi' : 'Menunggu')}
                        </StatusBadge>
                      </TableCell>
                      <TableCell className="text-right">
                        {token && id && validated ? (
                          <PdfDownloadButton
                            path={`/surat-pdf?id=${encodeURIComponent(id)}&letter_type=${encodeURIComponent(letterType)}`}
                            filename={`surat-${letterType}-${id}.pdf`}
                            label="Unduh PDF"
                            token={token}
                          />
                        ) : (
                          <span className="text-xs text-muted-foreground">—</span>
                        )}
                      </TableCell>
                    </TableRow>
                  )
                })}
              </TableBody>
            </Table>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  )
}
