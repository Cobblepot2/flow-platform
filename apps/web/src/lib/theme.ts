import { useCallback, useEffect, useState } from 'react'

export type ThemeMode = 'system' | 'light' | 'dark'

const THEME_KEY = 'maxout_flow_theme'
const SIDEBAR_KEY = 'maxout_flow_sidebar'

export const THEME_LABELS: Record<ThemeMode, string> = {
  system: '跟随系统',
  light: '浅色',
  dark: '深色',
}

function readTheme(): ThemeMode {
  try {
    const raw = localStorage.getItem(THEME_KEY)
    if (raw === 'light' || raw === 'dark' || raw === 'system') return raw
  } catch {
    // ignore storage failures
  }
  return 'system'
}

export function useThemeMode() {
  const [mode, setMode] = useState<ThemeMode>(readTheme)

  useEffect(() => {
    const root = document.documentElement
    if (mode === 'system') {
      root.removeAttribute('data-theme')
      root.style.colorScheme = 'light dark'
    } else {
      root.setAttribute('data-theme', mode)
      root.style.colorScheme = mode
    }
    try {
      localStorage.setItem(THEME_KEY, mode)
    } catch {
      // ignore storage failures
    }
  }, [mode])

  const cycle = useCallback(() => {
    setMode((prev) => (prev === 'system' ? 'light' : prev === 'light' ? 'dark' : 'system'))
  }, [])

  return { mode, setMode, cycle }
}

function readCollapsed(): boolean {
  try {
    return localStorage.getItem(SIDEBAR_KEY) === 'collapsed'
  } catch {
    return false
  }
}

export function useSidebarCollapsed() {
  const [collapsed, setCollapsed] = useState<boolean>(readCollapsed)

  useEffect(() => {
    try {
      localStorage.setItem(SIDEBAR_KEY, collapsed ? 'collapsed' : 'expanded')
    } catch {
      // ignore storage failures
    }
  }, [collapsed])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.key.toLowerCase() !== 'b') return
      const active = document.activeElement as HTMLElement | null
      const tag = active?.tagName.toLowerCase()
      if (tag === 'input' || tag === 'textarea' || tag === 'select' || active?.isContentEditable) return
      e.preventDefault()
      setCollapsed((prev) => !prev)
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [])

  const toggle = useCallback(() => setCollapsed((prev) => !prev), [])
  return { collapsed, setCollapsed, toggle }
}
