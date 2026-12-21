import { useCallback, useEffect, useMemo, useState } from 'react'
import { toast } from 'sonner'
import {
  ArrowLeft,
  ArrowRight,
  Award,
  Bell,
  BookOpen,
  CalendarClock,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  Download,
  ExternalLink,
  Eye,
  FileText,
  Filter,
  FolderOpen,
  GraduationCap,
  HelpCircle,
  Laptop,
  Link2,
  Link2Off,
  Loader2,
  Lock,
  MessageSquare,
  Plus,
  Search,
  Share2,
  Sparkles,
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Separator } from '@/components/ui/separator'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import {
  KulinoAssignPanel,
  type KulinoAssignStatus,
  type KulinoAssignment,
} from '@/components/kulino-assign-panel'
import { RichHtml } from '@/components/rich-html'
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
import {
  clearApiCache,
  getJson,
  kulinoFetchFileBlob,
  kulinoGet,
  kulinoLogin,
  kulinoPost,
} from '@/api'
import { KULINO_ACCENTS, courseColorIndex } from '@/lib/course-colors'
import {
  belongsToOtherClass,
  buildCourseTree,
  cleanCourseTitle,
  matchSiadinKrs,
  type KulinoContentItem,
  type KulinoModule,
  type KulinoSection,
} from '@/lib/kulino-utils'
import {
  buildKulinoOriginalUrl,
  buildSiadinShareUrl,
  parseKulinoShareParams,
  syncKulinoShareUrl,
  type KulinoShareTarget,
} from '@/lib/kulino-share'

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
  activityname?: string
  timesort?: number
  url?: string
  course?: { id: number; fullname: string; shortname: string }
  action?: { name?: string; url?: string }
}

type KulinoNotification = {
  id: number
  subject?: string
  shortenedsubject?: string
  text?: string
  fullmessage?: string
  timecreated?: number
  read?: boolean
  contexturl?: string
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

type KulinoGradeItem = {
  id: number
  cmid?: number
  itemname?: string | null
  itemtype?: string
  itemmodule?: string | null
  graderaw?: number | null
  gradeformatted?: string
  rangeformatted?: string
  percentageformatted?: string
  feedback?: string
  gradedatesubmitted?: number | null
  gradedategraded?: number | null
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
  siadinToken,
  initialCourseCode,
  onConsumeInitialCourse,
}: {
  defaultUsername?: string
  refreshKey: number
  siadinToken?: string
  initialCourseCode?: string | null
  onConsumeInitialCourse?: () => void
}) {
  const [token, setToken] = useState(() => localStorage.getItem('kulino_token') ?? '')
  const [userId, setUserId] = useState(() => localStorage.getItem('kulino_userid') ?? '')

  const [username, setUsername] = useState(defaultUsername ?? '')
  const [password, setPassword] = useState('')
  const [connecting, setConnecting] = useState(false)

  const [courses, setCourses] = useState<KulinoCourse[]>([])
  const [events, setEvents] = useState<KulinoEvent[]>([])
  const [notifications, setNotifications] = useState<KulinoNotification[]>([])
  const [siadinKrs, setSiadinKrs] = useState<Record<string, unknown>[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  const [search, setSearch] = useState('')
  const [showAllClasses, setShowAllClasses] = useState(false)
  const [selectedCourse, setSelectedCourse] = useState<KulinoCourse | null>(null)
  // Target link berbagi (?tab=kulino&course=..&module=..) yang menunggu
  // daftar kelas / isi kelas selesai dimuat untuk dibuka langsung.
  const [shareTarget, setShareTarget] = useState<KulinoShareTarget | null>(() =>
    parseKulinoShareParams(window.location.search)
  )
  const [courseTab, setCourseTab] = useState<'materi' | 'tugas' | 'forum' | 'nilai' | 'lainnya'>('materi')
  const [selectedSectionId, setSelectedSectionId] = useState<number | 'all'>('all')
  const [courseSections, setCourseSections] = useState<Record<number, KulinoSection[]>>({})
  const [courseAssigns, setCourseAssigns] = useState<Record<number, KulinoAssignment[]>>({})
  const [courseGroups, setCourseGroups] = useState<Record<number, string[]>>({})
  const [courseGrades, setCourseGrades] = useState<Record<number, KulinoGradeItem[]>>({})
  const [loadingCourseId, setLoadingCourseId] = useState<number | null>(null)

  // In-app full-width activity reader & submission workspace
  const [activeModule, setActiveModule] = useState<KulinoModule | null>(null)
  const [previewUrl, setPreviewUrl] = useState<string>('')
  const [previewMime, setPreviewMime] = useState<string>('')
  const [pageHtml, setPageHtml] = useState<string>('')
  const [activeContentIdx, setActiveContentIdx] = useState<number>(0)
  const [loadingModuleDetail, setLoadingModuleDetail] = useState(false)

  const [assignDetail, setAssignDetail] = useState<KulinoAssignment | null>(null)
  const [assignStatus, setAssignStatus] = useState<KulinoAssignStatus | null>(null)
  const [togglingCompletionId, setTogglingCompletionId] = useState<number | null>(null)

  const [forumPosts, setForumPosts] = useState<KulinoDiscussion[]>([])
  const [activeDiscussionId, setActiveDiscussionId] = useState<number | null>(null)
  const [discussionReplies, setDiscussionReplies] = useState<KulinoForumPost[]>([])
  const [loadingReplies, setLoadingReplies] = useState(false)
  const [replyText, setReplyText] = useState('')
  const [sendingReply, setSendingReply] = useState(false)
  const [showNewTopic, setShowNewTopic] = useState(false)
  const [newTopicSubject, setNewTopicSubject] = useState('')
  const [newTopicMessage, setNewTopicMessage] = useState('')
  const [creatingTopic, setCreatingTopic] = useState(false)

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
      const [cRes, eRes, nRes, krsRes] = await Promise.all([
        kulinoGet<{ data: KulinoCourse[] }>(`/kulino/courses${uidParam}`, token),
        kulinoGet<{ data: { events?: KulinoEvent[] } }>('/kulino/events', token),
        kulinoGet<{ data: { notifications?: KulinoNotification[] } }>(
          `/kulino/notifications${uidParam}`,
          token
        ).catch(() => ({ data: { notifications: [] } })),
        siadinToken
          ? getJson<{ data?: { krs?: Record<string, unknown>[] } }>('/krs', siadinToken).catch(
              () => null
            )
          : Promise.resolve(null),
      ])
      setCourses(Array.isArray(cRes.data) ? cRes.data : [])
      setEvents(Array.isArray(eRes.data?.events) ? eRes.data.events : [])
      setNotifications(Array.isArray(nRes.data?.notifications) ? nRes.data.notifications : [])
      const krsList = krsRes?.data?.krs
      if (Array.isArray(krsList)) {
        setSiadinKrs(krsList)
      }
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setLoading(false)
    }
  }, [token, userId, siadinToken])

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
    setNotifications([])
    setCourseSections({})
    setCourseGroups({})
    setCourseGrades({})
    setSelectedCourse(null)
    toast.success('Koneksi Kulino diputuskan')
  }

  const openCourseWorkspace = useCallback(
    async (
      course: KulinoCourse,
      initialTab: 'materi' | 'tugas' | 'forum' | 'nilai' | 'lainnya' = 'materi'
    ) => {
      setSelectedCourse(course)
      syncKulinoShareUrl(course.id)
      setActiveModule(null)
      setPageHtml('')
      setPreviewMime('')
      setCourseTab(initialTab)
      setSelectedSectionId('all')
      if (courseSections[course.id]) return

      setLoadingCourseId(course.id)
      const uidQuery = userId ? `&userid=${encodeURIComponent(userId)}` : ''
      try {
        const [secRes, assignRes, groupRes, gradeRes] = await Promise.all([
          kulinoGet<{ data: KulinoSection[] }>(
            `/kulino/course-contents?courseid=${course.id}`,
            token
          ),
          kulinoGet<{ data: { courses?: { assignments?: KulinoAssignment[] }[] } }>(
            `/kulino/assign?courseid=${course.id}`,
            token
          ).catch(() => ({ data: { courses: [] } })),
          kulinoGet<{ data: { groups?: { name?: string }[] } }>(
            `/kulino/groups?courseid=${course.id}${uidQuery}`,
            token
          ).catch(() => ({ data: { groups: [] } })),
          kulinoGet<{ data: { usergrades?: { gradeitems?: KulinoGradeItem[] }[] } }>(
            `/kulino/grades?courseid=${course.id}${uidQuery}`,
            token
          ).catch(() => ({ data: { usergrades: [] } })),
        ])
        setCourseSections((prev) => ({
          ...prev,
          [course.id]: Array.isArray(secRes.data) ? secRes.data : [],
        }))
        const assigns = assignRes.data?.courses?.[0]?.assignments ?? []
        setCourseAssigns((prev) => ({ ...prev, [course.id]: assigns }))
        const gNames = (groupRes.data?.groups ?? [])
          .map((g) => g.name?.trim() ?? '')
          .filter(Boolean)
        setCourseGroups((prev) => ({ ...prev, [course.id]: gNames }))
        const grades = gradeRes.data?.usergrades?.[0]?.gradeitems ?? []
        setCourseGrades((prev) => ({ ...prev, [course.id]: grades }))
      } catch (err) {
        toast.error((err as Error).message || 'Gagal memuat materi kelas')
      } finally {
        setLoadingCourseId(null)
      }
    },
    [courseSections, token, userId]
  )

  // Seamless deep-link from SiAdin WeeklySchedule / KRS directly into a Kulino course
  useEffect(() => {
    if (!initialCourseCode || courses.length === 0) return
    const targetNorm = initialCourseCode.toUpperCase().replace(/[^A-Z0-9]/g, '')
    const matched = courses.find((c) => {
      const fullNorm = c.fullname.toUpperCase().replace(/[^A-Z0-9]/g, '')
      const shortNorm = c.shortname.toUpperCase().replace(/[^A-Z0-9]/g, '')
      return fullNorm.includes(targetNorm) || shortNorm.includes(targetNorm)
    })
    if (matched) {
      openCourseWorkspace(matched, 'materi')
    } else {
      toast.info(`Kelas ${initialCourseCode} tidak ditemukan di Kulino`)
    }
    onConsumeInitialCourse?.()
  }, [initialCourseCode, courses, openCourseWorkspace, onConsumeInitialCourse])

  // Link berbagi: buka kelas tujuan begitu daftar kelas termuat.
  useEffect(() => {
    if (!shareTarget || courses.length === 0 || selectedCourse) return
    const matched = courses.find((c) => c.id === shareTarget.courseId)
    if (matched) {
      openCourseWorkspace(matched, 'materi')
    } else {
      toast.info('Kelas dari link berbagi tidak ditemukan di Kulino kamu')
      setShareTarget(null)
    }
  }, [shareTarget, courses, selectedCourse, openCourseWorkspace])

  // Link berbagi: buka modul tujuan begitu isi kelas termuat.
  useEffect(() => {
    if (!shareTarget?.moduleId || !selectedCourse) return
    if (selectedCourse.id !== shareTarget.courseId) return
    const sections = courseSections[selectedCourse.id]
    if (!sections) return
    const mod = sections
      .flatMap((sec) => sec.modules ?? [])
      .find((m) => m.id === shareTarget.moduleId)
    setShareTarget(null)
    if (mod) {
      if (mod.modname === 'assign') setCourseTab('tugas')
      openModuleInApp(mod)
    } else {
      toast.info('Materi/tugas dari link berbagi tidak ditemukan di kelas ini')
    }
    // openModuleInApp sengaja tidak jadi dependensi: cukup jalan saat isi
    // kelas tujuan pertama kali termuat.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shareTarget, selectedCourse, courseSections])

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
      clearApiCache(
        `kulino:${token}:/kulino/forum-posts?discussionid=${discussion.discussion ?? discussion.id}`
      )
      await loadDiscussionReplies(discussion.discussion ?? discussion.id)
    } catch (err) {
      toast.error((err as Error).message || 'Gagal mengirim balasan')
    } finally {
      setSendingReply(false)
    }
  }

  async function handleCreateForumTopic(e: React.FormEvent) {
    e.preventDefault()
    if (!activeModule?.instance || !newTopicSubject.trim() || !newTopicMessage.trim()) return
    setCreatingTopic(true)
    try {
      await kulinoPost(
        '/kulino/forum-new',
        {
          forumid: activeModule.instance,
          subject: newTopicSubject.trim(),
          message: newTopicMessage.trim(),
        },
        token
      )
      toast.success('Topik diskusi baru berhasil dibuat')
      setNewTopicSubject('')
      setNewTopicMessage('')
      setShowNewTopic(false)
      clearApiCache(`kulino:${token}:/kulino/forum?forumid=${activeModule.instance}`)
      const fRes = await kulinoGet<{ data: { discussions?: KulinoDiscussion[] } }>(
        `/kulino/forum?forumid=${activeModule.instance}`,
        token
      )
      setForumPosts(fRes.data?.discussions ?? [])
    } catch (err) {
      toast.error((err as Error).message || 'Gagal membuat topik baru')
    } finally {
      setCreatingTopic(false)
    }
  }

  async function copyShareLink(label: string, url: string) {
    try {
      await navigator.clipboard.writeText(url)
      toast.success(`${label} tersalin`, { description: url })
    } catch {
      toast.error('Gagal menyalin link', { description: url })
    }
  }

  // Tombol bagikan materi/tugas: dua opsi link, SiAdin+ (membuka langsung
  // modul ini di sini) dan Kulino asli.
  function renderShareMenu(mod: KulinoModule) {
    if (!selectedCourse) return null
    const siadinUrl = buildSiadinShareUrl(window.location.origin, selectedCourse.id, mod.id)
    const kulinoUrl = buildKulinoOriginalUrl(mod)
    return (
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="outline" size="sm" aria-label={`Bagikan ${mod.name}`}>
            <Share2 data-icon="inline-start" />
            Bagikan
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-72">
          <DropdownMenuLabel className="truncate">{mod.name}</DropdownMenuLabel>
          <DropdownMenuSeparator />
          <DropdownMenuItem onSelect={() => copyShareLink('Link SiAdin+', siadinUrl)}>
            <Link2 />
            <span className="flex min-w-0 flex-col">
              <span>Salin link SiAdin+</span>
              <span className="truncate text-xs text-muted-foreground">{siadinUrl}</span>
            </span>
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => copyShareLink('Link Kulino asli', kulinoUrl)}>
            <ExternalLink />
            <span className="flex min-w-0 flex-col">
              <span>Salin link Kulino asli</span>
              <span className="truncate text-xs text-muted-foreground">{kulinoUrl}</span>
            </span>
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    )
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

  function closeActiveModule() {
    if (selectedCourse) syncKulinoShareUrl(selectedCourse.id)
    setActiveModule(null)
    if (previewUrl) {
      URL.revokeObjectURL(previewUrl)
      setPreviewUrl('')
    }
    setPreviewMime('')
    setPageHtml('')
    setActiveContentIdx(0)
  }

  function isPreviewableItem(item: KulinoContentItem): { pdf: boolean; img: boolean; html: boolean } {
    const mime = item.mimetype?.toLowerCase() ?? ''
    const fname = item.filename?.toLowerCase() ?? ''
    return {
      pdf: mime.includes('pdf') || fname.endsWith('.pdf'),
      img: mime.startsWith('image/'),
      html: mime.includes('html') || fname.endsWith('.html') || fname.endsWith('.htm'),
    }
  }

  async function loadContentPreview(item: KulinoContentItem, idx: number) {
    setActiveContentIdx(idx)
    if (previewUrl) {
      URL.revokeObjectURL(previewUrl)
      setPreviewUrl('')
    }
    setPreviewMime('')
    setPageHtml('')
    if (!item.fileurl) return

    const kind = isPreviewableItem(item)
    if (!kind.pdf && !kind.img && !kind.html) return

    setLoadingModuleDetail(true)
    try {
      const blob = await kulinoFetchFileBlob(item.fileurl, token)
      if (kind.html) {
        const text = await blob.text()
        setPageHtml(text)
        setPreviewMime('text/html')
      } else {
        setPreviewUrl(URL.createObjectURL(blob))
        setPreviewMime(kind.pdf ? 'application/pdf' : item.mimetype || 'image/*')
      }
    } catch {
      // fallback to download button below
    } finally {
      setLoadingModuleDetail(false)
    }
  }

  async function openModuleInApp(mod: KulinoModule) {
    if (selectedCourse) syncKulinoShareUrl(selectedCourse.id, mod.id)
    setActiveModule(mod)
    if (previewUrl) {
      URL.revokeObjectURL(previewUrl)
      setPreviewUrl('')
    }
    setPreviewMime('')
    setPageHtml('')
    setActiveContentIdx(0)
    setAssignDetail(null)
    setAssignStatus(null)
    setForumPosts([])
    setActiveDiscussionId(null)
    setDiscussionReplies([])
    setReplyText('')
    setShowNewTopic(false)
    setNewTopicSubject('')
    setNewTopicMessage('')
    window.scrollTo({ top: 0, behavior: 'smooth' })

    if (mod.modname === 'resource' || mod.modname === 'folder' || mod.modname === 'page') {
      const contents = mod.contents ?? []
      const previewIdx = contents.findIndex((c) => {
        const k = isPreviewableItem(c)
        return Boolean(c.fileurl && (k.pdf || k.img || k.html))
      })
      if (previewIdx >= 0) {
        await loadContentPreview(contents[previewIdx], previewIdx)
      }
      return
    }

    if (mod.modname === 'assign' && selectedCourse) {
      const matched = (courseAssigns[selectedCourse.id] ?? []).find(
        (a) => a.cmid === mod.id || a.id === mod.instance
      )
      setAssignDetail(matched ?? null)
      const aid = matched?.id ?? mod.instance
      if (!aid) return
      setLoadingModuleDetail(true)
      try {
        const res = await kulinoGet<{ data: KulinoAssignStatus }>(
          `/kulino/assign-status?assignid=${aid}`,
          token
        )
        setAssignStatus(res.data ?? null)
      } catch (err) {
        toast.error((err as Error).message)
      } finally {
        setLoadingModuleDetail(false)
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
        setForumPosts(res.data?.discussions ?? [])
      } catch (err) {
        toast.error((err as Error).message)
      } finally {
        setLoadingModuleDetail(false)
      }
    }
  }

  async function refreshActiveAssignStatus() {
    const aid = assignDetail?.id ?? activeModule?.instance
    if (!aid) return
    clearApiCache(`kulino:${token}:/kulino/assign-status?assignid=${aid}`)
    const res = await kulinoGet<{ data: KulinoAssignStatus }>(
      `/kulino/assign-status?assignid=${aid}`,
      token
    )
    setAssignStatus(res.data ?? null)
  }

  async function handleToggleCompletion(mod: KulinoModule) {
    if (!selectedCourse) return
    const nextCompleted = (mod.completiondata?.state ?? 0) === 0
    setTogglingCompletionId(mod.id)
    try {
      await kulinoPost('/kulino/completion', { cmid: mod.id, completed: nextCompleted }, token)
      setCourseSections((prev) => ({
        ...prev,
        [selectedCourse.id]: (prev[selectedCourse.id] ?? []).map((sec) => ({
          ...sec,
          modules: sec.modules?.map((m) =>
            m.id === mod.id
              ? {
                  ...m,
                  completiondata: {
                    ...m.completiondata,
                    state: nextCompleted ? 1 : 0,
                    timecompleted: nextCompleted ? Math.floor(Date.now() / 1000) : 0,
                  },
                }
              : m
          ),
        })),
      }))
      if (activeModule?.id === mod.id) {
        setActiveModule((prev) =>
          prev
            ? {
                ...prev,
                completiondata: {
                  ...prev.completiondata,
                  state: nextCompleted ? 1 : 0,
                },
              }
            : prev
        )
      }
      clearApiCache(`kulino:${token}:/kulino/course-contents?courseid=${selectedCourse.id}`)
      toast.success(nextCompleted ? 'Aktivitas ditandai selesai' : 'Tanda selesai dibatalkan')
    } catch (err) {
      toast.error((err as Error).message || 'Gagal memperbarui status aktivitas')
    } finally {
      setTogglingCompletionId(null)
    }
  }

  const allMyGroups = useMemo(() => {
    const set = new Set<string>()
    for (const r of siadinKrs) {
      if (r.klpk) set.add(String(r.klpk).trim())
    }
    for (const gList of Object.values(courseGroups)) {
      for (const g of gList) set.add(g)
    }
    return Array.from(set)
  }, [siadinKrs, courseGroups])

  const filteredCourses = useMemo(() => {
    const q = search.trim().toLowerCase()
    if (!q) return courses
    return courses.filter(
      (c) => c.fullname.toLowerCase().includes(q) || c.shortname.toLowerCase().includes(q)
    )
  }, [courses, search])

  const visibleEvents = useMemo(() => {
    if (showAllClasses || allMyGroups.length === 0) return events
    return events.filter((ev) => !belongsToOtherClass(ev.name, allMyGroups))
  }, [events, showAllClasses, allMyGroups])

  const visibleNotifications = useMemo(() => {
    if (showAllClasses || allMyGroups.length === 0) return notifications
    return notifications.filter(
      (n) => !belongsToOtherClass(n.subject || n.shortenedsubject || '', allMyGroups)
    )
  }, [notifications, showAllClasses, allMyGroups])

  const avgProgress = useMemo(() => {
    const list = courses.filter((c) => typeof c.progress === 'number')
    if (list.length === 0) return null
    return Math.round(list.reduce((acc, c) => acc + (c.progress ?? 0), 0) / list.length)
  }, [courses])

  /* ---------- Not Connected State ---------- */
  if (!token) {
    return (
      <div className="mx-auto flex w-full max-w-md flex-col gap-6 py-8">
        <Card>
          <CardHeader className="text-center">
            <div className="mx-auto mb-2 flex size-12 items-center justify-center rounded-full bg-primary/10 text-primary">
              <Laptop className="size-6" />
            </div>
            <CardTitle>Hubungkan LMS Kulino</CardTitle>
            <CardDescription>
              Masuk dengan akun SiAdin/SANTUN untuk mengakses kelas, materi, tugas, nilai, dan
              forum Kulino langsung di SiAdin+.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleConnect}>
              <FieldGroup>
                <Field>
                  <FieldLabel htmlFor="k-nim">NIM / Username</FieldLabel>
                  <Input
                    id="k-nim"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="Contoh: F12.2026.00243"
                    required
                  />
                </Field>
                <Field>
                  <FieldLabel htmlFor="k-pass">Password</FieldLabel>
                  <Input
                    id="k-pass"
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Password akun Kulino / SANTUN"
                    required
                  />
                </Field>
                <Button type="submit" disabled={connecting} className="w-full">
                  {connecting && <Loader2 data-icon="inline-start" className="animate-spin" />}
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
    const rawSections = courseSections[selectedCourse.id] ?? []
    const krsInfo = matchSiadinKrs(selectedCourse, siadinKrs)
    const activeGroups = [
      ...(courseGroups[selectedCourse.id] ?? []),
      ...(krsInfo?.klpk ? [krsInfo.klpk] : []),
    ]
    const { topics, hiddenCount } = buildCourseTree(rawSections, activeGroups, showAllClasses)
    const visibleTopics =
      selectedSectionId === 'all' ? topics : topics.filter((t) => t.id === selectedSectionId)
    const isCourseLoading = loadingCourseId === selectedCourse.id
    const cleaned = cleanCourseTitle(selectedCourse.fullname)
    const pct =
      typeof selectedCourse.progress === 'number' ? Math.round(selectedCourse.progress) : null

    const allMods = topics.flatMap((t) => [
      ...t.modules.map((m) => ({ ...m, sectionName: t.name })),
      ...t.subsections.flatMap((sub) =>
        sub.modules.map((m) => ({ ...m, sectionName: `${t.name} · ${sub.name}` }))
      ),
    ])
    const assignMods = allMods.filter((m) => m.modname === 'assign')
    const forumMods = allMods.filter((m) => m.modname === 'forum')
    const otherMods = allMods.filter((m) => m.modname === 'quiz' || m.modname === 'url')
    const assignsMap = new Map(
      (courseAssigns[selectedCourse.id] ?? []).map((a) => [a.cmid, a])
    )
    const gradesList = (courseGrades[selectedCourse.id] ?? []).filter(
      (g) => g.itemname && g.itemtype !== 'course'
    )
    const gradeByCmid = new Map(
      gradesList.filter((g) => g.cmid).map((g) => [g.cmid as number, g])
    )
    const courseTotalGrade = (courseGrades[selectedCourse.id] ?? []).find(
      (g) => g.itemtype === 'course'
    )

    const navigableMods = allMods.filter((m) => m.modname !== 'quiz' && m.modname !== 'url')
    const activeModIndex = activeModule
      ? navigableMods.findIndex((m) => m.id === activeModule.id)
      : -1
    const prevMod = activeModIndex > 0 ? navigableMods[activeModIndex - 1] : null
    const nextMod =
      activeModIndex >= 0 && activeModIndex < navigableMods.length - 1
        ? navigableMods[activeModIndex + 1]
        : null

    if (activeModule) {
      const activeMeta = moduleMeta(activeModule.modname)
      const ActiveIcon = activeMeta.icon
      const activeSectionName =
        navigableMods[activeModIndex]?.sectionName ??
        allMods.find((m) => m.id === activeModule.id)?.sectionName
      const activeGrade = gradeByCmid.get(activeModule.id)
      const activeAssignMeta = assignDetail ?? assignsMap.get(activeModule.id)
      const hasFilesOrPreview =
        Boolean(activeModule.description?.trim()) ||
        Boolean(pageHtml) ||
        Boolean(previewUrl) ||
        (activeModule.contents?.length ?? 0) > 0

      return (
        <div className="flex flex-col gap-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <Button variant="outline" size="sm" onClick={closeActiveModule}>
              <ArrowLeft data-icon="inline-start" />
              Kembali ke {cleaned.title}
            </Button>

            <div className="flex flex-wrap items-center gap-2">
              {navigableMods.length > 1 && (
                <Select
                  value={String(activeModule.id)}
                  onValueChange={(val) => {
                    const target = navigableMods.find((m) => String(m.id) === val)
                    if (target) openModuleInApp(target)
                  }}
                >
                  <SelectTrigger size="sm" className="w-[180px] sm:w-[230px]">
                    <SelectValue placeholder="Pindah cepat ke modul..." />
                  </SelectTrigger>
                  <SelectContent>
                    {navigableMods.map((m) => (
                      <SelectItem key={m.id} value={String(m.id)}>
                        {moduleMeta(m.modname).label}: {m.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
              <div className="flex items-center gap-1">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={!prevMod}
                  onClick={() => prevMod && openModuleInApp(prevMod)}
                >
                  <ChevronLeft data-icon="inline-start" />
                  Sebelumnya
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={!nextMod}
                  onClick={() => nextMod && openModuleInApp(nextMod)}
                >
                  Berikutnya
                  <ChevronRight data-icon="inline-end" />
                </Button>
              </div>
              {renderShareMenu(activeModule)}
              {activeModule.url && (
                <Button variant="outline" size="sm" asChild>
                  <a href={activeModule.url} target="_blank" rel="noreferrer">
                    <ExternalLink data-icon="inline-start" />
                    Buka di Web Kulino
                  </a>
                </Button>
              )}
            </div>
          </div>

          <Card>
            <CardContent className="flex flex-col justify-between gap-4 pt-6 sm:flex-row sm:items-center">
              <div className="flex items-start gap-3.5">
                <div className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                  <ActiveIcon className="size-5" />
                </div>
                <div className="flex flex-col gap-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant="secondary">{activeMeta.label}</Badge>
                    {activeSectionName && (
                      <span className="text-xs text-muted-foreground">{activeSectionName}</span>
                    )}
                  </div>
                  <h2 className="text-xl font-bold tracking-tight sm:text-2xl">
                    {activeModule.name}
                  </h2>
                  <p className="text-xs text-muted-foreground">
                    {krsInfo?.kdmk || cleaned.code || selectedCourse.shortname} · {cleaned.title}
                  </p>
                </div>
              </div>

              <div className="flex shrink-0 flex-wrap items-center gap-2">
                {activeModule.completion === 1 && (
                  <Button
                    type="button"
                    size="sm"
                    variant={(activeModule.completiondata?.state ?? 0) > 0 ? 'secondary' : 'outline'}
                    disabled={togglingCompletionId === activeModule.id}
                    onClick={() => handleToggleCompletion(activeModule)}
                  >
                    {togglingCompletionId === activeModule.id ? (
                      <Loader2 className="animate-spin" data-icon="inline-start" />
                    ) : (
                      <CheckCircle2 data-icon="inline-start" />
                    )}
                    {(activeModule.completiondata?.state ?? 0) > 0 ? 'Selesai' : 'Tandai Selesai'}
                  </Button>
                )}
                {activeModule.modname === 'assign' && activeAssignMeta?.duedate ? (
                  <div className="flex shrink-0 flex-col items-start gap-0.5 rounded-lg border bg-muted/40 px-3.5 py-2.5 sm:items-end">
                    <span className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                      Batas Pengumpulan
                    </span>
                    <span className="text-sm font-semibold">
                      {formatUnix(activeAssignMeta.duedate)}
                    </span>
                  </div>
                ) : null}
              </div>
            </CardContent>
          </Card>

          {loadingModuleDetail && <Skeleton className="h-[420px] w-full rounded-xl" />}

          {/* Resource / Folder / Page Full Reader */}
          {(activeModule.modname === 'resource' ||
            activeModule.modname === 'folder' ||
            activeModule.modname === 'page') &&
            !loadingModuleDetail && (
              <div className="flex flex-col gap-4">
                {activeModule.description?.trim() && (
                  <Card>
                    <CardContent className="pt-6">
                      <RichHtml html={activeModule.description} />
                    </CardContent>
                  </Card>
                )}

                {pageHtml && (
                  <Card>
                    <CardHeader className="pb-2">
                      <CardTitle className="text-sm">Konten Halaman</CardTitle>
                    </CardHeader>
                    <CardContent>
                      <RichHtml html={pageHtml} />
                    </CardContent>
                  </Card>
                )}

                {previewUrl && previewMime.includes('pdf') && (
                  <iframe
                    title={activeModule.name}
                    src={previewUrl}
                    className="h-[75vh] min-h-[540px] w-full rounded-xl border bg-white"
                  />
                )}

                {previewUrl && previewMime.startsWith('image/') && (
                  <div className="flex justify-center rounded-xl border bg-muted/20 p-4">
                    <img
                      src={previewUrl}
                      alt={activeModule.name}
                      className="max-h-[75vh] w-full rounded-lg object-contain"
                    />
                  </div>
                )}

                {(activeModule.contents?.length ?? 0) > 0 && (
                  <Card>
                    <CardHeader className="pb-3">
                      <CardTitle className="text-sm">Berkas &amp; Lampiran Materi</CardTitle>
                      <CardDescription>
                        {activeModule.contents?.length} berkas tersedia
                      </CardDescription>
                    </CardHeader>
                    <CardContent className="flex flex-col gap-2">
                      {(activeModule.contents ?? []).map((item, idx) => {
                        const kind = isPreviewableItem(item)
                        const canPreview = Boolean(item.fileurl && (kind.pdf || kind.img || kind.html))
                        const isActivePreview = idx === activeContentIdx && (Boolean(previewUrl) || Boolean(pageHtml))
                        return (
                          <div
                            key={idx}
                            className={`flex flex-wrap items-center justify-between gap-3 rounded-lg border p-3 ${
                              isActivePreview ? 'border-primary/40 bg-primary/5' : ''
                            }`}
                          >
                            <div className="flex min-w-0 flex-col gap-0.5">
                              <span className="truncate text-sm font-medium">
                                {item.filename || 'Berkas'}
                              </span>
                              <span className="text-xs text-muted-foreground">
                                {formatBytes(item.filesize)}
                              </span>
                            </div>
                            <div className="flex items-center gap-2">
                              {canPreview && (
                                <Button
                                  variant={isActivePreview ? 'secondary' : 'outline'}
                                  size="sm"
                                  onClick={() => loadContentPreview(item, idx)}
                                >
                                  <Eye data-icon="inline-start" />
                                  {isActivePreview ? 'Sedang Ditampilkan' : 'Pratinjau'}
                                </Button>
                              )}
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
                          </div>
                        )
                      })}
                    </CardContent>
                  </Card>
                )}

                {!hasFilesOrPreview && (
                  <Card className="border-dashed">
                    <CardContent className="flex flex-col items-center justify-center gap-3 py-12 text-center">
                      <BookOpen className="size-6 text-muted-foreground" />
                      <p className="text-sm text-muted-foreground">
                        Konten modul ini tidak menyediakan berkas langsung dari API.
                      </p>
                      {activeModule.url && (
                        <Button variant="outline" size="sm" asChild>
                          <a href={activeModule.url} target="_blank" rel="noreferrer">
                            <ExternalLink data-icon="inline-start" />
                            Buka di Web Kulino
                          </a>
                        </Button>
                      )}
                    </CardContent>
                  </Card>
                )}
              </div>
            )}

          {/* Assignment 2-Column Workspace */}
          {activeModule.modname === 'assign' && !loadingModuleDetail && (
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
              <div className="flex flex-col gap-4 lg:col-span-7">
                <Card>
                  <CardHeader className="pb-3">
                    <CardTitle className="text-base">Instruksi Tugas</CardTitle>
                    {activeAssignMeta?.duedate ? (
                      <CardDescription>
                        Batas waktu: {formatUnix(activeAssignMeta.duedate)}
                      </CardDescription>
                    ) : null}
                  </CardHeader>
                  <CardContent>
                    {assignDetail?.intro || activeModule.description ? (
                      <RichHtml html={assignDetail?.intro || activeModule.description} />
                    ) : (
                      <p className="text-sm text-muted-foreground">
                        Tidak ada instruksi tertulis pada tugas ini.
                      </p>
                    )}
                  </CardContent>
                </Card>

                {(assignDetail?.introattachments?.length ?? 0) > 0 && (
                  <Card>
                    <CardHeader className="pb-3">
                      <CardTitle className="text-sm">Lampiran Soal</CardTitle>
                    </CardHeader>
                    <CardContent className="flex flex-col gap-2">
                      {assignDetail?.introattachments?.map((att, idx) => (
                        <div
                          key={idx}
                          className="flex items-center justify-between gap-2 rounded-lg border p-3"
                        >
                          <span className="truncate text-sm font-medium">{att.filename}</span>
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
                    </CardContent>
                  </Card>
                )}

                {(assignStatus?.feedback?.gradefordisplay || activeGrade?.feedback) && (
                  <Card>
                    <CardHeader className="pb-2">
                      <div className="flex items-center justify-between gap-2">
                        <CardTitle className="text-sm">Nilai &amp; Umpan Balik</CardTitle>
                        {assignStatus?.feedback?.gradefordisplay && (
                          <Badge variant="secondary">
                            {htmlToPlainText(assignStatus.feedback.gradefordisplay)}
                          </Badge>
                        )}
                      </div>
                    </CardHeader>
                    {activeGrade?.feedback && (
                      <CardContent>
                        <RichHtml html={activeGrade.feedback} />
                      </CardContent>
                    )}
                  </Card>
                )}
              </div>

              <div className="lg:col-span-5">
                {(assignDetail?.id ?? activeModule.instance) ? (
                  <KulinoAssignPanel
                    token={token}
                    assignId={assignDetail?.id ?? (activeModule.instance as number)}
                    cmid={activeModule.id}
                    courseTitle={cleaned.title}
                    courseCode={krsInfo?.kdmk || cleaned.code || selectedCourse.shortname}
                    assignName={activeModule.name}
                    nim={defaultUsername || username}
                    assignDetail={assignDetail}
                    assignStatus={assignStatus}
                    onRefreshStatus={refreshActiveAssignStatus}
                    onDownloadFile={handleDownloadFile}
                  />
                ) : null}
              </div>
            </div>
          )}

          {/* Forum Discussions Full Stream */}
          {activeModule.modname === 'forum' && !loadingModuleDetail && (
            <div className="flex flex-col gap-4">
              {activeModule.description?.trim() && (
                <Card>
                  <CardContent className="pt-6">
                    <RichHtml html={activeModule.description} />
                  </CardContent>
                </Card>
              )}

              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-medium text-muted-foreground">
                  {forumPosts.length} topik diskusi
                </span>
                {activeModule.instance && (
                  <Button
                    size="sm"
                    variant={showNewTopic ? 'secondary' : 'outline'}
                    onClick={() => setShowNewTopic((v) => !v)}
                  >
                    <Plus data-icon="inline-start" />
                    Topik Baru
                  </Button>
                )}
              </div>

              {showNewTopic && (
                <Card>
                  <CardContent className="pt-6">
                    <form onSubmit={handleCreateForumTopic} className="flex flex-col gap-3">
                      <Input
                        placeholder="Judul topik diskusi..."
                        value={newTopicSubject}
                        onChange={(e) => setNewTopicSubject(e.target.value)}
                        required
                      />
                      <textarea
                        rows={4}
                        placeholder="Tulis pesan topik baru..."
                        value={newTopicMessage}
                        onChange={(e) => setNewTopicMessage(e.target.value)}
                        required
                        className="w-full rounded-md border bg-background px-3 py-2 text-sm outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/40"
                      />
                      <div className="flex justify-end gap-2">
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          onClick={() => setShowNewTopic(false)}
                        >
                          Batal
                        </Button>
                        <Button
                          type="submit"
                          size="sm"
                          disabled={
                            creatingTopic || !newTopicSubject.trim() || !newTopicMessage.trim()
                          }
                        >
                          {creatingTopic ? 'Membuat...' : 'Posting Topik'}
                        </Button>
                      </div>
                    </form>
                  </CardContent>
                </Card>
              )}

              {forumPosts.length === 0 ? (
                <Card className="border-dashed">
                  <CardContent className="py-12 text-center text-sm text-muted-foreground">
                    Belum ada topik pengumuman atau diskusi.
                  </CardContent>
                </Card>
              ) : (
                <div className="flex flex-col gap-4">
                  {forumPosts.map((post) => {
                    const discId = post.discussion ?? post.id
                    const isExpanded = activeDiscussionId === discId
                    return (
                      <Card key={post.id}>
                        <CardHeader className="pb-3">
                          <div className="flex items-start justify-between gap-3">
                            <div className="flex flex-col gap-1">
                              <CardTitle className="text-base">{post.name}</CardTitle>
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
                              {isExpanded ? 'Tutup Diskusi' : 'Balas / Diskusi'}
                            </Button>
                          </div>
                        </CardHeader>
                        {post.message && (
                          <CardContent>
                            <RichHtml html={post.message} />
                          </CardContent>
                        )}
                        {isExpanded && (
                          <CardContent className="flex flex-col gap-3 border-t pt-4">
                            {loadingReplies ? (
                              <Skeleton className="h-20 w-full rounded-md" />
                            ) : (
                              <div className="flex flex-col gap-2.5">
                                {discussionReplies.slice(1).map((rep) => (
                                  <div
                                    key={rep.id}
                                    className="rounded-lg border bg-muted/40 p-3.5"
                                  >
                                    <p className="text-xs font-semibold text-foreground">
                                      {rep.author?.fullname || 'Mahasiswa'} ·{' '}
                                      <span className="font-normal text-muted-foreground">
                                        {formatUnix(rep.timecreated)}
                                      </span>
                                    </p>
                                    {rep.message && (
                                      <RichHtml html={rep.message} className="mt-2 text-sm" />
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
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      )
    }

    const renderModuleRow = (mod: KulinoModule) => {
      const meta = moduleMeta(mod.modname)
      const Icon = meta.icon
      const isExternalOnly = mod.modname === 'quiz' || mod.modname === 'url'
      const isLocked = mod.uservisible === false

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
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="truncate text-sm font-medium">{mod.name}</span>
                {isLocked && (
                  <Badge variant="outline" className="text-[10px]">
                    <Lock className="mr-1 size-3" />
                    Terkunci / Kelas Lain
                  </Badge>
                )}
              </div>
              <span className="text-xs text-muted-foreground">{meta.label}</span>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            {mod.completion === 1 && (
              <Button
                type="button"
                variant={(mod.completiondata?.state ?? 0) > 0 ? 'secondary' : 'ghost'}
                size="sm"
                className="h-8 px-2.5 text-xs"
                disabled={togglingCompletionId === mod.id}
                onClick={() => handleToggleCompletion(mod)}
              >
                {togglingCompletionId === mod.id ? (
                  <Loader2 className="mr-1 size-3.5 animate-spin" />
                ) : (
                  <CheckCircle2 className="mr-1 size-3.5" />
                )}
                {(mod.completiondata?.state ?? 0) > 0 ? 'Selesai' : 'Tandai'}
              </Button>
            )}
            {renderShareMenu(mod)}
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
              <Button variant="outline" size="sm" onClick={() => openModuleInApp(mod)}>
                <Eye data-icon="inline-start" />
                Lihat
              </Button>
            )}
          </div>
        </div>
      )
    }

    return (
      <div className="flex flex-col gap-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              syncKulinoShareUrl(null)
              setSelectedCourse(null)
            }}
          >
            <ArrowLeft data-icon="inline-start" />
            Semua Kelas
          </Button>
          <div className="flex flex-wrap items-center gap-2">
            {(hiddenCount > 0 || showAllClasses) && (
              <Button
                variant={showAllClasses ? 'secondary' : 'outline'}
                size="sm"
                onClick={() => setShowAllClasses((s) => !s)}
              >
                <Filter data-icon="inline-start" />
                {showAllClasses
                  ? 'Tampilkan Semua (Aktif)'
                  : `Khusus Kelasku (${hiddenCount} disembunyikan)`}
              </Button>
            )}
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
        </div>

        <Card className="bg-primary text-primary-foreground">
          <CardContent className="flex flex-col justify-between gap-4 pt-6 sm:flex-row sm:items-center">
            <div className="flex flex-col gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant="secondary" className="font-mono">
                  {krsInfo?.kdmk || cleaned.code || selectedCourse.shortname}
                </Badge>
                {activeGroups[0] && (
                  <Badge className="border border-white/25 bg-white/15 font-mono text-white hover:bg-white/20">
                    Kelompok {activeGroups[0]}
                  </Badge>
                )}
                {krsInfo?.sks ? (
                  <Badge className="border border-white/25 bg-white/15 text-white hover:bg-white/20">
                    {krsInfo.sks} SKS
                  </Badge>
                ) : null}
              </div>
              <h2 className="text-xl font-bold tracking-tight sm:text-2xl">{cleaned.title}</h2>
              {krsInfo && krsInfo.schedules.length > 0 && (
                <p className="text-xs text-primary-foreground/80">
                  {krsInfo.schedules.join(' · ')}
                  {krsInfo.prsn_hadir !== null ? ` · Kehadiran ${krsInfo.prsn_hadir.toFixed(1)}%` : ''}
                </p>
              )}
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
        ) : (
          <Tabs
            value={courseTab}
            onValueChange={(v) =>
              setCourseTab(v as 'materi' | 'tugas' | 'forum' | 'nilai' | 'lainnya')
            }
          >
            <TabsList className="w-full sm:w-fit">
              <TabsTrigger value="materi">Materi &amp; Topik ({topics.length})</TabsTrigger>
              <TabsTrigger value="tugas">Tugas ({assignMods.length})</TabsTrigger>
              <TabsTrigger value="forum">Forum ({forumMods.length})</TabsTrigger>
              <TabsTrigger value="nilai">Nilai ({gradesList.length})</TabsTrigger>
              <TabsTrigger value="lainnya">Kuis &amp; Link ({otherMods.length})</TabsTrigger>
            </TabsList>

            <TabsContent value="materi" className="mt-4">
              {topics.length === 0 ? (
                <Card className="border-dashed">
                  <CardContent className="flex flex-col items-center justify-center gap-2 py-12 text-center">
                    <FolderOpen className="size-6 text-muted-foreground" />
                    <p className="font-medium">Belum ada materi untuk kelasmu di bagian ini</p>
                    {hiddenCount > 0 && !showAllClasses && (
                      <Button variant="outline" size="sm" onClick={() => setShowAllClasses(true)}>
                        Tampilkan {hiddenCount} item yang terfilter
                      </Button>
                    )}
                  </CardContent>
                </Card>
              ) : (
                <div className="grid grid-cols-1 gap-6 lg:grid-cols-4">
                  <Card className="h-fit lg:col-span-1">
                    <CardHeader className="pb-3">
                      <CardTitle className="text-sm">Daftar Topik</CardTitle>
                      <CardDescription>{topics.length} topik tersedia</CardDescription>
                    </CardHeader>
                    <CardContent className="flex flex-col gap-1">
                      <Button
                        variant={selectedSectionId === 'all' ? 'secondary' : 'ghost'}
                        size="sm"
                        className="justify-between"
                        onClick={() => setSelectedSectionId('all')}
                      >
                        <span className="truncate">Semua Topik</span>
                        <Badge variant="outline">{topics.length}</Badge>
                      </Button>
                      <Separator className="my-1" />
                      {topics.map((topic) => {
                        const count =
                          topic.modules.length +
                          topic.subsections.reduce((acc, s) => acc + s.modules.length, 0)
                        return (
                          <Button
                            key={topic.id}
                            variant={selectedSectionId === topic.id ? 'secondary' : 'ghost'}
                            size="sm"
                            className="justify-between"
                            onClick={() => setSelectedSectionId(topic.id)}
                          >
                            <span className="truncate">{topic.name}</span>
                            <span className="text-xs text-muted-foreground">{count}</span>
                          </Button>
                        )
                      })}
                    </CardContent>
                  </Card>

                  <div className="flex flex-col gap-4 lg:col-span-3">
                    {visibleTopics.map((topic) => (
                      <Card key={topic.id}>
                        <CardHeader className="pb-3">
                          <div className="flex items-center justify-between gap-2">
                            <CardTitle className="text-base">{topic.name}</CardTitle>
                            <Badge variant="outline">
                              {topic.modules.length +
                                topic.subsections.reduce((a, s) => a + s.modules.length, 0)}{' '}
                              item
                            </Badge>
                          </div>
                          {topic.summaryText && (
                            <RichHtml
                              html={topic.summaryHtml || topic.summaryText}
                              className="mt-1 text-sm text-muted-foreground"
                            />
                          )}
                        </CardHeader>
                        <CardContent className="flex flex-col gap-3">
                          {(topic.notesHtml.length > 0 ? topic.notesHtml : topic.notes).map(
                            (note, idx) => (
                              <div
                                key={idx}
                                className="rounded-lg border border-dashed bg-muted/35 px-3.5 py-2.5"
                              >
                                <RichHtml html={note} className="text-xs text-muted-foreground" />
                              </div>
                            )
                          )}

                          {topic.modules.map((mod) => renderModuleRow(mod))}

                          {topic.subsections.map((sub) => (
                            <div
                              key={sub.id}
                              className="flex flex-col gap-2 rounded-xl border bg-muted/20 p-3"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                                  {sub.name}
                                </span>
                                <Badge variant="outline" className="text-[10px]">
                                  {sub.modules.length}
                                </Badge>
                              </div>
                              <div className="flex flex-col gap-2">
                                {sub.modules.map((m) => renderModuleRow(m))}
                              </div>
                            </div>
                          ))}
                        </CardContent>
                      </Card>
                    ))}
                  </div>
                </div>
              )}
            </TabsContent>

            <TabsContent value="tugas" className="mt-4">
              {assignMods.length === 0 ? (
                <Card className="border-dashed">
                  <CardContent className="flex flex-col items-center justify-center gap-2 py-12 text-center">
                    <ClipboardList className="size-6 text-muted-foreground" />
                    <p className="font-medium">Belum ada tugas untuk kelasmu di mata kuliah ini</p>
                  </CardContent>
                </Card>
              ) : (
                <div className="grid gap-3 md:grid-cols-2">
                  {assignMods.map((mod) => {
                    const detail = assignsMap.get(mod.id)
                    const grade = gradeByCmid.get(mod.id)
                    return (
                      <Card key={mod.id}>
                        <CardHeader className="pb-2">
                          <div className="flex items-start justify-between gap-2">
                            <CardDescription>{mod.sectionName}</CardDescription>
                            {grade?.gradeformatted && grade.gradeformatted !== '-' && (
                              <Badge variant="secondary">Nilai: {htmlToPlainText(grade.gradeformatted)}</Badge>
                            )}
                          </div>
                          <CardTitle className="text-base">{mod.name}</CardTitle>
                        </CardHeader>
                        <CardContent className="flex items-center justify-between gap-2 pt-2">
                          <span className="text-xs text-muted-foreground">
                            {detail?.duedate
                              ? `Batas: ${formatUnix(detail.duedate)}`
                              : 'Tidak ada batas waktu'}
                          </span>
                          <div className="flex items-center gap-2">
                            {renderShareMenu(mod)}
                            <Button size="sm" onClick={() => openModuleInApp(mod)}>
                              <Eye data-icon="inline-start" />
                              Buka &amp; Kumpulkan
                            </Button>
                          </div>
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

            <TabsContent value="nilai" className="mt-4">
              {gradesList.length === 0 ? (
                <Card className="border-dashed">
                  <CardContent className="flex flex-col items-center justify-center gap-2 py-12 text-center">
                    <Award className="size-6 text-muted-foreground" />
                    <p className="font-medium">Belum ada item nilai di kelas ini</p>
                    <p className="text-sm text-muted-foreground">
                      Nilai tugas atau kuis yang dinilai dosen di Kulino akan tampil di sini.
                    </p>
                  </CardContent>
                </Card>
              ) : (
                <Card>
                  <CardHeader className="flex flex-row items-center justify-between gap-2">
                    <div>
                      <CardTitle className="text-base">Rekap Nilai Kulino</CardTitle>
                      <CardDescription>{gradesList.length} item penilaian</CardDescription>
                    </div>
                    {courseTotalGrade?.gradeformatted && courseTotalGrade.gradeformatted !== '-' && (
                      <Badge variant="secondary">
                        Total: {htmlToPlainText(courseTotalGrade.gradeformatted)}
                      </Badge>
                    )}
                  </CardHeader>
                  <CardContent>
                    {/* Mobile list */}
                    <ul className="flex flex-col divide-y md:hidden">
                      {gradesList.map((g) => (
                        <li key={g.id} className="flex flex-col gap-1 py-2.5">
                          <div className="flex items-start justify-between gap-3">
                            <span className="min-w-0 flex-1 text-sm font-medium leading-snug break-words">
                              {htmlToPlainText(g.itemname ?? '')}
                            </span>
                            <span className="shrink-0 text-sm font-semibold tabular-nums">
                              {htmlToPlainText(g.gradeformatted || '—')}
                            </span>
                          </div>
                          <div className="flex flex-wrap items-center justify-between gap-x-3 text-xs text-muted-foreground">
                            <span>Rentang {htmlToPlainText(g.rangeformatted || '—')}</span>
                            <span className="tabular-nums">
                              {htmlToPlainText(g.percentageformatted || '—')}
                            </span>
                          </div>
                          {g.feedback && (
                            <RichHtml html={g.feedback} className="text-xs text-muted-foreground" />
                          )}
                        </li>
                      ))}
                    </ul>

                    <div className="hidden md:block">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>Item Penilaian</TableHead>
                          <TableHead>Rentang</TableHead>
                          <TableHead className="text-right">Nilai</TableHead>
                          <TableHead className="text-right">Persentase</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {gradesList.map((g) => (
                          <TableRow key={g.id}>
                            <TableCell>
                              <div className="flex flex-col gap-0.5">
                                <span className="font-medium">{htmlToPlainText(g.itemname ?? '')}</span>
                                {g.feedback && (
                                  <RichHtml
                                    html={g.feedback}
                                    className="text-xs text-muted-foreground"
                                  />
                                )}
                              </div>
                            </TableCell>
                            <TableCell className="text-xs text-muted-foreground">
                              {htmlToPlainText(g.rangeformatted || '—')}
                            </TableCell>
                            <TableCell className="text-right font-medium tabular-nums">
                              {htmlToPlainText(g.gradeformatted || '—')}
                            </TableCell>
                            <TableCell className="text-right text-xs text-muted-foreground tabular-nums">
                              {htmlToPlainText(g.percentageformatted || '—')}
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                    </div>
                  </CardContent>
                </Card>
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
        )}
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
            Ruang belajar terpadu untuk kelas, materi, tugas, nilai, dan forum Kulino
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {allMyGroups.length > 0 && (
            <Button
              variant={showAllClasses ? 'secondary' : 'outline'}
              size="sm"
              onClick={() => setShowAllClasses((s) => !s)}
            >
              <Filter data-icon="inline-start" />
              {showAllClasses ? 'Tampilkan Semua Kelas' : 'Khusus Kelasku'}
            </Button>
          )}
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
            {loading ? (
              <Skeleton className="my-1 h-7 w-12" />
            ) : (
              <p className="text-2xl font-bold tabular-nums">{courses.length}</p>
            )}
            <p className="text-xs text-muted-foreground">Mata kuliah aktif di Kulino</p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardDescription>Agenda &amp; Tugas</CardDescription>
            <CalendarClock className="size-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            {loading ? (
              <Skeleton className="my-1 h-7 w-12" />
            ) : (
              <p className="text-2xl font-bold tabular-nums">{visibleEvents.length}</p>
            )}
            <p className="text-xs text-muted-foreground">
              {showAllClasses ? 'Semua tenggat di Kulino' : 'Tenggat khusus kelasmu'}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardDescription>Rata-rata Progres</CardDescription>
            <Sparkles className="size-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            {loading ? (
              <Skeleton className="my-1 h-7 w-14" />
            ) : (
              <p className="text-2xl font-bold tabular-nums">
                {avgProgress !== null ? `${avgProgress}%` : '—'}
              </p>
            )}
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
            <Card key={i} className="flex flex-col justify-between overflow-hidden pt-0">
              <Skeleton className="h-1.5 w-full rounded-none" />
              <CardHeader className="gap-2 pt-4">
                <div className="flex items-center justify-between gap-2">
                  <Skeleton className="h-5 w-24 rounded-full" />
                  <Skeleton className="h-5 w-10 rounded-full" />
                </div>
                <Skeleton className="h-5 w-full" />
                <Skeleton className="h-5 w-3/4" />
              </CardHeader>
              <CardContent className="flex flex-col gap-2">
                <Skeleton className="h-3 w-28" />
                <Skeleton className="h-1.5 w-full rounded-full" />
              </CardContent>
              <CardFooter className="border-t pt-4">
                <Skeleton className="h-8 w-full rounded-md" />
              </CardFooter>
            </Card>
          ))}
        </div>
      ) : (
        <Tabs defaultValue="courses">
          <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
            <TabsList className="w-full sm:w-fit">
              <TabsTrigger value="courses">Kelas Saya ({courses.length})</TabsTrigger>
              <TabsTrigger value="events">Deadline &amp; Tugas ({visibleEvents.length})</TabsTrigger>
              <TabsTrigger value="notifications">
                Notifikasi ({visibleNotifications.length})
              </TabsTrigger>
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
                  const cleaned = cleanCourseTitle(c.fullname)
                  const krsInfo = matchSiadinKrs(c, siadinKrs)
                  const accent =
                    KULINO_ACCENTS[
                      courseColorIndex(
                        krsInfo?.kdmk || cleaned.code || cleaned.title,
                        KULINO_ACCENTS.length
                      )
                    ]

                  return (
                    <Card
                      key={c.id}
                      className="flex flex-col justify-between overflow-hidden pt-0 transition-all hover:border-primary/40 hover:shadow-md"
                    >
                      <div className={`h-1.5 w-full ${accent}`} />
                      <CardHeader className="gap-2 pt-4">
                        <div className="flex flex-wrap items-center justify-between gap-1.5">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <Badge variant="outline" className="font-mono text-[11px]">
                              {krsInfo?.kdmk || cleaned.code || c.shortname}
                            </Badge>
                            {krsInfo?.klpk && (
                              <Badge variant="secondary" className="font-mono text-[11px]">
                                {krsInfo.klpk}
                              </Badge>
                            )}
                          </div>
                          {pct !== null && (
                            <Badge variant={c.completed ? 'secondary' : 'outline'}>
                              {pct}%
                            </Badge>
                          )}
                        </div>
                        <CardTitle className="line-clamp-2 text-base leading-snug">
                          {cleaned.title}
                        </CardTitle>
                      </CardHeader>

                      <CardContent className="flex flex-col gap-2.5">
                        {krsInfo && krsInfo.schedules.length > 0 && (
                          <p className="line-clamp-2 text-xs text-muted-foreground">
                            {krsInfo.schedules.join(' · ')}
                          </p>
                        )}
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
                            Klik Masuk Kelas untuk melihat topik &amp; materi.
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
            {visibleEvents.length === 0 ? (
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
                {visibleEvents.map((ev) => {
                  const link = ev.action?.url || ev.url
                  const rel = formatRelativeDay(ev.timesort)
                  const cleanedEvCourse = ev.course?.fullname
                    ? cleanCourseTitle(ev.course.fullname).title
                    : ''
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
                                <Badge variant="outline" className="font-mono text-[11px]">
                                  {ev.course.shortname}
                                </Badge>
                              )}
                            </div>
                            {cleanedEvCourse && (
                              <p className="text-xs text-muted-foreground">{cleanedEvCourse}</p>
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

          <TabsContent value="notifications" className="mt-4">
            {visibleNotifications.length === 0 ? (
              <Card className="border-dashed">
                <CardContent className="flex flex-col items-center justify-center gap-2 py-12 text-center">
                  <Bell className="size-6 text-muted-foreground" />
                  <p className="font-medium">Belum ada notifikasi Kulino</p>
                  <p className="text-sm text-muted-foreground">
                    Pengingat deadline tugas dan aktivitas kelas akan muncul di sini.
                  </p>
                </CardContent>
              </Card>
            ) : (
              <div className="flex flex-col gap-3">
                {visibleNotifications.map((n) => (
                  <Card key={n.id}>
                    <CardContent className="flex flex-col justify-between gap-3 py-4 sm:flex-row sm:items-center">
                      <div className="flex items-start gap-3">
                        <div className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                          <Bell className="size-4" />
                        </div>
                        <div className="flex flex-col gap-1">
                          <p className="text-sm font-medium">
                            {n.subject || n.shortenedsubject || 'Notifikasi Kulino'}
                          </p>
                          {n.timecreated && (
                            <p className="text-xs text-muted-foreground">
                              {formatUnix(n.timecreated)}
                            </p>
                          )}
                        </div>
                      </div>
                      {n.contexturl && (
                        <Button variant="outline" size="sm" asChild>
                          <a href={n.contexturl} target="_blank" rel="noreferrer">
                            <ExternalLink data-icon="inline-start" />
                            Lihat
                          </a>
                        </Button>
                      )}
                    </CardContent>
                  </Card>
                ))}
              </div>
            )}
          </TabsContent>
        </Tabs>
      )}
    </div>
  )
}
