import type * as React from 'react'
import { flushSync } from 'react-dom'

export function getIsDark(): boolean {
  return typeof document !== 'undefined' && document.documentElement.classList.contains('dark')
}

export function toggleThemeWithTransition(
  event?: React.MouseEvent<HTMLElement>,
  onAfterToggle?: (nextDark: boolean) => void
): boolean {
  const nextDark = !getIsDark()

  const apply = () => {
    document.documentElement.classList.toggle('dark', nextDark)
    localStorage.setItem('siadin_theme', nextDark ? 'dark' : 'light')
    onAfterToggle?.(nextDark)
  }

  const prefersReducedMotion =
    typeof window !== 'undefined' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches

  if (
    prefersReducedMotion ||
    typeof document === 'undefined' ||
    typeof document.startViewTransition !== 'function'
  ) {
    apply()
    return nextDark
  }

  let x = window.innerWidth - 32
  let y = 24
  if (event) {
    if (event.clientX || event.clientY) {
      x = event.clientX
      y = event.clientY
    } else if (event.currentTarget) {
      const rect = event.currentTarget.getBoundingClientRect()
      x = rect.left + rect.width / 2
      y = rect.top + rect.height / 2
    }
  }

  const endRadius = Math.hypot(
    Math.max(x, window.innerWidth - x),
    Math.max(y, window.innerHeight - y)
  )

  const transition = document.startViewTransition(() => {
    flushSync(apply)
  })

  transition.ready
    .then(() => {
      document.documentElement.animate(
        {
          clipPath: [
            `circle(0px at ${x}px ${y}px)`,
            `circle(${endRadius}px at ${x}px ${y}px)`,
          ],
        },
        {
          duration: 520,
          easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
          pseudoElement: '::view-transition-new(root)',
        }
      )
    })
    .catch(() => {})

  return nextDark
}
