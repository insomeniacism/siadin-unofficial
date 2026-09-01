import { useState } from 'react'
import { Card, CardContent } from '@/components/ui/card'
import { CodeIcon, TableIcon } from 'lucide-react'

type Props = {
  data: unknown
}

type Mode = 'view' | 'json'

function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v)
}

function isPrimitive(v: unknown): boolean {
  return v === null || v === undefined || typeof v !== 'object'
}

function Primitive({ value }: { value: unknown }) {
  if (value === null || value === undefined) return <span className="text-muted-foreground">—</span>
  if (typeof value === 'boolean') return (
    <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ${
      value 
        ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400' 
        : 'bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400'
    }`}>
      {value ? 'Ya' : 'Tidak'}
    </span>
  )
  if (typeof value === 'number') return <span className="font-mono">{String(value)}</span>
  return <span>{String(value)}</span>
}

function ArrayTable({ items }: { items: unknown[] }) {
  const first = items[0]
  if (isObject(first)) {
    const cols = Array.from(
      items.reduce<Set<string>>((acc, it) => {
        if (isObject(it)) Object.keys(it).forEach((k) => acc.add(k))
        return acc
      }, new Set())
    )
    return (
      <Card>
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-muted/50">
                <tr>
                  {cols.map((c) => (
                    <th key={c} className="whitespace-nowrap px-4 py-3 text-left font-medium capitalize">
                      {c.replace(/_/g, ' ')}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {items.map((row, i) => (
                  <tr key={i} className="border-t hover:bg-muted/30">
                    {cols.map((c) => (
                      <td key={c} className="whitespace-nowrap px-4 py-3 align-top">
                        {isObject(row) ? <Primitive value={row[c]} /> : <Primitive value={row} />}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>
    )
  }
  return (
    <Card>
      <CardContent className="py-4">
        <ul className="list-disc space-y-2 pl-5 text-sm">
          {items.map((it, i) => (
            <li key={i}><Primitive value={it} /></li>
          ))}
        </ul>
      </CardContent>
    </Card>
  )
}

function ObjectView({ obj }: { obj: Record<string, unknown> }) {
  const entries = Object.entries(obj).filter(([, v]) => v !== null && v !== undefined && v !== '')
  if (entries.length === 0) return (
    <Card className="border-dashed">
      <CardContent className="py-8 text-center">
        <p className="text-sm text-muted-foreground">Tidak ada data</p>
      </CardContent>
    </Card>
  )
  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {entries.map(([k, v]) => (
        <Card key={k}>
          <CardContent className="py-4">
            <p className="mb-1 text-xs font-medium uppercase tracking-wider text-muted-foreground">
              {k.replace(/_/g, ' ')}
            </p>
            {isPrimitive(v) ? (
              <p className="text-sm font-medium"><Primitive value={v} /></p>
            ) : (
              <div className="text-sm">
                {Array.isArray(v) ? (
                  <div className="rounded-md bg-muted/50 p-2">
                    <p className="text-xs text-muted-foreground">{v.length} items</p>
                  </div>
                ) : (
                  <div className="rounded-md bg-muted/50 p-2">
                    <p className="text-xs text-muted-foreground">Object</p>
                  </div>
                )}
              </div>
            )}
          </CardContent>
        </Card>
      ))}
    </div>
  )
}

function Renderer({ data }: Props) {
  if (Array.isArray(data)) {
    if (data.length === 0) return (
      <Card className="border-dashed">
        <CardContent className="py-8 text-center">
          <p className="text-sm text-muted-foreground">Tidak ada data</p>
        </CardContent>
      </Card>
    )
    return <ArrayTable items={data} />
  }
  if (isObject(data)) return <ObjectView obj={data} />
  return (
    <Card>
      <CardContent className="py-4">
        <p className="text-sm"><Primitive value={data} /></p>
      </CardContent>
    </Card>
  )
}

export function DataView({ data }: Props) {
  const [mode, setMode] = useState<Mode>('view')
  return (
    <div className="space-y-4">
      <div className="flex justify-end">
        <div className="inline-flex rounded-lg border bg-background p-1 text-sm">
          <button
            onClick={() => setMode('view')}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 font-medium transition-colors ${
              mode === 'view' ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            <TableIcon className="size-4" />
            Tabel
          </button>
          <button
            onClick={() => setMode('json')}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 font-medium transition-colors ${
              mode === 'json' ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            <CodeIcon className="size-4" />
            JSON
          </button>
        </div>
      </div>
      {mode === 'json' ? (
        <Card>
          <CardContent className="p-0">
            <pre className="overflow-x-auto p-4 text-sm text-muted-foreground">
              {JSON.stringify(data, null, 2)}
            </pre>
          </CardContent>
        </Card>
      ) : (
        <Renderer data={data} />
      )}
    </div>
  )
}
