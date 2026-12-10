import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import { flushSync } from 'react-dom'
import type { ReactNode } from 'react'

export type RouteMatch =
  | { page: 'login' }
  | { page: 'my'; itemKey?: string }
  | { page: 'project_list'; projectKey: string; itemKey?: string }
  | { page: 'board'; projectKey: string }
  | { page: 'stories'; projectKey: string }
  | { page: 'project_settings'; projectKey: string }
  | { page: 'tokens' }
  | { page: 'admin' }

export function parsePath(pathname: string): RouteMatch {
  const clean = pathname.replace(/\/+$/, '') || '/'
  if (clean === '/login') return { page: 'login' }
  if (clean === '/' || clean === '/my') return { page: 'my' }
  if (clean === '/settings/tokens') return { page: 'tokens' }
  if (clean === '/admin') return { page: 'admin' }

  const parts = clean.split('/').filter(Boolean)
  if (parts[0] === 'p' && parts[1]) {
    const projectKey = decodeURIComponent(parts[1]).toUpperCase()
    if (parts[2] === 'board') return { page: 'board', projectKey }
    if (parts[2] === 'stories') return { page: 'stories', projectKey }
    if (parts[2] === 'settings') return { page: 'project_settings', projectKey }
    if (parts[2] === 'items' && parts[3] && /^\d+$/.test(parts[3])) {
      return { page: 'project_list', projectKey, itemKey: `${projectKey}-${parts[3]}` }
    }
    return { page: 'project_list', projectKey }
  }
  return { page: 'my' }
}

interface NavigateOptions {
  replace?: boolean
  transition?: boolean
}

interface RouterValue {
  pathname: string
  route: RouteMatch
  navigate: (to: string, options?: NavigateOptions) => void
}

const RouterContext = createContext<RouterValue | null>(null)

export function RouterProvider({ children }: { children: ReactNode }) {
  const [pathname, setPathname] = useState(() => window.location.pathname)

  useEffect(() => {
    const onPop = () => setPathname(window.location.pathname)
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [])

  const navigate = useCallback((to: string, options?: NavigateOptions) => {
    if (to === window.location.pathname) return
    const apply = () => {
      if (options?.replace) window.history.replaceState(null, '', to)
      else window.history.pushState(null, '', to)
      setPathname(to)
    }
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const doc = document as Document & {
      startViewTransition?: (cb: () => void) => { finished: Promise<void> }
    }
    if (options?.transition && doc.startViewTransition && !reduced) {
      doc.startViewTransition(() => flushSync(apply))
      return
    }
    apply()
  }, [])

  const value = useMemo<RouterValue>(
    () => ({ pathname, route: parsePath(pathname), navigate }),
    [pathname, navigate],
  )

  return <RouterContext.Provider value={value}>{children}</RouterContext.Provider>
}

export function useRouter(): RouterValue {
  const ctx = useContext(RouterContext)
  if (!ctx) throw new Error('useRouter must be used inside RouterProvider')
  return ctx
}
