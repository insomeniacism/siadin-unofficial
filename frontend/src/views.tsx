import type { ReactNode } from 'react'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { DataView } from '@/components/DataView'
import { rupiah, tanggal, label, photoUrl } from '@/lib/format'
import {
  UserIcon,
  CalendarIcon,
  MapPinIcon,
  PhoneIcon,
  MailIcon,
  UsersIcon,
  FileTextIcon,
  CheckCircleIcon,
  XCircleIcon,
  AlertCircleIcon,
  InboxIcon,
  BanknoteIcon,
  CreditCardIcon,
  GraduationCapIcon,
} from 'lucide-react'

type AnyObj = Record<string, unknown>

function unwrap(data: unknown): { body: unknown; code?: number } {
  if (data && typeof data === 'object' && !Array.isArray(data) && 'data' in data) {
    const o = data as AnyObj
    return { body: o.data, code: typeof o.code === 'number' ? o.code : undefined }
  }
  return { body: data }
}

export function EmptyState({ title, hint, icon: Icon = InboxIcon }: { title: string; hint?: string; icon?: typeof InboxIcon }) {
  return (
    <Card className="border-dashed">
      <CardContent className="flex flex-col items-center justify-center gap-2 py-12 text-center">
        <div className="rounded-full bg-muted p-3">
          <Icon className="size-6 text-muted-foreground" />
        </div>
        <div>
          <p className="font-medium">{title}</p>
          {hint && <p className="text-sm text-muted-foreground">{hint}</p>}
        </div>
      </CardContent>
    </Card>
  )
}

function Badge({ ok, children }: { ok: boolean | number; children: ReactNode }) {
  const isTrue = Boolean(ok)
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium ${
        isTrue
          ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400'
          : 'bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400'
      }`}
    >
      {isTrue ? <CheckCircleIcon className="size-3" /> : <XCircleIcon className="size-3" />}
      {children}
    </span>
  )
}

function Field({ k, v, icon: Icon }: { k: string; v: ReactNode; icon?: typeof UserIcon }) {
  return (
    <div className="space-y-1">
      <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">{label(k)}</p>
      <div className="flex items-center gap-2">
        {Icon && <Icon className="size-4 text-muted-foreground" />}
        <p className="text-sm font-medium">{v === null || v === undefined || v === '' ? '—' : v}</p>
      </div>
    </div>
  )
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="space-y-3">
      <h3 className="flex items-center gap-2 text-sm font-semibold">
        <span className="h-px flex-1 bg-border" />
        {title}
        <span className="h-px flex-1 bg-border" />
      </h3>
      {children}
    </div>
  )
}

function isObj(v: unknown): v is AnyObj {
  return typeof v === 'object' && v !== null && !Array.isArray(v)
}

/* ---------- Profil ---------- */
export function ProfileView({ data }: { data: unknown }) {
  const { body } = unwrap(data)
  if (!isObj(body)) return <DataView data={data} />
  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 md:flex-row md:items-center">
        <div className="flex items-center gap-4">
          {body.foto ? (
            <img
              src={photoUrl(String(body.foto))}
              alt=""
              className="size-20 rounded-full border-2 border-primary object-cover ring-4 ring-muted"
            />
          ) : (
            <div className="flex size-20 items-center justify-center rounded-full bg-primary text-2xl font-semibold text-primary-foreground ring-4 ring-muted">
              {(String(body.nama ?? '') || 'M').charAt(0)}
            </div>
          )}
          <div>
            <h2 className="text-2xl font-bold">{String(body.nama ?? '')}</h2>
            <p className="text-muted-foreground">NIM {String(body.nim ?? '')}</p>
          </div>
        </div>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Data Pribadi</CardTitle>
          <CardDescription>Informasi akademik dan data diri</CardDescription>
        </CardHeader>
        <CardContent className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <Field k="nim" v={String(body.nim ?? '')} icon={UserIcon} />
          <Field k="nama" v={String(body.nama ?? '')} icon={UserIcon} />
          <Field k="email_mhs" v={String(body.email_mhs ?? '')} icon={MailIcon} />
          <Field k="jenis_kelamin" v={body.sex === 'P' ? 'Perempuan' : body.sex === 'L' ? 'Laki-laki' : '—'} icon={UsersIcon} />
          <Field k="tempat_lahir" v={String(body.tmp_lahir ?? '')} icon={MapPinIcon} />
          <Field k="tanggal_lahir" v={tanggal(String(body.tgl_lahir ?? ''))} icon={CalendarIcon} />
          <Field k="agama" v={String(body.agama ?? '')} icon={UsersIcon} />
          <Field k="gol_darah" v={String(body.gol_darah ?? '')} icon={AlertCircleIcon} />
          <Field k="warga_negara" v={String(body.warga_negara ?? '')} icon={UsersIcon} />
          <Field k="status_pernikahan" v={String(body.marital ?? '')} icon={UsersIcon} />
          <Field k="status_akademik" v={String(body.akdm_stat ?? '')} icon={FileTextIcon} />
          <div className="space-y-1">
            <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">Status Bayar</p>
            <Badge ok={Number(body.is_bayar)}>{Number(body.is_bayar) ? 'Lunas' : 'Belum'}</Badge>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Alamat</CardTitle>
          <CardDescription>Informasi alamat asal dan tinggal</CardDescription>
        </CardHeader>
        <CardContent className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-2">
          <Field k="alamat_asal" v={String(body.alamat_asal ?? '')} icon={MapPinIcon} />
          <Field k="kecamatan_asal" v={String(body.nm_kecamatan ?? body.kecamatan ?? '')} icon={MapPinIcon} />
          <Field k="kodepos_asal" v={String(body.kodepos_asal ?? '')} icon={MapPinIcon} />
          <Field k="telp_asal" v={String(body.telp_asal ?? '')} icon={PhoneIcon} />
          <Field k="alamat_smg" v={String(body.alamat_smg ?? '')} icon={MapPinIcon} />
          <Field k="kodepos_smg" v={String(body.kodepos_smg ?? '')} icon={MapPinIcon} />
          <Field k="telp_smg" v={String(body.telp_smg ?? '')} icon={PhoneIcon} />
          <Field k="hp_mhs" v={String(body.hp_mhs ?? '')} icon={PhoneIcon} />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Orang Tua / Wali</CardTitle>
          <CardDescription>Data orang tua atau wali</CardDescription>
        </CardHeader>
        <CardContent className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-2">
          <Field k="nm_ayah" v={String(body.nm_ayah ?? '')} icon={UsersIcon} />
          <Field k="tgllahir_ayah" v={tanggal(String(body.tgllahir_ayah ?? ''))} icon={CalendarIcon} />
          <Field k="nm_ibu_kandung" v={String(body.nm_ibu_kandung ?? '')} icon={UsersIcon} />
          <Field k="tgllahir_ibu" v={tanggal(String(body.tgllahir_ibu ?? ''))} icon={CalendarIcon} />
          <Field k="nm_wali" v={body.nm_wali ? String(body.nm_wali) : '—'} icon={UsersIcon} />
          <Field k="alamat_ortu" v={String(body.alamat_ortu ?? '')} icon={MapPinIcon} />
          <Field k="telp_ortu" v={String(body.telp_ortu ?? '')} icon={PhoneIcon} />
        </CardContent>
      </Card>
    </div>
  )
}

/* ---------- Sisa masa studi ---------- */
export function SisaMasaStudiView({ data }: { data: unknown }) {
  const { body } = unwrap(data)
  if (!isObj(body)) return <DataView data={data} />
  const parts = [
    { n: Number(body.tahun), l: 'Tahun' },
    { n: Number(body.bulan), l: 'Bulan' },
    { n: Number(body.hari), l: 'Hari' },
  ]
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h3 className="text-lg font-semibold">Sisa Masa Studi</h3>
          <p className="text-sm text-muted-foreground">Waktu tersisa untuk menyelesaikan studi</p>
        </div>
        <div className="rounded-full bg-primary/10 px-3 py-1 text-sm font-medium text-primary">
          {String(body.ket ?? '')}
        </div>
      </div>
      <div className="grid gap-4 sm:grid-cols-3">
        {parts.map((p) => (
          <Card key={p.l}>
            <CardContent className="flex flex-col items-center justify-center py-6 text-center">
              <p className="text-4xl font-bold">{p.n}</p>
              <p className="text-sm font-medium text-muted-foreground">{p.l}</p>
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  )
}

/* ---------- KRS ---------- */
export function KrsView({ data }: { data: unknown }) {
  const { body } = unwrap(data)
  if (!isObj(body)) return <DataView data={data} />
  const rows = Array.isArray(body.krs) ? body.krs : []
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <Badge ok={Number(body.is_verif)}>KRS Terverifikasi</Badge>
        <Badge ok={Number(body.is_have_krs)}>KRS Terisi</Badge>
        <span className="rounded-full bg-muted px-3 py-1 text-sm font-medium">
          TA {String(body.ta ?? '')}
        </span>
      </div>
      {rows.length === 0 ? (
        <EmptyState
          title="Belum ada mata kuliah di KRS"
          hint={`Periode ${String(body.ta ?? '')}`}
          icon={FileTextIcon}
        />
      ) : (
        <DataView data={rows} />
      )}
    </div>
  )
}

/* ---------- KHS (fill = dokumen HTML dari API) ---------- */
export function KhsView({ data }: { data: unknown }) {
  const { body } = unwrap(data)
  if (!isObj(body)) return <DataView data={data} />
  if (typeof body.fill !== 'string' || !body.fill.trim()) {
    return (
      <EmptyState
        title="KHS belum tersedia"
        hint={String(body.title ?? '')}
        icon={FileTextIcon}
      />
    )
  }
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h3 className="text-lg font-semibold">{String(body.title ?? 'Kartu Hasil Studi')}</h3>
          <p className="text-sm text-muted-foreground">Rekam jejak nilai akademik</p>
        </div>
        <Badge ok={Number(body.is_bayar)}>{Number(body.is_bayar) ? 'Lunas' : 'Belum Lunas'}</Badge>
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

/* ---------- Jadwal UTS / UAS ---------- */
export function JadwalUjianView({ data, kind }: { data: unknown; kind: 'uts' | 'uas' }) {
  const { body } = unwrap(data)
  if (!isObj(body)) return <DataView data={data} />
  const key = kind === 'uts' ? 'jadwal_uts' : 'jadwal_uas'
  const periode = kind === 'uts' ? 'periode_uts' : 'periode_uas'
  const rows = Array.isArray(body[key]) ? body[key] : []
  const title = kind === 'uts' ? 'Jadwal Ujian Tengah Semester' : 'Jadwal Ujian Akhir Semester'
  
  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-2 md:flex-row md:items-center md:justify-between">
        <div>
          <h3 className="text-lg font-semibold">{title}</h3>
          <p className="text-sm text-muted-foreground">Jadwal ujian yang akan datang</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Badge ok={Number(body.is_bayar)}>Pembayaran</Badge>
          <Badge ok={Number(body.is_krs_verified)}>KRS Terverifikasi</Badge>
          <Badge ok={Number(body[periode])}>Periode Ujian</Badge>
        </div>
      </div>
      {rows.length === 0 ? (
        <EmptyState
          title={`Jadwal ${kind.toUpperCase()} belum tersedia`}
          hint="Akan muncul saat jadwal diterbitkan"
          icon={CalendarIcon}
        />
      ) : (
        <DataView data={rows} />
      )}
    </div>
  )
}

/* ---------- Tagihan ---------- */
const KOMPONEN = [
  ['GDG', 'Gedung'], ['SPP', 'SPP'], ['POLI', 'Poliklinik'],
  ['SKS', 'SKS'], ['MOD', 'Modul'], ['BK', 'BKK'],
] as const

export function TagihanView({ data }: { data: unknown }) {
  const { body } = unwrap(data)
  if (!isObj(body)) return <DataView data={data} />
  const num = (v: unknown) => Number(v ?? 0)
  const totalTagihan = num(body.total_tagih)
  const terbayar = num(body.terbayar)
  const sisa = num(body.sisa)
  const progressPercent = totalTagihan > 0 ? Math.round((terbayar / totalTagihan) * 100) : 0
  
  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-2 md:flex-row md:items-center md:justify-between">
        <div>
          <h3 className="text-lg font-semibold">Tagihan Pembayaran</h3>
          <p className="text-sm text-muted-foreground">
            TA {String(body.tahun_ajaran ?? '')} {body.via ? `via ${String(body.via)}` : ''}
          </p>
        </div>
        <Badge ok={num(body.status_code) === 1}>{String(body.status_pembayaran ?? '')}</Badge>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="flex items-center gap-2">
              <BanknoteIcon className="size-4" />
              Total Tagihan
            </CardDescription>
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-bold">{rupiah(totalTagihan)}</p>
          </CardContent>
        </Card>
        <Card className="border-emerald-200 bg-emerald-50/50 dark:border-emerald-900/50 dark:bg-emerald-900/10">
          <CardHeader className="pb-2">
            <CardDescription className="flex items-center gap-2 text-emerald-700 dark:text-emerald-400">
              <CheckCircleIcon className="size-4" />
              Terbayar
            </CardDescription>
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-bold text-emerald-700 dark:text-emerald-400">{rupiah(terbayar)}</p>
          </CardContent>
        </Card>
        <Card className="border-red-200 bg-red-50/50 dark:border-red-900/50 dark:bg-red-900/10">
          <CardHeader className="pb-2">
            <CardDescription className="flex items-center gap-2 text-red-700 dark:text-red-400">
              <XCircleIcon className="size-4" />
              Sisa Tagihan
            </CardDescription>
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-bold text-red-700 dark:text-red-400">{rupiah(sisa)}</p>
          </CardContent>
        </Card>
      </div>

      {totalTagihan > 0 && (
        <Card>
          <CardContent className="py-4">
            <div className="mb-2 flex items-center justify-between text-sm">
              <span className="font-medium">Progress Pembayaran</span>
              <span className="text-muted-foreground">{progressPercent}%</span>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
              <div
                className="h-full rounded-full bg-emerald-500 transition-all duration-500"
                style={{ width: `${progressPercent}%` }}
              />
            </div>
          </CardContent>
        </Card>
      )}

      <Section title="Rincian Komponen Biaya">
        <Card>
          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-muted/50">
                  <tr>
                    <th className="px-4 py-3 text-left font-medium">Komponen</th>
                    <th className="px-4 py-3 text-right font-medium">Semester Ini</th>
                    <th className="px-4 py-3 text-right font-medium">Tunggakan</th>
                  </tr>
                </thead>
                <tbody>
                  {KOMPONEN.map(([code, name]) => {
                    const now = num(body[`${code}_sekarang`])
                    const lalu = num(body[`${code}_lalu`])
                    if (now === 0 && lalu === 0) return null
                    return (
                      <tr key={code} className="border-t">
                        <td className="px-4 py-3">{name}</td>
                        <td className="px-4 py-3 text-right">{rupiah(now)}</td>
                        <td className={`px-4 py-3 text-right ${lalu > 0 ? 'font-medium text-red-600' : ''}`}>
                          {rupiah(lalu)}
                        </td>
                      </tr>
                    )
                  })}
                  <tr className="border-t bg-muted/50 font-semibold">
                    <td className="px-4 py-3">Total Wajib</td>
                    <td className="px-4 py-3 text-right">{rupiah(num(body.tot_wajib))}</td>
                    <td className="px-4 py-3 text-right">{rupiah(num(body.tot_kurang))}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
      </Section>

      {body.informasi ? (
        <Card className="border-amber-200 bg-amber-50/50 dark:border-amber-900/50 dark:bg-amber-900/10">
          <CardContent className="flex items-start gap-3 py-4">
            <AlertCircleIcon className="mt-0.5 size-5 text-amber-600 dark:text-amber-400" />
            <p className="text-sm text-amber-700 dark:text-amber-300">{String(body.informasi)}</p>
          </CardContent>
        </Card>
      ) : null}
    </div>
  )
}

/* ---------- Info pembayaran (virtual account) ---------- */
export function InfoPembayaranView({ data }: { data: unknown }) {
  const { body } = unwrap(data)
  if (!isObj(body)) return <DataView data={data} />
  const metode = Array.isArray(body.metode_bayar) ? body.metode_bayar : []
  return (
    <div className="space-y-4">
      <div>
        <h3 className="text-lg font-semibold">Informasi Pembayaran</h3>
        <p className="text-sm text-muted-foreground">Virtual account untuk pembayaran</p>
      </div>
      {metode.length === 0 ? (
        <EmptyState title="Belum ada metode pembayaran aktif" icon={CreditCardIcon} />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {(metode as AnyObj[]).map((m, i) => (
            <Card key={i} className="overflow-hidden">
              <div className="bg-gradient-to-r from-primary/10 to-primary/5 px-4 py-3">
                <div className="flex items-center gap-2">
                  <div className="rounded-lg bg-background p-1.5">
                    <CreditCardIcon className="size-5 text-primary" />
                  </div>
                  <CardTitle className="text-base">{String(m.nama_bank ?? 'Bank')}</CardTitle>
                </div>
              </div>
              <CardContent className="space-y-3 pt-4">
                <div>
                  <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">Nomor Virtual Account</p>
                  <p className="font-mono text-xl font-semibold tracking-wide">{String(m.va ?? '')}</p>
                </div>
                <div>
                  <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">Atas Nama</p>
                  <p className="text-sm font-medium">{String(m.atas_nama ?? '')}</p>
                </div>
                <Badge ok={m.auto_validasi === 'Y'}>
                  {m.auto_validasi === 'Y' ? 'Validasi Otomatis' : 'Validasi Manual'}
                </Badge>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
      {body.catatan ? (
        <Card className="border-blue-200 bg-blue-50/50 dark:border-blue-900/50 dark:bg-blue-900/10">
          <CardContent className="flex items-start gap-3 py-4">
            <AlertCircleIcon className="mt-0.5 size-5 text-blue-600 dark:text-blue-400" />
            <p className="text-sm text-blue-700 dark:text-blue-300">{String(body.catatan)}</p>
          </CardContent>
        </Card>
      ) : null}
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
        hint={String(body.message ?? '')}
        icon={GraduationCapIcon}
      />
    )
  }
  return (
    <div className="space-y-4">
      <div>
        <h3 className="text-lg font-semibold">Informasi Skripsi</h3>
        <p className="text-sm text-muted-foreground">Status dan detail tugas akhir</p>
      </div>
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <GraduationCapIcon className="size-5" />
            Judul Skripsi
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-1">
            <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">Judul</p>
            <p className="text-sm font-medium">{String(body.judul ?? '—')}</p>
          </div>
          <div className="space-y-1">
            <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">Topik</p>
            <p className="text-sm">{String(body.topik ?? '—')}</p>
          </div>
          <div className="space-y-1">
            <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">Dosen Pembimbing</p>
            <p className="text-sm font-medium">{String(body.nama_dsn ?? '—')}</p>
          </div>
        </CardContent>
      </Card>
    </div>
  )
}

/* ---------- Permohonan surat ---------- */
export function PermohonanSuratView({ data }: { data: unknown }) {
  const { body } = unwrap(data)
  if (!isObj(body)) return <DataView data={data} />
  const rows = Array.isArray((body as AnyObj).data) ? ((body as AnyObj).data as unknown[]) : []
  return (
    <div className="space-y-4">
      <div>
        <h3 className="text-lg font-semibold">Permohonan Surat</h3>
        <p className="text-sm text-muted-foreground">Riwayat pengajuan surat keterangan</p>
      </div>
      <div className="flex flex-wrap gap-2">
        <Badge ok={Boolean((body as AnyObj).valid_cuti)}>Pengajuan Cuti</Badge>
        <Badge ok={Boolean((body as AnyObj).periode_cuti)}>Periode Pengajuan</Badge>
      </div>
      {rows.length === 0 ? (
        <EmptyState title="Belum ada riwayat permohonan surat" icon={FileTextIcon} />
      ) : (
        <DataView data={rows} />
      )}
    </div>
  )
}
