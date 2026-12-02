import { useState } from 'react'
import { CheckCircle2, Clock, Eye, EyeOff, TrendingUp, Wallet } from 'lucide-react'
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
      <div className="grid grid-cols-1 gap-4 @xl/main:grid-cols-2 @5xl/main:grid-cols-4">
        {[1, 2, 3, 4].map((i) => (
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

  const { total_tagih, terbayar, sisa, tahun, bulan, ket, is_bayar } = summary
  const pct = total_tagih > 0 ? Math.round((terbayar / total_tagih) * 100) : 0
  const maskRupiah = (amount: number) => (hideNominal ? 'Rp ••••••••' : rupiah(amount))

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm font-medium text-muted-foreground">Ringkasan Keuangan & Studi</p>
        <Button
          variant="outline"
          size="sm"
          onClick={() => setHideNominal((h) => !h)}
          aria-label={hideNominal ? 'Tampilkan nominal' : 'Sembunyikan nominal'}
        >
          {hideNominal ? <Eye data-icon="inline-start" /> : <EyeOff data-icon="inline-start" />}
          {hideNominal ? 'Tampilkan Nominal' : 'Sembunyikan Nominal'}
        </Button>
      </div>

      <div className="grid grid-cols-1 gap-4 *:data-[slot=card]:bg-gradient-to-t *:data-[slot=card]:from-primary/5 *:data-[slot=card]:to-card @xl/main:grid-cols-2 @5xl/main:grid-cols-4">
        <Card className="@container/card">
          <CardHeader className="relative">
            <CardDescription>Total Tagihan</CardDescription>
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
            <div className="line-clamp-1 font-medium">Tagihan semester berjalan</div>
            <div className="text-muted-foreground">Total biaya wajib dibayar</div>
          </CardFooter>
        </Card>

        <Card className="@container/card">
          <CardHeader className="relative">
            <CardDescription>Terbayar</CardDescription>
            <CardTitle className="text-2xl font-semibold tabular-nums @[250px]/card:text-3xl">
              {maskRupiah(terbayar)}
            </CardTitle>
            <div className="absolute right-4 top-4">
              <Badge variant="outline">
                <CheckCircle2 />
                {pct}%
              </Badge>
            </div>
          </CardHeader>
          <CardFooter className="flex-col items-start gap-1 text-sm">
            <div className="line-clamp-1 font-medium">Pembayaran diterima</div>
            <div className="text-muted-foreground">
              {is_bayar ? 'Status: Lunas' : 'Status: Belum lunas'}
            </div>
          </CardFooter>
        </Card>

        <Card className="@container/card">
          <CardHeader className="relative">
            <CardDescription>Sisa Tagihan</CardDescription>
            <CardTitle className="text-2xl font-semibold tabular-nums @[250px]/card:text-3xl">
              {maskRupiah(sisa)}
            </CardTitle>
            <div className="absolute right-4 top-4">
              <Badge variant={sisa <= 0 ? 'secondary' : 'outline'}>
                <TrendingUp />
                {sisa <= 0 ? 'Lunas' : 'Sisa'}
              </Badge>
            </div>
          </CardHeader>
          <CardFooter className="flex-col items-start gap-1 text-sm">
            <div className="line-clamp-1 font-medium">Yang belum dibayar</div>
            <div className="text-muted-foreground">
              {sisa <= 0 ? 'Sudah lunas' : 'Segera selesaikan pembayaran'}
            </div>
          </CardFooter>
        </Card>

        <Card className="@container/card">
          <CardHeader className="relative">
            <CardDescription>Sisa Masa Studi</CardDescription>
            <CardTitle className="text-2xl font-semibold tabular-nums @[250px]/card:text-3xl">
              {tahun} th {bulan} bln
            </CardTitle>
            <div className="absolute right-4 top-4">
              <Badge variant="outline">
                <Clock />
                Waktu
              </Badge>
            </div>
          </CardHeader>
          <CardFooter className="flex-col items-start gap-1 text-sm">
            <div className="line-clamp-1 font-medium">Waktu studi tersisa</div>
            <div className="line-clamp-1 text-muted-foreground">{ket || 'Masa studi berjalan'}</div>
          </CardFooter>
        </Card>
      </div>
    </div>
  )
}
