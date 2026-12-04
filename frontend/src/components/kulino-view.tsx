import { useCallback, useEffect, useMemo, useState } from 'react'
import { toast } from 'sonner'
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  CalendarClock,
  CheckCircle2,
  ClipboardList,
  Download,
  ExternalLink,
  Eye,
  FileText,
  FolderOpen,
  GraduationCap,
  HelpCircle,
  Laptop,
  Link2,
  Link2Off,
  Loader2,
  MessageSquare,
  Search,
  Sparkles,
  Upload,
} from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import { Field, FieldGroup, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Separator } from '@/components/ui/separator'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet'
import { Skeleton } from '@/components/ui/skeleton'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import {
  clearApiCache,
  kulinoFetchFileBlob,
  kulinoGet,
  kulinoLogin,
  kulinoPost,
  kulinoSubmitAssign,
} from '@/api'

type KulinoCourse = {
  id: number
  shortname: string
  fullname: string
  progress?: number | null
  completed?: boolean
}

type KulinoEvent = {
  id: number
  name: string
  timesort?: number
  url?: string
  course?: { id: number; fullname: string; shortname: string }
  action?: { name?: string; url?: string }
}

type KulinoContentItem = {
  type?: string
  filename?: string
  filesize?: number
  fileurl?: string
  mimetype?: string
}

type KulinoModule = {
  id: number
  instance?: number
  name: string
  modname: string
  url?: string
  description?: string
  contents?: KulinoContentItem[]
}

type KulinoSection = {
  id: number
  name: string
  modules?: KulinoModule[]
}

type KulinoAssignment = {
  id: number
  cmid: number
  name: string
  intro?: string
  duedate?: number
  introattachments?: KulinoContentItem[]
}

type KulinoAssignStatus = {
  lastattempt?: {
    submission?: {
      status?: string
      timemodified?: number
      plugins?: {
        type?: string
        fileareas?: { files?: KulinoContentItem[] }[]
      }[]
    }
    graded?: boolean
  }
  feedback?: {
    gradefordisplay?: string
  }
}

type KulinoDiscussion = {
  id: number
  discussion?: number
  firstpost?: number
  name: string
  message?: string
  userfullname?: string
  created?: number
}

type KulinoForumPost = {
  id: number
  subject?: string
  message?: string
  timecreated?: number
  author?: { fullname?: string }
}

function formatUnix(ts?: number): string {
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

function formatRelativeDay(ts?: number): string {
  if (!ts) return 'Jadwal'
  const diffDays = Math.ceil((ts * 1000 - Date.now()) / (1000 * 60 * 60 * 24))
  if (diffDays < 0) return 'Lewat batas'
  if (diffDays === 0) return 'Hari ini'
  if (diffDays === 1) return 'Besok'
  if (diffDays <= 7) return `${diffDays} hari lagi`
  return 'Mendatang'
}

function formatBytes(bytes?: number): string {
  if (!bytes) return ''
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

const COURSE_ACCENTS = [
  'bg-blue-600 dark:bg-blue-500',
  'bg-indigo-600 dark:bg-indigo-500',
  'bg-emerald-600 dark:bg-emerald-500',
  'bg-amber-500 dark:bg-amber-400',
  'bg-violet-600 dark:bg-violet-500',
  'bg-cyan-600 dark:bg-cyan-500',
] as const

function htmlToPlainText(raw?: string): string {
  if (!raw) return ''
  if (typeof DOMParser === 'undefined' || !raw.includes('<')) return raw
  const doc = new DOMParser().parseFromString(raw, 'text/html')
  return doc.body.textContent?.trim() ?? ''
}

function moduleMeta(modname: string): { label: string; icon: typeof FileText } {
  switch (modname) {
    case 'assign':
      return { label: 'Tugas', icon: ClipboardList }
    case 'quiz':
      return { label: 'Kuis', icon: HelpCircle }
    case 'forum':
      return { label: 'Forum', icon: MessageSquare }
    case 'url':
      return { label: 'Tautan', icon: Link2 }
    case 'folder':
      return { label: 'Folder', icon: FolderOpen }
    case 'page':
      return { label: 'Halaman', icon: BookOpen }
    default:
      return { label: 'Materi', icon: FileText }
  }
}

export function KulinoView({
  defaultUsername,
  refreshKey,
}: {
  defaultUsername?: string
  refreshKey: number
}) {
  const [token, setToken] = useState(() => localStorage.getItem('kulino_token') ?? '')
  const [userId, setUserId] = useState(() => localStorage.getItem('kulino_userid') ?? '')

  const [username, setUsername] = useState(defaultUsername ?? '')
  const [password, setPassword] = useState('')
  const [connecting, setConnecting] = useState(false)

  const [courses, setCourses] = useState<KulinoCourse[]>([])
  const [events, setEvents] = useState<KulinoEvent[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  const [search, setSearch] = useState('')
  const [selectedCourse, setSelectedCourse] = useState<KulinoCourse | null>(null)
  const [courseTab, setCourseTab] = useState<'materi' | 'tugas' | 'forum' | 'lainnya'>('materi')
  const [selectedSectionId, setSelectedSectionId] = useState<number | 'all'>('all')
  const [courseSections, setCourseSections] = useState<Record<number, KulinoSection[]>>({})
  const [courseAssigns, setCourseAssigns] = useState<Record<number, KulinoAssignment[]>>({})
  const [loadingCourseId, setLoadingCourseId] = useState<number | null>(null)

  // In-app drawer state for previewing files, assignments, pages, forums
  const [activeModule, setActiveModule] = useState<KulinoModule | null>(null)
  const [previewUrl, setPreviewUrl] = useState<string>('')
  const [previewMime, setPreviewMime] = useState<string>('')
  const [loadingModuleDetail, setLoadingModuleDetail] = useState(false)

  const [assignDetail, setAssignDetail] = useState<KulinoAssignment | null>(null)
  const [assignStatus, setAssignStatus] = useState<KulinoAssignStatus | null>(null)
  const [uploadFile, setUploadFile] = useState<File | null>(null)
  const [submittingAssign, setSubmittingAssign] = useState(false)

  const [forumPosts, setForumPosts] = useState<KulinoDiscussion[]>([])
  const [activeDiscussionId, setActiveDiscussionId] = useState<number | null>(null)
  const [discussionReplies, setDiscussionReplies] = useState<KulinoForumPost[]>([])
  const [loadingReplies, setLoadingReplies] = useState(false)
  const [replyText, setReplyText] = useState('')
  const [sendingReply, setSendingReply] = useState(false)

  useEffect(() => {
    if (defaultUsername && !username) {
      setUsername(defaultUsername)
    }
  }, [defaultUsername, username])

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl)
    }
  }, [previewUrl])

  const loadData = useCallback(async () => {
    if (!token) return
    setLoading(true)
    setError('')
    try {
      const uidParam = userId ? `?userid=${encodeURIComponent(userId)}` : ''
      const [cRes, eRes] = await Promise.all([
        kulinoGet<{ data: KulinoCourse[] }>(`/kulino/courses${uidParam}`, token),
        kulinoGet<{ data: { events?: KulinoEvent[] } }>('/kulino/events', token),
      ])
      setCourses(Array.isArray(cRes.data) ? cRes.data : [])
      setEvents(Array.isArray(eRes.data?.events) ? eRes.data.events : [])
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setLoading(false)
    }
  }, [token, userId])

  useEffect(() => {
    if (token) {
      loadData()
    }
  }, [token, refreshKey, loadData])

  async function handleConnect(e: React.FormEvent) {
    e.preventDefault()
    setConnecting(true)
    try {
      const res = await kulinoLogin(username, password)
      localStorage.setItem('kulino_token', res.data.wstoken)
      localStorage.setItem('kulino_userid', String(res.data.userid))
      setToken(res.data.wstoken)
      setUserId(String(res.data.userid))
      setPassword('')
      toast.success('Berhasil terhubung ke Kulino')
    } catch (err) {
      toast.error((err as Error).message || 'Gagal menghubungkan Kulino')
    } finally {
      setConnecting(false)
    }
  }

  function handleDisconnect() {
    localStorage.removeItem('kulino_token')
    localStorage.removeItem('kulino_userid')
    setToken('')
    setUserId('')
    setCourses([])
    setEvents([])
    setCourseSections({})
    setSelectedCourse(null)
    toast.success('Koneksi Kulino diputuskan')
  }

  async function openCourseWorkspace(
    course: KulinoCourse,
    initialTab: 'materi' | 'tugas' | 'forum' | 'lainnya' = 'materi'
  ) {
    setSelectedCourse(course)
    setCourseTab(initialTab)
    setSelectedSectionId('all')
    if (courseSections[course.id]) return

    setLoadingCourseId(course.id)
    try {
      const [secRes, assignRes] = await Promise.all([
        kulinoGet<{ data: KulinoSection[] }>(`/kulino/course-contents?courseid=${course.id}`, token),
        kulinoGet<{ data: { courses?: { assignments?: KulinoAssignment[] }[] } }>(
          `/kulino/assign?courseid=${course.id}`,
          token
        ).catch(() => ({ data: { courses: [] } })),
      ])
      setCourseSections((prev) => ({
        ...prev,
        [course.id]: Array.isArray(secRes.data) ? secRes.data : [],
      }))
      const assigns = assignRes.data?.courses?.[0]?.assignments ?? []
      setCourseAssigns((prev) => ({ ...prev, [course.id]: assigns }))
    } catch (err) {
      toast.error((err as Error).message || 'Gagal memuat materi kelas')
    } finally {
      setLoadingCourseId(null)
    }
  }

  async function loadDiscussionReplies(discussionId: number) {
    setActiveDiscussionId(discussionId)
    setLoadingReplies(true)
    setReplyText('')
    try {
      const res = await kulinoGet<{ data?: { posts?: KulinoForumPost[] } }>(
        `/kulino/forum-posts?discussionid=${discussionId}`,
        token
      )
      setDiscussionReplies(res.data?.posts ?? [])
    } catch (err) {
      toast.error((err as Error).message || 'Gagal memuat balasan diskusi')
    } finally {
      setLoadingReplies(false)
    }
  }

  async function handleSendForumReply(discussion: KulinoDiscussion) {
    const postId = discussion.firstpost || discussionReplies[0]?.id || discussion.id
    if (!replyText.trim()) return
    setSendingReply(true)
    try {
      await kulinoPost(
        '/kulino/forum-reply',
        {
          postid: postId,
          subject: `Re: ${discussion.name}`,
          message: replyText.trim(),
        },
        token
      )
      toast.success('Balasan forum berhasil dikirim')
      setReplyText('')
      clearApiCache(`kulino:${token}:/kulino/forum-posts?discussionid=${discussion.discussion ?? discussion.id}`)
      await loadDiscussionReplies(discussion.discussion ?? discussion.id)
    } catch (err) {
      toast.error((err as Error).message || 'Gagal mengirim balasan')
    } finally {
      setSendingReply(false)
    }
  }

  async function handleDownloadFile(item: KulinoContentItem) {
    if (!item.fileurl) return
    try {
      toast.info(`Mengunduh ${item.filename || 'file'}...`)
      const blob = await kulinoFetchFileBlob(item.fileurl, token)
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = item.filename || 'file'
      a.click()
      URL.revokeObjectURL(url)
    } catch (err) {
      toast.error((err as Error).message)
    }
  }

  async function openModuleInApp(mod: KulinoModule) {
    setActiveModule(mod)
    if (previewUrl) {
      URL.revokeObjectURL(previewUrl)
      setPreviewUrl('')
    }
    setPreviewMime('')
    setAssignDetail(null)
    setAssignStatus(null)
    setUploadFile(null)
    setForumPosts([])
    setActiveDiscussionId(null)
    setDiscussionReplies([])
    setReplyText('')

    if (mod.modname === 'resource' || mod.modname === 'folder' || mod.modname === 'page') {
      const firstFile = mod.contents?.[0]
      if (
        firstFile?.fileurl &&
        (firstFile.mimetype?.includes('pdf') || firstFile.mimetype?.startsWith('image/'))
      ) {
        setLoadingModuleDetail(true)
        try {
          const blob = await kulinoFetchFileBlob(firstFile.fileurl, token)
          setPreviewUrl(URL.createObjectURL(blob))
          setPreviewMime(firstFile.mimetype || blob.type)
        } catch {
          // User can still download directly
        } finally {
          setLoadingModuleDetail(false)
        }
      }
      return
    }

    if (mod.modname === 'assign' && selectedCourse) {
      const assigns = courseAssigns[selectedCourse.id] ?? []
      const found = assigns.find((a) => a.cmid === mod.id || a.id === mod.instance) ?? null
      setAssignDetail(found)
      const assignId = found?.id ?? mod.instance
      if (assignId) {
        setLoadingModuleDetail(true)
        try {
          const st = await kulinoGet<{ data: KulinoAssignStatus }>(
            `/kulino/assign-status?assignid=${assignId}`,
            token
          )
          setAssignStatus(st.data ?? null)
        } catch {
          // Ignore if status unavailable
        } finally {
          setLoadingModuleDetail(false)
        }
      }
      return
    }

    if (mod.modname === 'forum' && mod.instance) {
      setLoadingModuleDetail(true)
      try {
        const res = await kulinoGet<{ data: { discussions?: KulinoDiscussion[] } }>(
          `/kulino/forum?forumid=${mod.instance}`,
          token
        )
        setForumPosts(Array.isArray(res.data?.discussions) ? res.data.discussions : [])
      } catch {
        setForumPosts([])
      } finally {
        setLoadingModuleDetail(false)
      }
    }
  }

  async function handleAssignSubmit(submitFinal: boolean) {
    const assignId = assignDetail?.id ?? activeModule?.instance
    if (!assignId || !uploadFile) return
    setSubmittingAssign(true)
    try {
      await kulinoSubmitAssign(assignId, uploadFile, submitFinal, token)
      clearApiCache(`kulino:${token}:/kulino/assign-status?assignid=${assignId}`)
      toast.success(submitFinal ? 'Tugas berhasil dikumpulkan' : 'Draft tugas disimpan')
      setUploadFile(null)
      const st = await kulinoGet<{ data: KulinoAssignStatus }>(
        `/kulino/assign-status?assignid=${assignId}`,
        token
      )
      setAssignStatus(st.data ?? null)
    } catch (err) {
      toast.error((err as Error).message || 'Gagal mengumpulkan tugas')
    } finally {
      setSubmittingAssign(false)
    }
  }

  const filteredCourses = useMemo(() => {
    const q = search.trim().toLowerCase()
    if (!q) return courses
    return courses.filter(
      (c) =>
        c.fullname.toLowerCase().includes(q) ||
        c.shortname.toLowerCase().includes(q)
    )
  }, [courses, search])

  const avgProgress = useMemo(() => {
    const withPct = courses.filter((c) => typeof c.progress === 'number')
    if (withPct.length === 0) return null
    const sum = withPct.reduce((acc, c) => acc + Number(c.progress ?? 0), 0)
    return Math.round(sum / withPct.length)
  }, [courses])

  if (!token) {
    return (
      <div className="mx-auto flex w-full max-w-md flex-col gap-4 pt-6">
        <Card>
          <CardHeader>
            <div className="flex items-center gap-2">
              <Laptop className="size-5 text-primary" />
              <CardTitle>Hubungkan Kulino (LMS)</CardTitle>
            </div>
            <CardDescription>
              Mendukung login langsung Kulino maupun SSO SANTUN UDINUS secara otomatis untuk
              mengakses kelas, materi, dan tugas.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleConnect}>
              <FieldGroup>
                <Field>
                  <FieldLabel htmlFor="kulino-user">NIM / Username</FieldLabel>
                  <Input
                    id="kulino-user"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="Masukkan NIM"
                    required
                  />
                </Field>
                <Field>
                  <FieldLabel htmlFor="kulino-pass">Password</FieldLabel>
                  <Input
                    id="kulino-pass"
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Masukkan password"
                    required
                  />
                </Field>
                <Button type="submit" disabled={connecting} className="w-full">
                  {connecting && <Loader2 className="animate-spin" data-icon="inline-start" />}
                  {connecting ? 'Menghubungkan...' : 'Hubungkan Kulino'}
                </Button>
              </FieldGroup>
            </form>
          </CardContent>
        </Card>
      </div>
    )
  }

  /* ---------- Course Workspace (Master-Detail View) ---------- */
  if (selectedCourse) {
    const sections = (courseSections[selectedCourse.id] ?? []).filter(
      (s) => (s.modules?.length ?? 0) > 0
    )
    const visibleSections =
      selectedSectionId === 'all'
        ? sections
        : sections.filter((s) => s.id === selectedSectionId)
    const isCourseLoading = loadingCourseId === selectedCourse.id
    const pct =
      typeof selectedCourse.progress === 'number'
        ? Math.round(selectedCourse.progress)
        : null

    const subStatus = assignStatus?.lastattempt?.submission?.status
    const submittedFiles =
      assignStatus?.lastattempt?.submission?.plugins?.flatMap(
        (p) => p.fileareas?.flatMap((f) => f.files ?? []) ?? []
      ) ?? []

    return (
      <div className="flex flex-col gap-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Button variant="outline" size="sm" onClick={() => setSelectedCourse(null)}>
            <ArrowLeft data-icon="inline-start" />
            Semua Kelas
          </Button>
          <Button variant="outline" size="sm" asChild>
            <a
              href={`https://kulino.dinus.ac.id/course/view.php?id=${selectedCourse.id}`}
              target="_blank"
              rel="noreferrer"
            >
              <ExternalLink data-icon="inline-start" />
              Buka di Web Kulino
            </a>
          </Button>
        </div>

        <Card className="bg-primary text-primary-foreground">
          <CardContent className="flex flex-col justify-between gap-4 pt-6 sm:flex-row sm:items-center">
            <div className="flex flex-col gap-1.5">
              <Badge variant="secondary" className="w-fit">
                {selectedCourse.shortname}
              </Badge>
              <h2 className="text-xl font-bold tracking-tight sm:text-2xl">
                {selectedCourse.fullname}
              </h2>
            </div>
            {pct !== null && (
              <div className="flex flex-col items-start gap-1 rounded-lg bg-primary-foreground/10 px-4 py-3 sm:items-end">
                <span className="text-xs text-primary-foreground/80">Progres Belajar</span>
                <span className="text-xl font-bold tabular-nums">{pct}%</span>
              </div>
            )}
          </CardContent>
        </Card>

        {isCourseLoading ? (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-4">
            <Skeleton className="h-64 w-full rounded-xl" />
            <div className="flex flex-col gap-4 lg:col-span-3">
              <Skeleton className="h-32 w-full rounded-xl" />
              <Skeleton className="h-32 w-full rounded-xl" />
            </div>
          </div>
        ) : sections.length === 0 ? (
          <Card className="border-dashed">
            <CardContent className="flex flex-col items-center justify-center gap-2 py-12 text-center">
              <FolderOpen className="size-6 text-muted-foreground" />
              <p className="font-medium">Belum ada materi pada kelas ini</p>
              <p className="text-sm text-muted-foreground">
                Modul, tugas, dan file perkuliahan akan tampil di sini setelah diunggah dosen.
              </p>
            </CardContent>
          </Card>
        ) : (
          (() => {
            const allMods = sections.flatMap((s) =>
              (s.modules ?? []).map((m) => ({ ...m, sectionName: s.name }))
            )
            const assignMods = allMods.filter((m) => m.modname === 'assign')
            const forumMods = allMods.filter((m) => m.modname === 'forum')
            const otherMods = allMods.filter((m) => m.modname === 'quiz' || m.modname === 'url')
            const assignsMap = new Map(
              (courseAssigns[selectedCourse.id] ?? []).map((a) => [a.cmid, a])
            )

            return (
              <Tabs
                value={courseTab}
                onValueChange={(v) =>
                  setCourseTab(v as 'materi' | 'tugas' | 'forum' | 'lainnya')
                }
              >
                <TabsList className="flex flex-wrap">
                  <TabsTrigger value="materi">Materi & Topik ({sections.length})</TabsTrigger>
                  <TabsTrigger value="tugas">Tugas ({assignMods.length})</TabsTrigger>
                  <TabsTrigger value="forum">Forum ({forumMods.length})</TabsTrigger>
                  <TabsTrigger value="lainnya">Kuis & Link ({otherMods.length})</TabsTrigger>
                </TabsList>

                <TabsContent value="materi" className="mt-4">
                  <div className="grid grid-cols-1 gap-6 lg:grid-cols-4">
                    <Card className="h-fit lg:col-span-1">
                      <CardHeader className="pb-3">
                        <CardTitle className="text-sm">Daftar Topik</CardTitle>
                        <CardDescription>{sections.length} topik tersedia</CardDescription>
                      </CardHeader>
                      <CardContent className="flex flex-col gap-1">
                        <Button
                          variant={selectedSectionId === 'all' ? 'secondary' : 'ghost'}
                          size="sm"
                          className="justify-between"
                          onClick={() => setSelectedSectionId('all')}
                        >
                          <span className="truncate">Semua Topik</span>
                          <Badge variant="outline">{sections.length}</Badge>
                        </Button>
                        <Separator className="my-1" />
                        {sections.map((sec) => (
                          <Button
                            key={sec.id}
                            variant={selectedSectionId === sec.id ? 'secondary' : 'ghost'}
                            size="sm"
                            className="justify-between"
                            onClick={() => setSelectedSectionId(sec.id)}
                          >
                            <span className="truncate">{sec.name}</span>
                            <span className="text-xs text-muted-foreground">
                              {sec.modules?.length ?? 0}
                            </span>
                          </Button>
                        ))}
                      </CardContent>
                    </Card>

                    <div className="flex flex-col gap-4 lg:col-span-3">
                      {visibleSections.map((sec) => (
                        <Card key={sec.id}>
                          <CardHeader className="pb-3">
                            <div className="flex items-center justify-between gap-2">
                              <CardTitle className="text-base">{sec.name}</CardTitle>
                              <Badge variant="outline">{sec.modules?.length ?? 0} item</Badge>
                            </div>
                          </CardHeader>
                          <CardContent className="flex flex-col gap-2">
                            {sec.modules?.map((mod) => {
                              const meta = moduleMeta(mod.modname)
                              const Icon = meta.icon
                              const isExternalOnly = mod.modname === 'quiz' || mod.modname === 'url'
                              return (
                                <div
                                  key={mod.id}
                                  className="flex items-center justify-between gap-3 rounded-lg border p-3 transition-colors hover:bg-muted/40"
                                >
                                  <div className="flex min-w-0 items-center gap-3">
                                    <div className="flex size-9 shrink-0 items-center justify-center rounded-md bg-muted text-muted-foreground">
                                      <Icon className="size-4" />
                                    </div>
                                    <div className="flex min-w-0 flex-col gap-0.5">
                                      <span className="truncate text-sm font-medium">{mod.name}</span>
                                      <span className="text-xs text-muted-foreground">{meta.label}</span>
                                    </div>
                                  </div>
                                  {isExternalOnly ? (
                                    mod.url && (
                                      <Button variant="outline" size="sm" asChild>
                                        <a href={mod.url} target="_blank" rel="noreferrer">
                                          <ExternalLink data-icon="inline-start" />
                                          Buka di Kulino
                                        </a>
                                      </Button>
                                    )
                                  ) : (
                                    <Button
                                      variant="outline"
                                      size="sm"
                                      onClick={() => openModuleInApp(mod)}
                                    >
                                      <Eye data-icon="inline-start" />
                                      Lihat
                                    </Button>
                                  )}
                                </div>
                              )
                            })}
                          </CardContent>
                        </Card>
                      ))}
                    </div>
                  </div>
                </TabsContent>

                <TabsContent value="tugas" className="mt-4">
                  {assignMods.length === 0 ? (
                    <Card className="border-dashed">
                      <CardContent className="flex flex-col items-center justify-center gap-2 py-12 text-center">
                        <ClipboardList className="size-6 text-muted-foreground" />
                        <p className="font-medium">Belum ada tugas pada kelas ini</p>
                      </CardContent>
                    </Card>
                  ) : (
                    <div className="grid gap-3 md:grid-cols-2">
                      {assignMods.map((mod) => {
                        const detail = assignsMap.get(mod.id)
                        return (
                          <Card key={mod.id}>
                            <CardHeader className="pb-2">
                              <CardDescription>{mod.sectionName}</CardDescription>
                              <CardTitle className="text-base">{mod.name}</CardTitle>
                            </CardHeader>
                            <CardContent className="flex items-center justify-between gap-2 pt-2">
                              <span className="text-xs text-muted-foreground">
                                {detail?.duedate
                                  ? `Batas: ${formatUnix(detail.duedate)}`
                                  : 'Tidak ada batas waktu'}
                              </span>
                              <Button size="sm" onClick={() => openModuleInApp(mod)}>
                                <Eye data-icon="inline-start" />
                                Buka & Kumpulkan
                              </Button>
                            </CardContent>
                          </Card>
                        )
                      })}
                    </div>
                  )}
                </TabsContent>

                <TabsContent value="forum" className="mt-4">
                  {forumMods.length === 0 ? (
                    <Card className="border-dashed">
                      <CardContent className="flex flex-col items-center justify-center gap-2 py-12 text-center">
                        <MessageSquare className="size-6 text-muted-foreground" />
                        <p className="font-medium">Belum ada forum diskusi pada kelas ini</p>
                      </CardContent>
                    </Card>
                  ) : (
                    <div className="grid gap-3 md:grid-cols-2">
                      {forumMods.map((mod) => (
                        <Card key={mod.id}>
                          <CardHeader className="pb-2">
                            <CardDescription>{mod.sectionName}</CardDescription>
                            <CardTitle className="text-base">{mod.name}</CardTitle>
                          </CardHeader>
                          <CardContent className="flex justify-end pt-2">
                            <Button size="sm" variant="outline" onClick={() => openModuleInApp(mod)}>
                              <MessageSquare data-icon="inline-start" />
                              Buka Diskusi
                            </Button>
                          </CardContent>
                        </Card>
                      ))}
                    </div>
                  )}
                </TabsContent>

                <TabsContent value="lainnya" className="mt-4">
                  {otherMods.length === 0 ? (
                    <Card className="border-dashed">
                      <CardContent className="flex flex-col items-center justify-center gap-2 py-12 text-center">
                        <HelpCircle className="size-6 text-muted-foreground" />
                        <p className="font-medium">Belum ada kuis atau tautan eksternal</p>
                      </CardContent>
                    </Card>
                  ) : (
                    <div className="grid gap-3 md:grid-cols-2">
                      {otherMods.map((mod) => {
                        const meta = moduleMeta(mod.modname)
                        return (
                          <Card key={mod.id}>
                            <CardHeader className="pb-2">
                              <CardDescription>
                                {meta.label} · {mod.sectionName}
                              </CardDescription>
                              <CardTitle className="text-base">{mod.name}</CardTitle>
                            </CardHeader>
                            <CardContent className="flex justify-end pt-2">
                              {mod.url && (
                                <Button size="sm" variant="outline" asChild>
                                  <a href={mod.url} target="_blank" rel="noreferrer">
                                    <ExternalLink data-icon="inline-start" />
                                    Buka di Kulino
                                  </a>
                                </Button>
                              )}
                            </CardContent>
                          </Card>
                        )
                      })}
                    </div>
                  )}
                </TabsContent>
              </Tabs>
            )
          })()
        )}

        <Sheet open={Boolean(activeModule)} onOpenChange={(open) => !open && setActiveModule(null)}>
          <SheetContent className="w-full overflow-y-auto sm:max-w-2xl">
            <SheetHeader>
              <SheetTitle>{activeModule?.name ?? 'Detail Aktivitas'}</SheetTitle>
              <SheetDescription>
                {activeModule ? moduleMeta(activeModule.modname).label : ''} ·{' '}
                {selectedCourse.shortname}
              </SheetDescription>
            </SheetHeader>

            <div className="flex flex-col gap-4 p-4">
              {activeModule?.description && (
                <Card>
                  <CardContent className="py-4 text-sm text-muted-foreground">
                    {htmlToPlainText(activeModule.description)}
                  </CardContent>
                </Card>
              )}

              {loadingModuleDetail && <Skeleton className="h-48 w-full rounded-lg" />}

              {/* File / Resource Preview & Download */}
              {(activeModule?.modname === 'resource' ||
                activeModule?.modname === 'folder' ||
                activeModule?.modname === 'page') && (
                <div className="flex flex-col gap-3">
                  {previewUrl && previewMime.includes('pdf') && (
                    <iframe
                      title={activeModule.name}
                      src={previewUrl}
                      className="h-[460px] w-full rounded-lg border bg-white"
                    />
                  )}
                  {previewUrl && previewMime.startsWith('image/') && (
                    <img
                      src={previewUrl}
                      alt={activeModule.name}
                      className="max-h-[420px] w-full rounded-lg border object-contain"
                    />
                  )}
                  {(activeModule.contents ?? []).map((item, idx) => (
                    <div
                      key={idx}
                      className="flex items-center justify-between gap-2 rounded-lg border p-3"
                    >
                      <div className="flex min-w-0 flex-col gap-0.5">
                        <span className="truncate text-sm font-medium">
                          {item.filename || 'Berkas'}
                        </span>
                        <span className="text-xs text-muted-foreground">
                          {formatBytes(item.filesize)}
                        </span>
                      </div>
                      {item.fileurl && (
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => handleDownloadFile(item)}
                        >
                          <Download data-icon="inline-start" />
                          Unduh
                        </Button>
                      )}
                    </div>
                  ))}
                </div>
              )}

              {/* Assignment Detail, Status & In-App Submission */}
              {activeModule?.modname === 'assign' && !loadingModuleDetail && (
                <div className="flex flex-col gap-4">
                  {assignDetail?.intro && (
                    <Card>
                      <CardHeader className="pb-2">
                        <CardTitle className="text-sm">Instruksi Tugas</CardTitle>
                        {assignDetail.duedate ? (
                          <CardDescription>
                            Batas waktu: {formatUnix(assignDetail.duedate)}
                          </CardDescription>
                        ) : null}
                      </CardHeader>
                      <CardContent className="text-sm text-muted-foreground">
                        {htmlToPlainText(assignDetail.intro)}
                      </CardContent>
                    </Card>
                  )}

                  {(assignDetail?.introattachments?.length ?? 0) > 0 && (
                    <div className="flex flex-col gap-2">
                      <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                        Lampiran Soal
                      </p>
                      {assignDetail?.introattachments?.map((att, idx) => (
                        <div
                          key={idx}
                          className="flex items-center justify-between gap-2 rounded-lg border p-2.5"
                        >
                          <span className="truncate text-sm">{att.filename}</span>
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => handleDownloadFile(att)}
                          >
                            <Download data-icon="inline-start" />
                            Unduh
                          </Button>
                        </div>
                      ))}
                    </div>
                  )}

                  <Card>
                    <CardHeader className="pb-2">
                      <div className="flex items-center justify-between gap-2">
                        <CardTitle className="text-sm">Status Pengumpulan</CardTitle>
                        <Badge variant={subStatus === 'submitted' ? 'secondary' : 'outline'}>
                          {subStatus === 'submitted'
                            ? 'Sudah Dikumpulkan'
                            : subStatus === 'draft'
                              ? 'Draft'
                              : 'Belum Dikumpulkan'}
                        </Badge>
                      </div>
                      {assignStatus?.feedback?.gradefordisplay && (
                        <CardDescription>
                          Nilai: {htmlToPlainText(assignStatus.feedback.gradefordisplay)}
                        </CardDescription>
                      )}
                    </CardHeader>
                    <CardContent className="flex flex-col gap-3">
                      {submittedFiles.length > 0 && (
                        <div className="flex flex-col gap-1.5">
                          <p className="text-xs text-muted-foreground">File terkumpul:</p>
                          {submittedFiles.map((f, i) => (
                            <div
                              key={i}
                              className="flex items-center justify-between rounded-md border px-3 py-1.5 text-xs"
                            >
                              <span className="truncate">{f.filename}</span>
                              {f.fileurl && (
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  onClick={() => handleDownloadFile(f)}
                                >
                                  <Download />
                                </Button>
                              )}
                            </div>
                          ))}
                        </div>
                      )}

                      <Separator />

                      <FieldGroup>
                        <Field>
                          <FieldLabel htmlFor="assign-file">Upload File Tugas</FieldLabel>
                          <Input
                            id="assign-file"
                            type="file"
                            onChange={(e) => setUploadFile(e.target.files?.[0] ?? null)}
                          />
                        </Field>
                        <div className="flex flex-wrap gap-2">
                          <Button
                            size="sm"
                            disabled={!uploadFile || submittingAssign}
                            onClick={() => handleAssignSubmit(true)}
                          >
                            {submittingAssign ? (
                              <Loader2 className="animate-spin" data-icon="inline-start" />
                            ) : (
                              <Upload data-icon="inline-start" />
                            )}
                            Kumpulkan Tugas
                          </Button>
                          <Button
                            variant="outline"
                            size="sm"
                            disabled={!uploadFile || submittingAssign}
                            onClick={() => handleAssignSubmit(false)}
                          >
                            Simpan Draft
                          </Button>
                        </div>
                      </FieldGroup>
                    </CardContent>
                  </Card>
                </div>
              )}

              {/* Forum Discussions */}
              {activeModule?.modname === 'forum' && !loadingModuleDetail && (
                <div className="flex flex-col gap-3">
                  {forumPosts.length === 0 ? (
                    <p className="text-sm text-muted-foreground">
                      Belum ada topik pengumuman atau diskusi.
                    </p>
                  ) : (
                    forumPosts.map((post) => {
                      const discId = post.discussion ?? post.id
                      const isExpanded = activeDiscussionId === discId
                      return (
                        <Card key={post.id}>
                          <CardHeader className="pb-2">
                            <div className="flex items-start justify-between gap-2">
                              <div>
                                <CardTitle className="text-sm">{post.name}</CardTitle>
                                <CardDescription>
                                  {post.userfullname || 'Dosen'} · {formatUnix(post.created)}
                                </CardDescription>
                              </div>
                              <Button
                                size="sm"
                                variant={isExpanded ? 'secondary' : 'outline'}
                                onClick={() =>
                                  isExpanded
                                    ? setActiveDiscussionId(null)
                                    : loadDiscussionReplies(discId)
                                }
                              >
                                {isExpanded ? 'Tutup' : 'Balas / Diskusi'}
                              </Button>
                            </div>
                          </CardHeader>
                          {post.message && (
                            <CardContent className="text-sm text-muted-foreground">
                              {htmlToPlainText(post.message)}
                            </CardContent>
                          )}
                          {isExpanded && (
                            <CardContent className="flex flex-col gap-3 border-t pt-3">
                              {loadingReplies ? (
                                <Skeleton className="h-16 w-full rounded-md" />
                              ) : (
                                <div className="flex flex-col gap-2">
                                  {discussionReplies.slice(1).map((rep) => (
                                    <div
                                      key={rep.id}
                                      className="rounded-md bg-muted/50 p-2.5 text-xs"
                                    >
                                      <p className="font-medium text-foreground">
                                        {rep.author?.fullname || 'Mahasiswa'} ·{' '}
                                        <span className="font-normal text-muted-foreground">
                                          {formatUnix(rep.timecreated)}
                                        </span>
                                      </p>
                                      {rep.message && (
                                        <p className="mt-1 text-muted-foreground">
                                          {htmlToPlainText(rep.message)}
                                        </p>
                                      )}
                                    </div>
                                  ))}
                                </div>
                              )}
                              <div className="flex gap-2">
                                <Input
                                  placeholder="Tulis balasan diskusi..."
                                  value={replyText}
                                  onChange={(e) => setReplyText(e.target.value)}
                                />
                                <Button
                                  size="sm"
                                  disabled={sendingReply || !replyText.trim()}
                                  onClick={() => handleSendForumReply(post)}
                                >
                                  {sendingReply ? 'Mengirim...' : 'Kirim'}
                                </Button>
                              </div>
                            </CardContent>
                          )}
                        </Card>
                      )
                    })
                  )}
                </div>
              )}

              {activeModule?.url && (
                <Button variant="ghost" size="sm" asChild className="w-fit">
                  <a href={activeModule.url} target="_blank" rel="noreferrer">
                    <ExternalLink data-icon="inline-start" />
                    Buka di Web Kulino
                  </a>
                </Button>
              )}
            </div>
          </SheetContent>
        </Sheet>
      </div>
    )
  }

  /* ---------- Main LMS Portal View ---------- */
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-col gap-1">
          <div className="flex items-center gap-2">
            <h2 className="text-xl font-bold tracking-tight">Kulino Learning Portal</h2>
            <Badge variant="secondary">
              <CheckCircle2 />
              Terhubung
            </Badge>
          </div>
          <p className="text-sm text-muted-foreground">
            Ruang belajar terpadu untuk mengelola kelas, materi kuliah, dan tenggat tugas
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" asChild>
            <a href="https://kulino.dinus.ac.id/my/" target="_blank" rel="noreferrer">
              <ExternalLink data-icon="inline-start" />
              Buka Web Kulino
            </a>
          </Button>
          <Button variant="ghost" size="sm" onClick={handleDisconnect}>
            <Link2Off data-icon="inline-start" />
            Putuskan
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardDescription>Kelas Terdaftar</CardDescription>
            <GraduationCap className="size-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-bold tabular-nums">{courses.length}</p>
            <p className="text-xs text-muted-foreground">Mata kuliah aktif di Kulino</p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardDescription>Agenda & Tugas</CardDescription>
            <CalendarClock className="size-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-bold tabular-nums">{events.length}</p>
            <p className="text-xs text-muted-foreground">Tenggat waktu mendatang</p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardDescription>Rata-rata Progres</CardDescription>
            <Sparkles className="size-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-bold tabular-nums">
              {avgProgress !== null ? `${avgProgress}%` : '—'}
            </p>
            <p className="text-xs text-muted-foreground">Penyelesaian aktivitas kelas</p>
          </CardContent>
        </Card>
      </div>

      {error && (
        <Card className="border-destructive/50 bg-destructive/5">
          <CardContent className="flex items-center justify-between gap-4 py-4">
            <p className="text-sm text-destructive">{error}</p>
            <Button variant="outline" size="sm" onClick={loadData}>
              Coba Lagi
            </Button>
          </CardContent>
        </Card>
      )}

      {loading ? (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {[1, 2, 3, 4, 5, 6].map((i) => (
            <Skeleton key={i} className="h-44 w-full rounded-xl" />
          ))}
        </div>
      ) : (
        <Tabs defaultValue="courses">
          <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
            <TabsList>
              <TabsTrigger value="courses">Kelas Saya ({courses.length})</TabsTrigger>
              <TabsTrigger value="events">Deadline & Tugas ({events.length})</TabsTrigger>
            </TabsList>
            <div className="relative w-full sm:w-64">
              <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Cari mata kuliah..."
                className="pl-9"
              />
            </div>
          </div>

          <TabsContent value="courses" className="mt-4">
            {filteredCourses.length === 0 ? (
              <Card className="border-dashed">
                <CardContent className="flex flex-col items-center justify-center gap-2 py-12 text-center">
                  <BookOpen className="size-6 text-muted-foreground" />
                  <p className="font-medium">
                    {search ? 'Mata kuliah tidak ditemukan' : 'Belum ada mata kuliah di Kulino'}
                  </p>
                </CardContent>
              </Card>
            ) : (
              <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
                {filteredCourses.map((c) => {
                  const pct =
                    typeof c.progress === 'number' ? Math.round(c.progress) : null
                  const accent = COURSE_ACCENTS[Math.abs(c.id) % COURSE_ACCENTS.length]
                  return (
                    <Card
                      key={c.id}
                      className="flex flex-col justify-between overflow-hidden pt-0 transition-all hover:border-primary/40 hover:shadow-md"
                    >
                      <div className={`h-1.5 w-full ${accent}`} />
                      <CardHeader className="gap-2 pt-4">
                        <div className="flex items-center justify-between gap-2">
                          <Badge variant="outline" className="font-mono text-[11px]">
                            {c.shortname}
                          </Badge>
                          {pct !== null && (
                            <Badge variant={c.completed ? 'secondary' : 'outline'}>
                              {pct}%
                            </Badge>
                          )}
                        </div>
                        <CardTitle className="line-clamp-2 text-base leading-snug">
                          {c.fullname}
                        </CardTitle>
                      </CardHeader>

                      <CardContent>
                        {pct !== null ? (
                          <div className="flex flex-col gap-1.5">
                            <div className="flex items-center justify-between text-xs text-muted-foreground">
                              <span>Progres kelas</span>
                              <span className="tabular-nums">{pct}%</span>
                            </div>
                            <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
                              <div
                                className="h-full rounded-full bg-primary transition-all"
                                style={{ width: `${Math.min(100, Math.max(0, pct))}%` }}
                              />
                            </div>
                          </div>
                        ) : (
                          <p className="text-xs text-muted-foreground">
                            Klik Masuk Kelas untuk melihat topik & materi.
                          </p>
                        )}
                      </CardContent>

                      <CardFooter className="justify-between gap-2 border-t pt-4">
                        <Button
                          size="sm"
                          onClick={() => openCourseWorkspace(c)}
                          className="w-full"
                        >
                          Masuk Kelas
                          <ArrowRight data-icon="inline-end" />
                        </Button>
                      </CardFooter>
                    </Card>
                  )
                })}
              </div>
            )}
          </TabsContent>

          <TabsContent value="events" className="mt-4">
            {events.length === 0 ? (
              <Card className="border-dashed">
                <CardContent className="flex flex-col items-center justify-center gap-2 py-12 text-center">
                  <CalendarClock className="size-6 text-muted-foreground" />
                  <p className="font-medium">Tidak ada deadline tugas mendatang</p>
                  <p className="text-sm text-muted-foreground">
                    Semua tugas atau kuis yang perlu dikerjakan akan tampil di sini.
                  </p>
                </CardContent>
              </Card>
            ) : (
              <div className="flex flex-col gap-3">
                {events.map((ev) => {
                  const link = ev.action?.url || ev.url
                  const rel = formatRelativeDay(ev.timesort)
                  return (
                    <Card key={ev.id}>
                      <CardContent className="flex flex-col justify-between gap-3 py-4 sm:flex-row sm:items-center">
                        <div className="flex items-start gap-3">
                          <div className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground">
                            <ClipboardList className="size-5" />
                          </div>
                          <div className="flex flex-col gap-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-medium">{ev.name}</span>
                              <Badge
                                variant={
                                  rel === 'Hari ini' || rel === 'Besok'
                                    ? 'destructive'
                                    : 'secondary'
                                }
                              >
                                {rel}
                              </Badge>
                              {ev.course?.shortname && (
                                <Badge variant="outline">{ev.course.shortname}</Badge>
                              )}
                            </div>
                            {ev.course?.fullname && (
                              <p className="text-xs text-muted-foreground">{ev.course.fullname}</p>
                            )}
                            <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                              <CalendarClock className="size-3.5" />
                              Batas waktu: {formatUnix(ev.timesort)}
                            </p>
                          </div>
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          {ev.course?.id &&
                            (() => {
                              const matchedCourse = courses.find((c) => c.id === ev.course?.id)
                              if (!matchedCourse) return null
                              return (
                                <Button
                                  size="sm"
                                  onClick={() => openCourseWorkspace(matchedCourse, 'tugas')}
                                >
                                  Buka Kelas
                                  <ArrowRight data-icon="inline-end" />
                                </Button>
                              )
                            })()}
                          {link && (
                            <Button variant="outline" size="sm" asChild>
                              <a href={link} target="_blank" rel="noreferrer">
                                <ExternalLink data-icon="inline-start" />
                                {ev.action?.name || 'Buka'}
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
          </TabsContent>
        </Tabs>
      )}
    </div>
  )
}
