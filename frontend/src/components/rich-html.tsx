import { useMemo } from 'react'

import { cn } from '@/lib/utils'

const ALLOWED_TAGS = new Set([
  'p',
  'br',
  'div',
  'span',
  'strong',
  'b',
  'em',
  'i',
  'u',
  's',
  'del',
  'ins',
  'sub',
  'sup',
  'a',
  'ul',
  'ol',
  'li',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'blockquote',
  'pre',
  'code',
  'hr',
  'table',
  'thead',
  'tbody',
  'tfoot',
  'tr',
  'th',
  'td',
  'img',
  'figure',
  'figcaption',
])

const DROP_WITH_CONTENT_TAGS = new Set([
  'script',
  'style',
  'iframe',
  'object',
  'embed',
  'noscript',
  'template',
  'svg',
  'math',
  'form',
  'input',
  'button',
  'textarea',
  'select',
])

const BLOCK_HTML_RE = /<(?:p|div|br|ul|ol|li|h[1-6]|table|blockquote|pre|hr)\b/i
const URL_RE = /(https?:\/\/[^\s<>"'`]+)/g

function isSafeUrl(raw: string, allowMailTel: boolean): string | null {
  const trimmed = raw.trim()
  if (!trimmed) return null
  try {
    const parsed = new URL(trimmed, 'https://kulino.dinus.ac.id')
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.href
    }
    if (allowMailTel && (parsed.protocol === 'mailto:' || parsed.protocol === 'tel:')) {
      return trimmed
    }
  } catch {
    return null
  }
  return null
}

function linkifyTextNode(doc: Document, text: string): DocumentFragment {
  const frag = doc.createDocumentFragment()
  let lastIndex = 0

  URL_RE.lastIndex = 0
  let match: RegExpExecArray | null
  while ((match = URL_RE.exec(text)) !== null) {
    let url = match[1]
    const start = match.index

    // Strip trailing sentence punctuation that is rarely part of the URL
    let trailing = ''
    while (url.length > 0 && /[.,;:!?)]$/.test(url)) {
      const ch = url[url.length - 1]
      if (ch === ')' && (url.match(/\(/g)?.length ?? 0) >= (url.match(/\)/g)?.length ?? 0)) {
        break
      }
      trailing = ch + trailing
      url = url.slice(0, -1)
    }

    if (start > lastIndex) {
      frag.appendChild(doc.createTextNode(text.slice(lastIndex, start)))
    }

    const safeHref = isSafeUrl(url, false)
    if (safeHref) {
      const a = doc.createElement('a')
      a.setAttribute('href', safeHref)
      a.setAttribute('target', '_blank')
      a.setAttribute('rel', 'noopener noreferrer')
      a.textContent = url
      frag.appendChild(a)
    } else {
      frag.appendChild(doc.createTextNode(url))
    }

    if (trailing) {
      frag.appendChild(doc.createTextNode(trailing))
    }

    lastIndex = match.index + match[1].length
  }

  if (lastIndex < text.length) {
    frag.appendChild(doc.createTextNode(text.slice(lastIndex)))
  }

  return frag
}

function sanitizeNode(doc: Document, node: Node, insideAnchor: boolean): Node | null {
  if (node.nodeType === Node.TEXT_NODE) {
    const text = node.textContent ?? ''
    if (!text) return null
    if (!insideAnchor && URL_RE.test(text)) {
      return linkifyTextNode(doc, text)
    }
    return doc.createTextNode(text)
  }

  if (node.nodeType !== Node.ELEMENT_NODE) {
    return null
  }

  const el = node as Element
  const tag = el.tagName.toLowerCase()

  if (DROP_WITH_CONTENT_TAGS.has(tag)) {
    return null
  }

  // Unwrap unknown or legacy styling wrappers like <font> while keeping inner content
  if (!ALLOWED_TAGS.has(tag)) {
    const frag = doc.createDocumentFragment()
    el.childNodes.forEach((child) => {
      const clean = sanitizeNode(doc, child, insideAnchor)
      if (clean) frag.appendChild(clean)
    })
    return frag
  }

  if (tag === 'a') {
    const safeHref = isSafeUrl(el.getAttribute('href') ?? '', true)
    if (!safeHref) {
      const span = doc.createElement('span')
      el.childNodes.forEach((child) => {
        const clean = sanitizeNode(doc, child, true)
        if (clean) span.appendChild(clean)
      })
      return span
    }
    const cleanA = doc.createElement('a')
    cleanA.setAttribute('href', safeHref)
    cleanA.setAttribute('target', '_blank')
    cleanA.setAttribute('rel', 'noopener noreferrer')
    const title = el.getAttribute('title')
    if (title) cleanA.setAttribute('title', title)
    el.childNodes.forEach((child) => {
      const clean = sanitizeNode(doc, child, true)
      if (clean) cleanA.appendChild(clean)
    })
    return cleanA
  }

  if (tag === 'img') {
    const safeSrc = isSafeUrl(el.getAttribute('src') ?? '', false)
    if (!safeSrc) return null
    const cleanImg = doc.createElement('img')
    cleanImg.setAttribute('src', safeSrc)
    cleanImg.setAttribute('loading', 'lazy')
    const alt = el.getAttribute('alt')
    if (alt) cleanImg.setAttribute('alt', alt)
    return cleanImg
  }

  const cleanEl = doc.createElement(tag)
  if (tag === 'td' || tag === 'th') {
    const colspan = el.getAttribute('colspan')
    const rowspan = el.getAttribute('rowspan')
    if (colspan && /^\d+$/.test(colspan)) cleanEl.setAttribute('colspan', colspan)
    if (rowspan && /^\d+$/.test(rowspan)) cleanEl.setAttribute('rowspan', rowspan)
  }

  el.childNodes.forEach((child) => {
    const clean = sanitizeNode(doc, child, insideAnchor)
    if (clean) cleanEl.appendChild(clean)
  })

  return cleanEl
}

export function sanitizeRichHtml(rawHtml?: string | null): string {
  const input = (rawHtml ?? '').trim()
  if (!input) return ''

  // Preserve explicit line breaks when upstream sends plain text without block HTML tags
  const normalized = !BLOCK_HTML_RE.test(input)
    ? input.replace(/\r\n/g, '\n').replace(/\n/g, '<br />')
    : input

  const parser = new DOMParser()
  const parsed = parser.parseFromString(normalized, 'text/html')
  const outDoc = document.implementation.createHTMLDocument('')
  const container = outDoc.createElement('div')

  parsed.body.childNodes.forEach((child) => {
    const clean = sanitizeNode(outDoc, child, false)
    if (clean) container.appendChild(clean)
  })

  return container.innerHTML.trim()
}

export function RichHtml({
  html,
  className,
}: {
  html?: string | null
  className?: string
}) {
  const sanitized = useMemo(() => sanitizeRichHtml(html), [html])
  if (!sanitized) return null

  return (
    <div
      className={cn('rich-html', className)}
      dangerouslySetInnerHTML={{ __html: sanitized }}
    />
  )
}
