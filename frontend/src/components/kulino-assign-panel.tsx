import { useEffect, useMemo, useRef, useState } from 'react'
import { toast } from 'sonner'
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Download,
  Eye,
  FileUp,
  Loader2,
  Lock,
  MessageSquare,
  Pencil,
  Send,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react'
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
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Field, FieldGroup, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { RichHtml } from '@/components/rich-html'
import { Separator } from '@/components/ui/separator'
import {
  clearApiCache,
  kulinoFetchFileBlob,
  kulinoGet,
  kulinoPost,
  kulinoSubmitAssignFiles,
} from '@/api'
import {
  buildFilenameSuggestions,
  countWords,
  getDeadlineSummary,
  parseAssignConfigs,
  sanitizeFilenameBase,
  splitFilename,
  type AssignConfigEntry,
} from '@/lib/kulino-assign-utils'
import type { KulinoContentItem } from '@/lib/kulino-utils'

export type KulinoAssignment = {
  id: number
  cmid: number
  name: string
  intro?: string
  duedate?: number
  cutoffdate?: number
  allowsubmissionsfromdate?: number
  submissiondrafts?: number
  configs?: AssignConfigEntry[]
  introattachments?: KulinoContentItem[]
}

export type KulinoAssignStatus = {
  lastattempt?: {
    submission?: {
      id?: number
      status?: string
      timecreated?: number
      timemodified?: number
      plugins?: {
        type?: string
        fileareas?: { files?: KulinoContentItem[] }[]
        editorfields?: { text?: string }[]
      }[]
    }
    canedit?: boolean
    cansubmit?: boolean
    locked?: boolean
    graded?: boolean
    gradingstatus?: string
    extensionduedate?: number
  }
  feedback?: {
    gradefordisplay?: string
  }
}

type AssignCommentItem = {
  id: number
  content?: string
  fullname?: string
  timecreated?: number
  strftimeformat?: string
}

type QueuedUploadFile = {
  id: string
  file: File
  baseName: string
  ext: string
  originalName: string
}

function formatUnix(ts?: number | null): string {
  if (!ts) return '—'
  return new Date(ts * 1000).toLocaleString('id-ID', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

function formatBytes(bytes?: number): string {
  if (!bytes) return ''
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

function stripHtmlPlain(raw?: string): string {
  if (!raw) return ''
  if (typeof DOMParser === 'undefined' || !raw.includes('<')) return raw
  const doc = new DOMParser().parseFromString(raw, 'text/html')
  return doc.body.textContent?.trim() ?? ''
}

function isPreviewableContent(item: KulinoContentItem): { pdf: boolean; img: boolean; html: boolean } {
  const mime = item.mimetype?.toLowerCase() ?? ''
  const fname = item.filename?.toLowerCase() ?? ''
  return {
    pdf: mime.includes('pdf') || fname.endsWith('.pdf'),
    img: mime.startsWith('image/'),
    html: mime.includes('html') || fname.endsWith('.html') || fname.endsWith('.htm'),
  }
}

export function KulinoAssignPanel({
  token,
  assignId,
  cmid,
  courseTitle,
  courseCode,
  assignName,
  nim,
  assignDetail,
  assignStatus,
  onRefreshStatus,
  onDownloadFile,
}: {
  token: string
  assignId: number
  cmid: number
  courseTitle: string
  courseCode?: string
  assignName: string
  nim?: string
  assignDetail: KulinoAssignment | null
  assignStatus: KulinoAssignStatus | null
  onRefreshStatus: () => Promise<void>
  onDownloadFile: (item: KulinoContentItem) => void
}) {
  const configs = useMemo(() => parseAssignConfigs(assignDetail?.configs), [assignDetail?.configs])
  const submission = assignStatus?.lastattempt?.submission
  const subStatus = submission?.status
  const submittedFiles = useMemo(
    () => submission?.plugins?.flatMap((p) => p.fileareas?.flatMap((f) => f.files ?? []) ?? []) ?? [],
    [submission?.plugins]
  )
  const submittedOnlineText = useMemo(
    () =>
      submission?.plugins
        ?.flatMap((p) => p.editorfields?.map((ef) => ef.text ?? '') ?? [])
        .filter(Boolean)
        .join('\n') ?? '',
    [submission?.plugins]
  )

  const hasSubmission =
    subStatus === 'submitted' ||
    (subStatus === 'draft' && (submittedFiles.length > 0 || Boolean(submittedOnlineText.trim()))) ||
    submittedFiles.length > 0 ||
    Boolean(submittedOnlineText.trim())

  const isLocked = Boolean(assignStatus?.lastattempt?.locked)
  const canEdit = assignStatus?.lastattempt?.canedit !== false && !isLocked
  const canFinalizeDraft = subStatus === 'draft' && assignStatus?.lastattempt?.cansubmit !== false

  const [assignMode, setAssignMode] = useState<'file' | 'text'>(() =>
    !configs.fileEnabled && configs.onlineTextEnabled ? 'text' : 'file'
  )
  const [isEditing, setIsEditing] = useState(false)
  const [queuedFiles, setQueuedFiles] = useState<QueuedUploadFile[]>([])
  const [dragOver, setDragOver] = useState(false)
  const [onlineText, setOnlineText] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [removing, setRemoving] = useState(false)
  const [finalizing, setFinalizing] = useState(false)
  const [confirmRemoveOpen, setConfirmRemoveOpen] = useState(false)
  const fileInputRef = useRef<HTMLInputElement | null>(null)

  // File preview dialog state
  const [previewOpen, setPreviewOpen] = useState(false)
  const [previewTitle, setPreviewTitle] = useState('')
  const [previewLoading, setPreviewLoading] = useState(false)
  const [previewUrl, setPreviewUrl] = useState('')
  const [previewMime, setPreviewMime] = useState('')
  const [previewHtml, setPreviewHtml] = useState('')

  // Submission comments state
  const [commentsOpen, setCommentsOpen] = useState(false)
  const [comments, setComments] = useState<AssignCommentItem[]>([])
  const [loadingComments, setLoadingComments] = useState(false)
  const [commentsUnsupported, setCommentsUnsupported] = useState(false)
  const [commentText, setCommentText] = useState('')
  const [postingComment, setPostingComment] = useState(false)

  useEffect(() => {
    setIsEditing(false)
    setQueuedFiles([])
    setOnlineText('')
    setComments([])
    setCommentsOpen(false)
    setCommentsUnsupported(false)
  }, [assignId])

  useEffect(() => {
    if (!configs.fileEnabled && configs.onlineTextEnabled) {
      setAssignMode('text')
    } else if (configs.fileEnabled && !configs.onlineTextEnabled) {
      setAssignMode('file')
    }
  }, [configs.fileEnabled, configs.onlineTextEnabled])

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl)
    }
  }, [previewUrl])

  const deadline = useMemo(
    () =>
      getDeadlineSummary({
        duedate: assignDetail?.duedate,
        extensionduedate: assignStatus?.lastattempt?.extensionduedate,
        submittedAt: submission?.timemodified,
        hasSubmission,
        status: subStatus,
      }),
    [
      assignDetail?.duedate,
      assignStatus?.lastattempt?.extensionduedate,
      submission?.timemodified,
      hasSubmission,
      subStatus,
    ]
  )

  function closePreview() {
    setPreviewOpen(false)
    if (previewUrl) {
      URL.revokeObjectURL(previewUrl)
      setPreviewUrl('')
    }
    setPreviewMime('')
    setPreviewHtml('')
  }

  async function openSubmittedPreview(item: KulinoContentItem) {
    if (!item.fileurl) return
    const kind = isPreviewableContent(item)
    if (!kind.pdf && !kind.img && !kind.html) {
      onDownloadFile(item)
      return
    }
    closePreview()
    setPreviewTitle(item.filename || 'Pratinjau Berkas')
    setPreviewOpen(true)
    setPreviewLoading(true)
    try {
      const blob = await kulinoFetchFileBlob(item.fileurl, token)
      if (kind.html) {
        setPreviewHtml(await blob.text())
        setPreviewMime('text/html')
      } else {
        setPreviewUrl(URL.createObjectURL(blob))
        setPreviewMime(kind.pdf ? 'application/pdf' : item.mimetype || 'image/*')
      }
    } catch (err) {
      toast.error((err as Error).message || 'Gagal memuat pratinjau file')
      setPreviewOpen(false)
    } finally {
      setPreviewLoading(false)
    }
  }

  function addFilesToQueue(incomingList: FileList | File[]) {
    const incoming = Array.from(incomingList)
    if (incoming.length === 0) return

    const validNext: QueuedUploadFile[] = []
    for (const f of incoming) {
      if (configs.maxSizeBytes > 0 && f.size > configs.maxSizeBytes) {
        toast.error(
          `${f.name} melebihi batas ukuran (${formatBytes(configs.maxSizeBytes)})`
        )
        continue
      }
      const { base, ext } = splitFilename(f.name)
      validNext.push({
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        file: f,
        baseName: base,
        ext,
        originalName: f.name,
      })
    }
    if (validNext.length === 0) return

    if (configs.maxFiles <= 1) {
      setQueuedFiles([validNext[0]])
      if (validNext.length > 1) {
        toast.info('Tugas ini hanya mengizinkan maksimal 1 file.')
      }
      return
    }

    setQueuedFiles((prev) => {
      const combined = [...prev, ...validNext]
      if (combined.length > configs.maxFiles) {
        toast.info(`Maksimal ${configs.maxFiles} file diperbolehkan; file berlebih diabaikan.`)
        return combined.slice(0, configs.maxFiles)
      }
      return combined
    })
  }

  function startEditing() {
    if (submittedOnlineText && (!configs.fileEnabled || !submittedFiles.length)) {
      setAssignMode('text')
      setOnlineText(stripHtmlPlain(submittedOnlineText))
    } else if (configs.fileEnabled) {
      setAssignMode('file')
      if (submittedOnlineText) setOnlineText(stripHtmlPlain(submittedOnlineText))
    } else {
      setAssignMode('text')
      setOnlineText(stripHtmlPlain(submittedOnlineText))
    }
    setIsEditing(true)
  }

  async function handleSubmit(submitFinal: boolean) {
    if (assignMode === 'text') {
      if (!onlineText.trim()) return
      setSubmitting(true)
      try {
        await kulinoPost(
          '/kulino/assign-submit-text',
          { assignid: assignId, text: onlineText.trim() },
          token
        )
        if (submitFinal && assignDetail?.submissiondrafts === 1) {
          await kulinoPost('/kulino/assign-finalize', { assignid: assignId }, token).catch(() => {})
        }
        toast.success('Jawaban teks tugas berhasil disimpan')
        setOnlineText('')
        setIsEditing(false)
        await onRefreshStatus()
      } catch (err) {
        toast.error((err as Error).message || 'Gagal menyimpan jawaban teks')
      } finally {
        setSubmitting(false)
      }
      return
    }

    if (queuedFiles.length === 0) return
    setSubmitting(true)
    try {
      const payload = queuedFiles.map((q) => ({
        file: q.file,
        filename: `${sanitizeFilenameBase(q.baseName)}${q.ext}`,
      }))
      await kulinoSubmitAssignFiles(assignId, payload, submitFinal, token)
      toast.success(
        submitFinal ? 'Tugas berhasil dikumpulkan ke Kulino' : 'Draft tugas berhasil disimpan'
      )
      setQueuedFiles([])
      setIsEditing(false)
      await onRefreshStatus()
    } catch (err) {
      toast.error((err as Error).message || 'Gagal mengirim tugas')
    } finally {
      setSubmitting(false)
    }
  }

  async function handleFinalizeDraft() {
    setFinalizing(true)
    try {
      await kulinoPost('/kulino/assign-finalize', { assignid: assignId }, token)
      toast.success('Draft berhasil difinalisasi dan dikumpulkan')
      await onRefreshStatus()
    } catch (err) {
      toast.error((err as Error).message || 'Gagal memfinalisasi draft')
    } finally {
      setFinalizing(false)
    }
  }

  async function handleRemoveSubmission() {
    setRemoving(true)
    try {
      await kulinoPost('/kulino/assign-remove', { assignid: assignId }, token)
      toast.success('Pengumpulan tugas berhasil dihapus dari Kulino')
      setConfirmRemoveOpen(false)
      setIsEditing(false)
      setQueuedFiles([])
      setOnlineText('')
      await onRefreshStatus()
    } catch (err) {
      toast.error((err as Error).message || 'Gagal menghapus pengumpulan tugas')
    } finally {
      setRemoving(false)
    }
  }

  async function loadComments(force = false) {
    if (!submission?.id || !cmid) return
    if (force) {
      clearApiCache(`kulino:${token}:/kulino/assign-comments?cmid=${cmid}&itemid=${submission.id}`)
    }
    setLoadingComments(true)
    try {
      const res = await kulinoGet<{ data?: { comments?: AssignCommentItem[] } }>(
        `/kulino/assign-comments?cmid=${cmid}&itemid=${submission.id}`,
        token
      )
      setComments(res.data?.comments ?? [])
    } catch {
      setCommentsUnsupported(true)
    } finally {
      setLoadingComments(false)
    }
  }

  async function handlePostComment(e: React.FormEvent) {
    e.preventDefault()
    if (!submission?.id || !cmid || !commentText.trim()) return
    setPostingComment(true)
    try {
      await kulinoPost(
        '/kulino/assign-comment',
        { cmid, itemid: submission.id, content: commentText.trim() },
        token
      )
      setCommentText('')
      toast.success('Komentar pengumpulan ditambahkan')
      await loadComments(true)
    } catch (err) {
      toast.error((err as Error).message || 'Gagal menambahkan komentar')
    } finally {
      setPostingComment(false)
    }
  }

  const deadlineBoxClass =
    deadline.tone === 'early'
      ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-800 dark:text-emerald-200'
      : deadline.tone === 'late' || deadline.tone === 'overdue'
        ? 'border-destructive/40 bg-destructive/10 text-destructive'
        : deadline.tone === 'urgent'
          ? 'border-amber-500/40 bg-amber-500/10 text-amber-800 dark:text-amber-200'
          : 'border-border bg-muted/40 text-foreground'

  const showForm = (!hasSubmission || isEditing) && canEdit
  const wordsCount = countWords(onlineText)

  return (
    <>
      <Card className="lg:sticky lg:top-6">
        <CardHeader className="pb-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <CardTitle className="text-base">Pengumpulan Tugas</CardTitle>
            <div className="flex flex-wrap items-center gap-1.5">
              {assignStatus?.lastattempt?.gradingstatus === 'graded' && (
                <Badge variant="secondary">Sudah Dinilai</Badge>
              )}
              <Badge
                variant={
                  subStatus === 'submitted'
                    ? 'secondary'
                    : isLocked
                      ? 'destructive'
                      : 'outline'
                }
              >
                {subStatus === 'submitted'
                  ? 'Sudah Dikumpulkan'
                  : subStatus === 'draft'
                    ? 'Draft'
                    : isLocked
                      ? 'Terkunci'
                      : 'Belum Dikumpulkan'}
              </Badge>
            </div>
          </div>
          {assignStatus?.feedback?.gradefordisplay && (
            <CardDescription>
              Nilai: {stripHtmlPlain(assignStatus.feedback.gradefordisplay)}
            </CardDescription>
          )}
        </CardHeader>

        <CardContent className="flex flex-col gap-4">
          {/* Deadline & Early/Late Timing Banner */}
          <div className={`flex items-start gap-2.5 rounded-lg border p-3 text-xs ${deadlineBoxClass}`}>
            {deadline.tone === 'early' ? (
              <CheckCircle2 className="mt-0.5 size-4 shrink-0" />
            ) : deadline.tone === 'late' || deadline.tone === 'overdue' ? (
              <AlertTriangle className="mt-0.5 size-4 shrink-0" />
            ) : (
              <Clock className="mt-0.5 size-4 shrink-0" />
            )}
            <div className="flex flex-col gap-0.5">
              <p className="font-semibold leading-snug">{deadline.headline}</p>
              <p className="opacity-85">{deadline.subtext}</p>
            </div>
          </div>

          {/* Submission Metadata */}
          <div className="grid grid-cols-2 gap-2 rounded-lg border bg-muted/25 p-3 text-xs">
            <div className="flex flex-col gap-0.5">
              <span className="text-muted-foreground">Batas Waktu</span>
              <span className="font-medium">
                {deadline.effectiveDue ? formatUnix(deadline.effectiveDue) : 'Tidak dibatasi'}
              </span>
            </div>
            <div className="flex flex-col gap-0.5">
              <span className="text-muted-foreground">Terakhir Diubah</span>
              <span className="font-medium">
                {submission?.timemodified ? formatUnix(submission.timemodified) : '—'}
              </span>
            </div>
          </div>

          {/* Currently Submitted Content */}
          {hasSubmission && (
            <div className="flex flex-col gap-2.5">
              {submittedFiles.length > 0 && (
                <div className="flex flex-col gap-1.5">
                  <p className="text-xs font-medium text-muted-foreground">
                    Berkas Terkumpul ({submittedFiles.length})
                  </p>
                  {submittedFiles.map((f, i) => {
                    const kind = isPreviewableContent(f)
                    const canPreview = Boolean(f.fileurl && (kind.pdf || kind.img || kind.html))
                    return (
                      <div
                        key={i}
                        className="flex items-center justify-between gap-2 rounded-lg border bg-background px-3 py-2 text-xs"
                      >
                        <div className="min-w-0 flex-1">
                          <p className="truncate font-medium">{f.filename || 'Berkas tugas'}</p>
                          {f.filesize ? (
                            <p className="text-[11px] text-muted-foreground">
                              {formatBytes(f.filesize)}
                            </p>
                          ) : null}
                        </div>
                        <div className="flex shrink-0 items-center gap-1">
                          {canPreview && (
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              className="h-7 px-2 text-xs"
                              onClick={() => openSubmittedPreview(f)}
                            >
                              <Eye className="mr-1 size-3.5" />
                              Lihat
                            </Button>
                          )}
                          {f.fileurl && (
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              className="h-7 px-2 text-xs"
                              onClick={() => onDownloadFile(f)}
                            >
                              <Download className="size-3.5" />
                            </Button>
                          )}
                        </div>
                      </div>
                    )
                  })}
                </div>
              )}

              {submittedOnlineText && (
                <div className="flex flex-col gap-1.5 rounded-lg border bg-muted/35 p-3">
                  <p className="text-xs font-medium text-muted-foreground">Jawaban Teks Terkumpul:</p>
                  <RichHtml html={submittedOnlineText} className="text-xs" />
                </div>
              )}

              {/* Edit / Finalize / Remove Action Row */}
              {!isEditing && (
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  {canEdit ? (
                    <>
                      <Button type="button" size="sm" variant="outline" onClick={startEditing}>
                        <Pencil data-icon="inline-start" />
                        Edit Pengumpulan
                      </Button>
                      {canFinalizeDraft && (
                        <Button
                          type="button"
                          size="sm"
                          disabled={finalizing}
                          onClick={handleFinalizeDraft}
                        >
                          {finalizing ? (
                            <Loader2 className="animate-spin" data-icon="inline-start" />
                          ) : (
                            <Send data-icon="inline-start" />
                          )}
                          Finalisasi &amp; Kirim
                        </Button>
                      )}
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        className="text-destructive hover:bg-destructive/10 hover:text-destructive"
                        onClick={() => setConfirmRemoveOpen(true)}
                      >
                        <Trash2 data-icon="inline-start" />
                        Hapus
                      </Button>
                    </>
                  ) : (
                    <div className="flex items-center gap-2 rounded-md border bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
                      <Lock className="size-3.5 shrink-0" />
                      <span>Pengumpulan sudah dikunci atau tidak dapat diubah lagi.</span>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Locked Empty State */}
          {!hasSubmission && !canEdit && (
            <div className="flex items-center gap-2 rounded-lg border bg-muted/40 p-3 text-xs text-muted-foreground">
              <Lock className="size-4 shrink-0" />
              <span>Pengumpulan tugas saat ini dikunci oleh Kulino.</span>
            </div>
          )}

          {/* Upload / Edit Form */}
          {showForm && (
            <>
              {hasSubmission && <Separator />}

              <div className="flex flex-wrap items-center justify-between gap-2">
                {(configs.fileEnabled || !configs.onlineTextEnabled) &&
                  configs.onlineTextEnabled && (
                    <div className="flex gap-2">
                      <Button
                        type="button"
                        size="sm"
                        variant={assignMode === 'file' ? 'secondary' : 'outline'}
                        onClick={() => setAssignMode('file')}
                      >
                        Upload File
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant={assignMode === 'text' ? 'secondary' : 'outline'}
                        onClick={() => setAssignMode('text')}
                      >
                        Teks Online
                      </Button>
                    </div>
                  )}
                {isEditing && (
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={() => {
                      setIsEditing(false)
                      setQueuedFiles([])
                    }}
                  >
                    Batal Edit
                  </Button>
                )}
              </div>

              {assignMode === 'file' ? (
                <FieldGroup>
                  {/* Drag & Drop Picker */}
                  <Field>
                    <div className="flex items-center justify-between gap-2">
                      <FieldLabel htmlFor="assign-file">
                        {isEditing ? 'Unggah File Pengganti' : 'Upload File Tugas'}
                      </FieldLabel>
                      <span className="text-[11px] text-muted-foreground">
                        Maks. {configs.maxFiles} file
                        {configs.maxSizeBytes > 0 ? ` · ${formatBytes(configs.maxSizeBytes)}` : ''}
                      </span>
                    </div>

                    <div
                      onDragOver={(e) => {
                        e.preventDefault()
                        setDragOver(true)
                      }}
                      onDragLeave={() => setDragOver(false)}
                      onDrop={(e) => {
                        e.preventDefault()
                        setDragOver(false)
                        if (e.dataTransfer.files) addFilesToQueue(e.dataTransfer.files)
                      }}
                      onClick={() => fileInputRef.current?.click()}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault()
                          fileInputRef.current?.click()
                        }
                      }}
                      className={`flex cursor-pointer flex-col items-center justify-center gap-1.5 rounded-xl border border-dashed px-4 py-5 text-center transition-colors ${
                        dragOver
                          ? 'border-primary bg-primary/10'
                          : 'border-border bg-muted/20 hover:border-primary/50 hover:bg-muted/40'
                      }`}
                    >
                      <FileUp className="size-5 text-primary" />
                      <p className="text-xs font-medium">
                        Klik untuk pilih file atau seret &amp; lepas ke sini
                      </p>
                      <p className="text-[11px] text-muted-foreground">
                        {configs.acceptedTypes
                          ? `Format diizinkan: ${configs.acceptedTypes}`
                          : 'PDF, DOCX, ZIP, kode program, atau gambar'}
                      </p>
                    </div>
                    <input
                      ref={fileInputRef}
                      id="assign-file"
                      type="file"
                      multiple={configs.maxFiles > 1}
                      className="sr-only"
                      onChange={(e) => {
                        if (e.target.files) addFilesToQueue(e.target.files)
                        e.target.value = ''
                      }}
                    />
                  </Field>

                  {/* Queued Files with Save As / Rename & Optional Naming Suggestions */}
                  {queuedFiles.length > 0 && (
                    <div className="flex flex-col gap-3">
                      {queuedFiles.map((q) => {
                        const suggestions = buildFilenameSuggestions({
                          originalName: q.originalName,
                          courseTitle,
                          courseCode,
                          assignName,
                          nim,
                        })
                        const finalName = `${sanitizeFilenameBase(q.baseName)}${q.ext}`
                        const { base: origBase } = splitFilename(q.originalName)

                        return (
                          <div
                            key={q.id}
                            className="flex flex-col gap-2.5 rounded-xl border bg-background p-3"
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0 flex-1">
                                <p className="truncate text-xs font-semibold">
                                  File asli: {q.originalName}
                                </p>
                                <p className="text-[11px] text-muted-foreground">
                                  {formatBytes(q.file.size)} · Akan diupload sebagai{' '}
                                  <span className="font-mono font-medium text-foreground">
                                    {finalName}
                                  </span>
                                </p>
                              </div>
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon"
                                className="size-6 shrink-0"
                                onClick={() =>
                                  setQueuedFiles((prev) => prev.filter((item) => item.id !== q.id))
                                }
                                aria-label="Hapus file"
                              >
                                <X className="size-3.5" />
                              </Button>
                            </div>

                            {/* Save As / Rename Input */}
                            <div className="flex flex-col gap-1.5">
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-[11px] font-medium text-muted-foreground">
                                  Simpan Sebagai (Rename Sebelum Upload)
                                </span>
                                {q.baseName !== origBase && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setQueuedFiles((prev) =>
                                        prev.map((it) =>
                                          it.id === q.id ? { ...it, baseName: origBase } : it
                                        )
                                      )
                                    }
                                    className="text-[11px] text-primary hover:underline"
                                  >
                                    Pakai nama asli
                                  </button>
                                )}
                              </div>
                              <div className="flex items-center gap-1.5">
                                <Input
                                  value={q.baseName}
                                  onChange={(e) =>
                                    setQueuedFiles((prev) =>
                                      prev.map((it) =>
                                        it.id === q.id ? { ...it, baseName: e.target.value } : it
                                      )
                                    )
                                  }
                                  placeholder="Nama file tanpa ekstensi..."
                                  className="h-8 font-mono text-xs"
                                />
                                {q.ext && (
                                  <Badge variant="outline" className="h-8 shrink-0 font-mono text-xs">
                                    {q.ext}
                                  </Badge>
                                )}
                              </div>
                            </div>

                            {/* Optional Naming Suggestion Chips */}
                            {suggestions.length > 0 && (
                              <div className="flex flex-col gap-1.5">
                                <span className="flex items-center gap-1 text-[11px] text-muted-foreground">
                                  <Sparkles className="size-3 text-primary" />
                                  Saran penamaan (opsional):
                                </span>
                                <div className="flex flex-wrap gap-1.5">
                                  {suggestions.map((sug) => {
                                    const { base: sugBase } = splitFilename(sug.filename)
                                    const isPicked = finalName === sug.filename
                                    return (
                                      <button
                                        key={sug.label}
                                        type="button"
                                        title={`Gunakan saran: ${sug.filename}`}
                                        onClick={() =>
                                          setQueuedFiles((prev) =>
                                            prev.map((it) =>
                                              it.id === q.id ? { ...it, baseName: sugBase } : it
                                            )
                                          )
                                        }
                                        className={`rounded-md border px-2 py-1 text-left font-mono text-[11px] transition-colors ${
                                          isPicked
                                            ? 'border-primary bg-primary/10 text-primary'
                                            : 'border-border bg-muted/40 text-muted-foreground hover:border-primary/40 hover:text-foreground'
                                        }`}
                                      >
                                        {sug.filename}
                                      </button>
                                    )
                                  })}
                                </div>
                              </div>
                            )}
                          </div>
                        )
                      })}
                    </div>
                  )}

                  <div className="flex flex-wrap gap-2">
                    <Button
                      size="sm"
                      disabled={queuedFiles.length === 0 || submitting}
                      onClick={() => handleSubmit(true)}
                    >
                      {submitting ? (
                        <Loader2 className="animate-spin" data-icon="inline-start" />
                      ) : (
                        <Upload data-icon="inline-start" />
                      )}
                      {isEditing ? 'Simpan Perubahan' : 'Kumpulkan Tugas'}
                    </Button>
                    {assignDetail?.submissiondrafts === 1 && (
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={queuedFiles.length === 0 || submitting}
                        onClick={() => handleSubmit(false)}
                      >
                        Simpan Draft
                      </Button>
                    )}
                  </div>
                </FieldGroup>
              ) : (
                <FieldGroup>
                  <Field>
                    <div className="flex items-center justify-between gap-2">
                      <FieldLabel htmlFor="assign-text">Jawaban Teks Online</FieldLabel>
                      <span className="text-[11px] text-muted-foreground tabular-nums">
                        {configs.wordLimit
                          ? `${wordsCount} / ${configs.wordLimit} kata`
                          : `${wordsCount} kata`}
                      </span>
                    </div>
                    <textarea
                      id="assign-text"
                      rows={6}
                      value={onlineText}
                      onChange={(e) => setOnlineText(e.target.value)}
                      placeholder="Tulis jawaban tugas secara langsung..."
                      className="w-full rounded-md border bg-background px-3 py-2 text-sm outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/40"
                    />
                  </Field>
                  <Button
                    size="sm"
                    disabled={
                      !onlineText.trim() ||
                      submitting ||
                      Boolean(configs.wordLimit && wordsCount > configs.wordLimit)
                    }
                    onClick={() => handleSubmit(true)}
                  >
                    {submitting ? (
                      <Loader2 className="animate-spin" data-icon="inline-start" />
                    ) : (
                      <Upload data-icon="inline-start" />
                    )}
                    {isEditing ? 'Simpan Perubahan Teks' : 'Simpan Jawaban Teks'}
                  </Button>
                </FieldGroup>
              )}
            </>
          )}

          {/* Collapsible Submission Comments */}
          {Boolean(submission?.id) && cmid > 0 && configs.commentsEnabled && !commentsUnsupported && (
            <>
              <Separator />
              <div className="flex flex-col gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const next = !commentsOpen
                    setCommentsOpen(next)
                    if (next && comments.length === 0) {
                      loadComments()
                    }
                  }}
                  className="flex items-center justify-between text-xs font-medium text-muted-foreground hover:text-foreground"
                >
                  <span className="flex items-center gap-1.5">
                    <MessageSquare className="size-3.5" />
                    Komentar Pengumpulan ({comments.length})
                  </span>
                  {commentsOpen ? <ChevronUp className="size-4" /> : <ChevronDown className="size-4" />}
                </button>

                {commentsOpen && (
                  <div className="flex flex-col gap-2.5 pt-1">
                    {loadingComments ? (
                      <p className="text-xs text-muted-foreground">Memuat komentar...</p>
                    ) : comments.length === 0 ? (
                      <p className="text-xs text-muted-foreground">Belum ada komentar pengumpulan.</p>
                    ) : (
                      <div className="flex flex-col gap-2">
                        {comments.map((c) => (
                          <div key={c.id} className="rounded-md border bg-muted/30 p-2.5 text-xs">
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-semibold">{c.fullname || 'Pengguna'}</span>
                              <span className="text-[11px] text-muted-foreground">
                                {c.timecreated ? formatUnix(c.timecreated) : c.strftimeformat || ''}
                              </span>
                            </div>
                            {c.content && <RichHtml html={c.content} className="mt-1 text-xs" />}
                          </div>
                        ))}
                      </div>
                    )}

                    <form onSubmit={handlePostComment} className="flex gap-2">
                      <Input
                        value={commentText}
                        onChange={(e) => setCommentText(e.target.value)}
                        placeholder="Tulis catatan untuk dosen..."
                        className="h-8 text-xs"
                      />
                      <Button
                        type="submit"
                        size="sm"
                        variant="outline"
                        disabled={postingComment || !commentText.trim()}
                      >
                        {postingComment ? <Loader2 className="size-3.5 animate-spin" /> : 'Kirim'}
                      </Button>
                    </form>
                  </div>
                )}
              </div>
            </>
          )}
        </CardContent>
      </Card>

      {/* Submitted File Preview Modal */}
      <Dialog open={previewOpen} onOpenChange={(o) => !o && closePreview()}>
        <DialogContent className="max-h-[88vh] overflow-y-auto sm:max-w-3xl">
          <DialogHeader>
            <DialogTitle className="truncate pr-6">{previewTitle}</DialogTitle>
            <DialogDescription>Pratinjau berkas tugas yang sudah dikumpulkan</DialogDescription>
          </DialogHeader>
          {previewLoading ? (
            <div className="flex h-64 items-center justify-center text-sm text-muted-foreground">
              <Loader2 className="mr-2 size-4 animate-spin" />
              Memuat pratinjau...
            </div>
          ) : previewHtml ? (
            <RichHtml html={previewHtml} />
          ) : previewUrl && previewMime.includes('pdf') ? (
            <iframe
              title={previewTitle}
              src={previewUrl}
              className="h-[65vh] w-full rounded-lg border bg-white"
            />
          ) : previewUrl && previewMime.startsWith('image/') ? (
            <img
              src={previewUrl}
              alt={previewTitle}
              className="max-h-[65vh] w-full rounded-lg border object-contain"
            />
          ) : null}
        </DialogContent>
      </Dialog>

      {/* Confirm Remove Submission Dialog */}
      <Dialog open={confirmRemoveOpen} onOpenChange={(o) => !removing && setConfirmRemoveOpen(o)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Hapus Pengumpulan Tugas?</DialogTitle>
            <DialogDescription>
              Berkas atau jawaban teks yang sudah kamu kirim pada tugas{' '}
              <span className="font-semibold text-foreground">{assignName}</span> akan dikosongkan
              di Kulino.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={removing}
              onClick={() => setConfirmRemoveOpen(false)}
            >
              Batal
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={removing}
              onClick={handleRemoveSubmission}
            >
              {removing && <Loader2 className="mr-1.5 size-4 animate-spin" />}
              {removing ? 'Menghapus...' : 'Ya, Hapus Pengumpulan'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}
