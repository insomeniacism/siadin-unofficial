import { Code2, ExternalLink } from 'lucide-react'
import { Button } from '@/components/ui/button'

const REPO_URL = 'https://github.com/insomeniacism/siadin-unofficial'

function GitHubIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden="true"
      className={className}
    >
      <path d="M12 .5C5.65.5.5 5.65.5 12c0 5.08 3.29 9.39 7.86 10.91.57.11.78-.25.78-.55 0-.27-.01-1.17-.02-2.12-3.2.7-3.88-1.36-3.88-1.36-.52-1.33-1.28-1.68-1.28-1.68-1.04-.71.08-.7.08-.7 1.15.08 1.76 1.18 1.76 1.18 1.02 1.76 2.69 1.25 3.35.96.1-.74.4-1.25.72-1.54-2.55-.29-5.23-1.28-5.23-5.68 0-1.26.45-2.28 1.18-3.09-.12-.29-.51-1.46.11-3.04 0 0 .97-.31 3.16 1.18a10.96 10.96 0 0 1 5.76 0c2.19-1.49 3.16-1.18 3.16-1.18.62 1.58.23 2.75.11 3.04.74.81 1.18 1.83 1.18 3.09 0 4.41-2.69 5.39-5.25 5.67.41.36.78 1.06.78 2.14 0 1.54-.01 2.79-.01 3.17 0 .31.21.67.79.55A11.51 11.51 0 0 0 23.5 12C23.5 5.65 18.35.5 12 .5Z" />
    </svg>
  )
}

type AppFooterProps = {
  onOpenDocs?: () => void
  compact?: boolean
}

export function AppFooter({ onOpenDocs, compact = false }: AppFooterProps) {
  return (
    <footer
      className={
        compact
          ? 'mt-6 border-t pt-4 text-center text-xs text-muted-foreground'
          : 'border-t bg-background/60 px-4 py-4 text-xs text-muted-foreground lg:px-6'
      }
    >
      <div
        className={
          compact
            ? 'flex flex-col items-center gap-2'
            : 'flex flex-col items-start justify-between gap-3 sm:flex-row sm:items-center'
        }
      >
        <div className="flex flex-col gap-0.5">
          <p className="font-medium text-foreground/90">
            SiAdin+ (Unofficial) · Proyek Open Source
          </p>
          <p>
            Kredensial diteruskan langsung ke server resmi SiAdin &amp; Kulino dan tidak disimpan di server ini.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <Button variant="outline" size="sm" className="h-7 px-2.5 text-xs" asChild>
            <a href={REPO_URL} target="_blank" rel="noreferrer">
              <GitHubIcon className="mr-1.5 size-3.5" />
              GitHub
              <ExternalLink className="ml-1 size-3 opacity-70" />
            </a>
          </Button>

          {onOpenDocs ? (
            <Button
              variant="outline"
              size="sm"
              className="h-7 px-2.5 text-xs"
              onClick={onOpenDocs}
            >
              <Code2 className="mr-1.5 size-3.5" />
              API Docs
            </Button>
          ) : (
            <Button variant="outline" size="sm" className="h-7 px-2.5 text-xs" asChild>
              <a href="/docs">
                <Code2 className="mr-1.5 size-3.5" />
                API Docs
              </a>
            </Button>
          )}
        </div>
      </div>
    </footer>
  )
}
