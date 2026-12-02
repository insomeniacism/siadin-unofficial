import { useState } from 'react'
import { CheckCircle2, Eye, EyeOff, Receipt, ShieldCheck, Wallet } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Card,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { rupiah } from '@/lib/format'

export type DashboardSummary = {
  total_tagih: number
  terbayar: number
  sisa: number
  tahun: number
  bulan: number
  hari: number
  ket: string
  is_bayar: boolean
}

export function SectionCards({
  summary,
  loading,
}: {
  summary: DashboardSummary
  loading: boolean
}) {
  const [hideNominal, setHideNominal] = useState(true)

  if (loading) {
    return (
      <div className="grid grid-cols-1 gap-4 @xl/main:grid-cols-3">
        {[1, 2, 3].map((i) => (
          <Card key={i}>
            <CardHeader>
              <Skeleton className="h-4 w-24" />
              <Skeleton className="h-8 w-36" />
            </CardHeader>
            <CardFooter className="flex-col items-start gap-1">
              <Skeleton className="h-4 w-32" />
              <Skeleton className="h-3 w-40" />
            </CardFooter>
          </Card>
        ))}
      </div>
    )
  }

  const { total_tagih, terbayar, sisa, is_bayar } = summary
  const isLunas = is_bayar || sisa <= 0
  const pct = total_tagih > 0 ? Math.round((terbayar / total_tagih) * 100) : 0
  const maskRupiah = (amount: number) => (hideNominal ? 'Rp ••••••••' : rupiah(amount))
  const toggleHide = () => setHideNominal((h) => !h)

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm font-medium text-muted-foreground">Ringkasan Keuangan</p>
        <Button
          variant="outline"
          size="sm"
          onClick={toggleHide}
          aria-label={hideNominal ? 'Tampilkan nominal' : 'Sembunyikan nominal'}
        >
          {hideNominal ? <Eye data-icon="inline-start" /> : <EyeOff data-icon="inline-start" />}
          {hideNominal ? 'Tampilkan Nominal' : 'Sembunyikan Nominal'}
        </Button>
      </div>

      <div className="grid grid-cols-1 gap-4 @xl/main:grid-cols-3">
        <Card className="@container/card">
          <CardHeader className="relative">
            <CardDescription>Status Tagihan Saat Ini</CardDescription>
            <CardTitle className="text-2xl font-semibold @[250px]/card:text-3xl">
              {isLunas ? 'Sudah Lunas' : 'Ada Tagihan'}
            </CardTitle>
            <div className="absolute right-4 top-4">
              <Badge variant={isLunas ? 'secondary' : 'destructive'}>
                <ShieldCheck />
                {isLunas ? 'Lunas' : 'Belum Lunas'}
              </Badge>
            </div>
          </CardHeader>
          <CardFooter className="flex-col items-start gap-1 text-sm">
            <div className="line-clamp-1 font-medium">
              {isLunas ? 'Tidak ada tagihan aktif' : `Sisa: ${maskRupiah(sisa)}`}
            </div>
            <div className="text-muted-foreground">
              {isLunas ? 'Kewajiban semester ini terpenuhi' : 'Segera selesaikan pembayaran'}
            </div>
          </CardFooter>
        </Card>

        <Card
          role="button"
          tabIndex={0}
          onClick={toggleHide}
          onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && toggleHide()}
          className="@container/card cursor-pointer transition-colors hover:bg-muted/30"
        >
          <CardHeader className="relative">
            <CardDescription>Total Tagihan Semester</CardDescription>
            <CardTitle className="text-2xl font-semibold tabular-nums @[250px]/card:text-3xl">
              {maskRupiah(total_tagih)}
            </CardTitle>
            <div className="absolute right-4 top-4">
              <Badge variant="outline">
                <Wallet />
                SPP
              </Badge>
            </div>
          </CardHeader>
          <CardFooter className="flex-col items-start gap-1 text-sm">
            <div className="line-clamp-1 font-medium">Total biaya wajib semester ini</div>
            <div className="text-muted-foreground">
              {hideNominal ? 'Klik kartu untuk lihat nominal' : 'Klik kartu untuk sembunyikan'}
            </div>
          </CardFooter>
        </Card>

        <Card
          role="button"
          tabIndex={0}
          onClick={toggleHide}
          onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && toggleHide()}
          className="@container/card cursor-pointer transition-colors hover:bg-muted/30"
        >
          <CardHeader className="relative">
            <CardDescription>Sudah Terbayar</CardDescription>
            <CardTitle className="text-2xl font-semibold tabular-nums @[250px]/card:text-3xl">
              {maskRupiah(terbayar)}
            </CardTitle>
            <div className="absolute right-4 top-4">
              <Badge variant="outline">
                {isLunas ? <CheckCircle2 /> : <Receipt />}
                {pct}%
              </Badge>
            </div>
          </CardHeader>
          <CardFooter className="flex-col items-start gap-1 text-sm">
            <div className="line-clamp-1 font-medium">Pembayaran yang sudah tercatat</div>
            <div className="text-muted-foreground">
              {hideNominal ? 'Klik kartu untuk lihat nominal' : 'Klik kartu untuk sembunyikan'}
            </div>
          </CardFooter>
        </Card>
      </div>
    </div>
  )
}
