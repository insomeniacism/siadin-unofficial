// WebMCP: mendaftarkan tool SiAdin+ ke agen AI di browser (document.modelContext)
// selama pengguna login. Daftar tool diambil dari server MCP (/api/mcp) agar satu
// sumber dengan klien MCP lain, dan dipanggil memakai sesi login yang sudah ada.
// Spesifikasi: https://developer.chrome.com/docs/ai/webmcp/imperative-api
import { API_BASE } from '@/api'

type JsonSchema = Record<string, unknown>

type McpToolDef = {
  name: string
  title?: string
  description?: string
  inputSchema?: JsonSchema
  annotations?: { readOnlyHint?: boolean }
}

type McpCallResult = {
  content?: { type: string; text?: string }[]
  isError?: boolean
}

type WebMcpTool = {
  name: string
  description: string
  inputSchema: JsonSchema
  annotations: {
    readOnlyHint: boolean
    consequentialHint: boolean
    untrustedContentHint: boolean
  }
  execute: (input: Record<string, unknown>, options?: { signal?: AbortSignal }) => Promise<string>
}

type ModelContext = {
  registerTool: (tool: WebMcpTool, options?: { signal?: AbortSignal }) => Promise<void> | void
  waitForToolsUntil?: (promise: Promise<unknown>) => void
}

function getModelContext(): ModelContext | null {
  const mc =
    (document as unknown as { modelContext?: ModelContext }).modelContext ??
    // Chrome 150–151 masih memakai navigator.modelContext.
    (navigator as unknown as { modelContext?: ModelContext }).modelContext
  return mc && typeof mc.registerTool === 'function' ? mc : null
}

let rpcId = 0

async function mcpRpc<T>(
  method: string,
  params: Record<string, unknown> | undefined,
  token: string,
  signal?: AbortSignal
): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Accept: 'application/json',
    Authorization: `Bearer ${token}`,
  }
  const kulinoToken = localStorage.getItem('kulino_token')
  if (kulinoToken) headers['X-Kulino-Token'] = kulinoToken

  const res = await fetch(`${API_BASE}/mcp`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ jsonrpc: '2.0', id: ++rpcId, method, ...(params ? { params } : {}) }),
    signal,
  })
  if (!res.ok) throw new Error(`MCP HTTP ${res.status}`)
  const body = (await res.json()) as { result?: T; error?: { message?: string } }
  if (body.error) throw new Error(body.error.message || 'MCP error')
  return body.result as T
}

/**
 * Mendaftarkan semua tool MCP SiAdin+ ke WebMCP. Mengembalikan fungsi cleanup yang
 * mencabut pendaftaran (dipanggil saat logout / token berganti). No-op bila browser
 * belum mendukung WebMCP.
 */
export function registerWebMcpTools(token: string): () => void {
  const mc = getModelContext()
  if (!mc) return () => {}

  const controller = new AbortController()

  const registration = mcpRpc<{ tools?: McpToolDef[] }>('tools/list', undefined, token, controller.signal)
    .then(({ tools = [] }) =>
      Promise.all(
        tools.map(async (def) => {
          const readOnly = def.annotations?.readOnlyHint === true
          const tool: WebMcpTool = {
            name: def.name,
            description: def.description || def.title || def.name,
            inputSchema: def.inputSchema ?? { type: 'object', properties: {} },
            annotations: {
              readOnlyHint: readOnly,
              // Aksi tulis (presensi, kirim tugas, balas forum) wajib dikonfirmasi pengguna.
              consequentialHint: !readOnly,
              // Isi pengumuman, forum, dan materi ditulis pihak lain.
              untrustedContentHint: true,
            },
            async execute(input, options) {
              const result = await mcpRpc<McpCallResult>(
                'tools/call',
                { name: def.name, arguments: input ?? {} },
                token,
                options?.signal
              )
              const text = (result.content ?? [])
                .map((c) => c.text ?? '')
                .join('\n')
              if (result.isError) throw new Error(text || 'Tool gagal dijalankan')
              return text
            },
          }
          try {
            await mc.registerTool(tool, { signal: controller.signal })
          } catch (err) {
            console.warn(`[WebMCP] gagal mendaftarkan ${def.name}:`, err)
          }
        })
      )
    )
    .catch((err) => {
      if (!controller.signal.aborted) console.warn('[WebMCP] gagal memuat daftar tool:', err)
    })

  mc.waitForToolsUntil?.(registration)

  return () => controller.abort()
}
