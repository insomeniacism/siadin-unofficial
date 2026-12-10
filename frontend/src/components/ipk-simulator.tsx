import { useEffect, useMemo, useState } from 'react'
import { Calculator, Plus, RotateCcw, Trash2 } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { getJson } from '@/api'

const GRADE_WEIGHTS: Record<string, number> = {
  A: 4.0,
  AB: 3.5,
  B: 3.0,
  BC: 2.5,
  C: 2.0,
  D: 1.0,
  E: 0.0,
}

const GRADE_OPTIONS = ['A', 'AB', 'B', 'BC', 'C', 'D', 'E'] as const

type SimCourseRow = {
  id: string
  code: string
  name: string
  sks: number
  grade: string
  manual: boolean
}

function parseTranscriptBase(rows: Record<string, unknown>[]): {
  totalSks: number
  totalPoints: number
} {
  let totalSks = 0
  let totalPoints = 0

  for (const r of rows) {
    const sks = Number(r.sks ?? 0)
    if (!Number.isFinite(sks) || sks <= 0) continue

    const rawLetter = String(r.nilai ?? r.huruf ?? r.nh ?? r.grade ?? r.nm_nilai ?? '')
      .trim()
      .toUpperCase()
    if (!rawLetter || rawLetter === '-' || rawLetter === '--') continue

    if (rawLetter in GRADE_WEIGHTS) {
      totalSks += sks
      totalPoints += GRADE_WEIGHTS[rawLetter] * sks
      continue
    }

    const bobot = Number(r.bobot)
    if (Number.isFinite(bobot) && bobot >= 0 && bobot <= 4) {
      totalSks += sks
      totalPoints += bobot * sks
    }
  }

  return { totalSks, totalPoints }
}

export function IpkSimulator({
  token,
  transkripRows,
}: {
  token?: string
  transkripRows: Record<string, unknown>[]
}) {
  const [simRows, setSimRows] = useState<SimCourseRow[]>([])
  const [loadedKrs, setLoadedKrs] = useState(false)

  useEffect(() => {
    if (!token) {
      setLoadedKrs(true)
      return
    }
    let alive = true
    getJson<{ data?: { krs?: Record<string, unknown>[] } }>('/krs', token)
      .then((res) => {
        if (!alive) return
        const list = Array.isArray(res?.data?.krs) ? res.data.krs : []
        if (list.length > 0) {
          setSimRows(
            list.map((item, idx) => ({
              id: `krs-${String(item.kdmk ?? idx)}-${idx}`,
              code: String(item.kdmk ?? ''),
              name: String(item.nmmk ?? 'Mata Kuliah'),
              sks: Math.max(1, Number(item.sks ?? 2) || 2),
              grade: '',
              manual: false,
            }))
          )
        }
      })
      .catch(() => {})
      .finally(() => alive && setLoadedKrs(true))

    return () => {
      alive = false
    }
  }, [token])

  const baseStats = useMemo(() => parseTranscriptBase(transkripRows), [transkripRows])

  const simStats = useMemo(() => {
    let simSks = 0
    let simPoints = 0
    let activeCount = 0

    for (const row of simRows) {
      const weight = GRADE_WEIGHTS[row.grade]
      if (weight === undefined) continue
      const sks = Number(row.sks)
      if (!Number.isFinite(sks) || sks <= 0) continue
      simSks += sks
      simPoints += weight * sks
      activeCount++
    }

    return { simSks, simPoints, activeCount }
  }, [simRows])

  const hasActualIpk = baseStats.totalSks > 0
  const actualIpkNum = hasActualIpk ? baseStats.totalPoints / baseStats.totalSks : null
  const actualIpkDisplay = actualIpkNum !== null ? actualIpkNum.toFixed(2) : '--'

  const hasSimulation = simStats.activeCount > 0 && simStats.simSks > 0
  const projectedIpkNum = hasSimulation
    ? (baseStats.totalPoints + simStats.simPoints) / (baseStats.totalSks + simStats.simSks)
    : null
  const projectedIpkDisplay = projectedIpkNum !== null ? projectedIpkNum.toFixed(2) : '--'

  const delta =
    actualIpkNum !== null && projectedIpkNum !== null ? projectedIpkNum - actualIpkNum : null

  function updateRow(id: string, patch: Partial<SimCourseRow>) {
    setSimRows((prev) => prev.map((r) => (r.id === id ? { ...r, ...patch } : r)))
  }

  function addManualCourse() {
    setSimRows((prev) => [
      ...prev,
      {
        id: `manual-${Date.now()}-${prev.length}`,
        code: 'SIM',
        name: `Mata Kuliah Tambahan ${prev.filter((r) => r.manual).length + 1}`,
        sks: 3,
        grade: '',
        manual: true,
      },
    ])
  }

  function removeRow(id: string) {
    setSimRows((prev) => prev.filter((r) => r.id !== id))
  }

  function resetSimulation() {
    setSimRows((prev) => prev.filter((r) => !r.manual).map((r) => ({ ...r, grade: '' })))
  }

  const renderSksInput = (row: SimCourseRow, widthClassName = 'mx-auto w-16') => (
    <Input
      type="number"
      inputMode="numeric"
      min={1}
      max={12}
      value={row.sks}
      onChange={(e) =>
        updateRow(row.id, {
          sks: Math.max(1, Math.min(12, Number(e.target.value) || 1)),
        })
      }
      aria-label="SKS"
      className={`h-8 text-center tabular-nums ${widthClassName}`}
    />
  )

  const renderGradeSelect = (row: SimCourseRow, triggerClassName = 'w-36') => (
    <Select
      value={row.grade || 'none'}
      onValueChange={(val) => updateRow(row.id, { grade: val === 'none' ? '' : val })}
    >
      <SelectTrigger size="sm" className={triggerClassName}>
        <SelectValue placeholder="Pilih nilai" />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value="none">-- Pilih nilai</SelectItem>
        {GRADE_OPTIONS.map((g) => (
          <SelectItem key={g} value={g}>
            {g} ({GRADE_WEIGHTS[g].toFixed(1)})
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )

  const renderDeleteButton = (id: SimCourseRow['id']) => (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      className="size-8 text-muted-foreground hover:text-destructive"
      onClick={() => removeRow(id)}
      aria-label="Hapus baris"
    >
      <Trash2 className="size-4" />
    </Button>
  )

  return (
    <Card>
      <CardHeader className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div className="flex flex-col gap-1">
          <CardTitle className="flex items-center gap-2 text-base">
            <Calculator className="size-4 text-primary" />
            Simulasi &amp; Proyeksi IPK
          </CardTitle>
          <CardDescription>
            Pilih target nilai pada mata kuliah KRS aktif atau tambahkan mata kuliah untuk melihat
            proyeksi IPK.
          </CardDescription>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" size="sm" variant="outline" onClick={addManualCourse}>
            <Plus data-icon="inline-start" />
            Tambah Mata Kuliah
          </Button>
          {(hasSimulation || simRows.some((r) => r.manual)) && (
            <Button type="button" size="sm" variant="ghost" onClick={resetSimulation}>
              <RotateCcw data-icon="inline-start" />
              Reset Simulasi
            </Button>
          )}
        </div>
      </CardHeader>

      <CardContent className="flex flex-col gap-5">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div className="rounded-lg border bg-muted/30 p-3.5">
            <p className="text-xs text-muted-foreground">IPK Saat Ini (Transkrip)</p>
            <p className="mt-1 text-2xl font-bold tabular-nums">{actualIpkDisplay}</p>
            <p className="mt-0.5 text-xs text-muted-foreground">
              {hasActualIpk ? `${baseStats.totalSks} SKS lulus tercatat` : 'Belum ada nilai transkrip'}
            </p>
          </div>

          <div className="rounded-lg border bg-primary/5 p-3.5">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs text-muted-foreground">Proyeksi IPK Simulasi</p>
              {delta !== null && (
                <Badge variant={delta >= 0 ? 'secondary' : 'destructive'} className="tabular-nums">
                  {delta >= 0 ? `+${delta.toFixed(2)}` : delta.toFixed(2)}
                </Badge>
              )}
            </div>
            <p className="mt-1 text-2xl font-bold text-primary tabular-nums">
              {projectedIpkDisplay}
            </p>
            <p className="mt-0.5 text-xs text-muted-foreground">
              {hasSimulation
                ? `${simStats.activeCount} matkul (${simStats.simSks} SKS) disimulasikan`
                : 'Belum menjalankan simulasi'}
            </p>
          </div>

          <div className="rounded-lg border bg-muted/30 p-3.5">
            <p className="text-xs text-muted-foreground">Total SKS Kumulatif</p>
            <p className="mt-1 text-2xl font-bold tabular-nums">
              {hasActualIpk || hasSimulation ? baseStats.totalSks + simStats.simSks : '--'}
            </p>
            <p className="mt-0.5 text-xs text-muted-foreground">
              {hasSimulation
                ? `Dasar ${baseStats.totalSks} + Simulasi ${simStats.simSks} SKS`
                : 'Menunggu target nilai simulasi'}
            </p>
          </div>
        </div>

        {simRows.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-2 rounded-lg border border-dashed py-8 text-center">
            <p className="text-sm font-medium">
              {loadedKrs
                ? 'Belum ada daftar mata kuliah untuk disimulasikan'
                : 'Memuat mata kuliah KRS aktif...'}
            </p>
            <p className="text-xs text-muted-foreground">
              Klik tombol Tambah Mata Kuliah di atas untuk mulai simulasi IPK.
            </p>
          </div>
        ) : (
          <>
          {/* Mobile stacked cards */}
          <div className="flex flex-col gap-3 md:hidden">
            {simRows.map((row) => (
              <div key={row.id} className="flex flex-col gap-2.5 rounded-lg border p-3">
                <div className="flex items-start gap-2">
                  <div className="min-w-0 flex-1">
                    {row.manual ? (
                      <Input
                        value={row.name}
                        onChange={(e) => updateRow(row.id, { name: e.target.value })}
                        placeholder="Nama mata kuliah..."
                        className="h-8"
                      />
                    ) : (
                      <>
                        <p className="text-sm font-medium leading-snug break-words">{row.name}</p>
                        {row.code && <p className="text-xs text-muted-foreground">{row.code}</p>}
                      </>
                    )}
                  </div>
                  {row.manual && renderDeleteButton(row.id)}
                </div>
                <div className="grid grid-cols-[4rem_minmax(0,1fr)] gap-2">
                  <div className="flex flex-col gap-1">
                    <span className="text-[11px] text-muted-foreground">SKS</span>
                    {renderSksInput(row, 'w-full')}
                  </div>
                  <div className="flex min-w-0 flex-col gap-1">
                    <span className="text-[11px] text-muted-foreground">Target Nilai</span>
                    {renderGradeSelect(row, 'w-full')}
                  </div>
                </div>
              </div>
            ))}
          </div>

          <div className="hidden md:block">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Mata Kuliah</TableHead>
                <TableHead className="w-24 text-center">SKS</TableHead>
                <TableHead className="w-40">Target Nilai</TableHead>
                <TableHead className="w-14 text-right" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {simRows.map((row) => (
                <TableRow key={row.id}>
                  <TableCell>
                    {row.manual ? (
                      <Input
                        value={row.name}
                        onChange={(e) => updateRow(row.id, { name: e.target.value })}
                        placeholder="Nama mata kuliah..."
                        className="h-8"
                      />
                    ) : (
                      <div className="flex flex-col gap-0.5">
                        <span className="font-medium">{row.name}</span>
                        {row.code && (
                          <span className="text-xs text-muted-foreground">{row.code}</span>
                        )}
                      </div>
                    )}
                  </TableCell>
                  <TableCell className="text-center">
                    {renderSksInput(row)}
                  </TableCell>
                  <TableCell>
                    {renderGradeSelect(row)}
                  </TableCell>
                  <TableCell className="text-right">
                    {row.manual && renderDeleteButton(row.id)}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          </div>
          </>
        )}
      </CardContent>
    </Card>
  )
}
