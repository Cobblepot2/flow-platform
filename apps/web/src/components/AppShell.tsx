import {
  Activity, Filter, FolderKanban, KeyRound, Layers, LogOut, Menu,
  Monitor, Moon, PanelLeftClose, PanelLeftOpen, Plus, Search, Settings, Shield, Sun, Target, X,
} from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import type { ItemType } from '@maxout/shared'
import { formatTodayCN, GLOBAL_ROLE_LABEL, TYPE_LABEL } from '../lib/format'
import { useRouter } from '../lib/router'
import { THEME_LABELS, useSidebarCollapsed, useThemeMode } from '../lib/theme'
import type { ThemeMode } from '../lib/theme'
import type { Project, PublicUser } from '../lib/types'
import { BrandLogo } from './BrandLogo'
import { Dialog } from './Dialog'
import { Tooltip } from './Tooltip'

const THEME_OPTIONS: Array<{ mode: ThemeMode; label: string; Icon: typeof Monitor }> = [
  { mode: 'system', label: '跟随系统', Icon: Monitor },
  { mode: 'light', label: '浅色', Icon: Sun },
  { mode: 'dark', label: '深色', Icon: Moon },
]

export interface WorkspaceFilters {
  type: ItemType | 'all'
  onlyMine: boolean
}

interface AppShellProps {
  user: PublicUser
  projects: Project[]
  activeProject: Project | null
  activeCount: number
  currentTitle: string
  filters: WorkspaceFilters
  onChangeFilters: (next: WorkspaceFilters) => void
  onSelectProject: (key: string) => void
  onOpenSearch: () => void
  onOpenCreateItem: () => void
  onOpenCreateProject: () => void
  onLogout: () => void
  children: ReactNode
}

export function AppShell({
  user,
  projects,
  activeProject,
  activeCount,
  currentTitle,
  filters,
  onChangeFilters,
  onSelectProject,
  onOpenSearch,
  onOpenCreateItem,
  onOpenCreateProject,
  onLogout,
  children,
}: AppShellProps) {
  const { route, navigate } = useRouter()
  const { collapsed, toggle } = useSidebarCollapsed()
  const { mode: themeMode, setMode: setThemeMode, cycle: cycleTheme } = useThemeMode()
  const [mobileNavOpen, setMobileNavOpen] = useState(false)
  const [headerStuck, setHeaderStuck] = useState(false)
  const sentinelRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (window.CSS?.supports?.('container-type', 'scroll-state')) return
    const el = sentinelRef.current
    if (!el || !('IntersectionObserver' in window)) return
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry) setHeaderStuck(!entry.isIntersecting)
      },
      { threshold: [0] },
    )
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  const projectKey = activeProject?.key
  const canCreate = user.globalRole !== 'viewer'
  const filterParts: string[] = []
  if (filters.type !== 'all') filterParts.push(TYPE_LABEL[filters.type])
  if (filters.onlyMine) filterParts.push('仅看我')

  const navItems: Array<{
    key: string
    label: string
    path: string
    active: boolean
    badge?: number
    disabled?: boolean
    icon: ReactNode
  }> = [
    {
      key: 'focus',
      label: '我的聚焦',
      path: '/my',
      active: route.page === 'my',
      badge: activeCount,
      icon: <Target size={16} aria-hidden="true" className="shrink-0" />,
    },
    {
      key: 'board',
      label: '协作看板',
      path: projectKey ? `/p/${projectKey}/board` : '/my',
      active: route.page === 'board' || route.page === 'project_list',
      disabled: !projectKey,
      icon: <FolderKanban size={16} aria-hidden="true" className="shrink-0" />,
    },
    {
      key: 'stories',
      label: '需求与验收',
      path: projectKey ? `/p/${projectKey}/stories` : '/my',
      active: route.page === 'stories',
      disabled: !projectKey,
      icon: <Layers size={16} aria-hidden="true" className="shrink-0" />,
    },
    {
      key: 'settings',
      label: '项目设置',
      path: projectKey ? `/p/${projectKey}/settings` : '/my',
      active: route.page === 'project_settings',
      disabled: !projectKey,
      icon: <Settings size={16} aria-hidden="true" className="shrink-0" />,
    },
    {
      key: 'tokens',
      label: '令牌与 MCP',
      path: '/settings/tokens',
      active: route.page === 'tokens',
      icon: <KeyRound size={16} aria-hidden="true" className="shrink-0" />,
    },
  ]

  const go = (path: string) => {
    setMobileNavOpen(false)
    navigate(path, { transition: true })
  }

  return (
    <>
      <a href="#main-heading" className="skip-link visually-hidden">
        跳至主内容
      </a>

      <div className="min-h-screen flex min-w-0">
        {/* Desktop Sticky Collapsible Sidebar */}
        <aside
          id="desktop-sidebar"
          data-collapsed={String(collapsed)}
          className="app-sidebar hidden md:flex md:flex-col shrink-0 bg-[var(--sidebar)] border-r hairline"
        >
          <div className="sidebar-header border-b hairline shrink-0">
            {collapsed ? (
              <Tooltip label="展开侧栏" placement="end">
                {(tipProps) => (
                  <button
                    {...tipProps}
                    type="button"
                    id="sidebar-toggle"
                    onClick={toggle}
                    aria-controls="desktop-sidebar"
                    aria-expanded={false}
                    aria-label="展开侧栏"
                    className="brand-slot brand-toggle cursor-pointer"
                  >
                    <span className="brand-toggle-logo">
                      <BrandLogo size={26} />
                    </span>
                    <span className="brand-toggle-icon">
                      <PanelLeftOpen size={16} aria-hidden="true" />
                    </span>
                  </button>
                )}
              </Tooltip>
            ) : (
              <>
                <div className="flex items-center gap-1.5 min-w-0">
                  <span className="brand-slot">
                    <BrandLogo size={26} />
                  </span>
                  <span className="sidebar-label text-sm font-semibold tracking-tight truncate">Maxout Flow</span>
                </div>
                <Tooltip label="收起侧栏" placement="end">
                  {(tipProps) => (
                    <button
                      {...tipProps}
                      type="button"
                      id="sidebar-toggle"
                      onClick={toggle}
                      aria-controls="desktop-sidebar"
                      aria-expanded={true}
                      aria-label="收起侧栏"
                      className="cursor-pointer"
                    >
                      <PanelLeftClose size={16} aria-hidden="true" />
                    </button>
                  )}
                </Tooltip>
              </>
            )}
          </div>

          <nav aria-label="工作区导航" className="sidebar-nav space-y-1 scroller">
            {navItems.map((item) => (
              <Tooltip key={item.key} label={item.label} placement="end" disabled={!collapsed} className="nav-item-tooltip">
                {(tipProps) => (
                  <button
                    {...tipProps}
                    type="button"
                    disabled={item.disabled}
                    aria-label={item.label}
                    aria-current={item.active ? 'page' : 'false'}
                    onClick={() => go(item.path)}
                    className="nav-item w-full flex items-center justify-between rounded-lg text-sm font-medium text-left transition-colors disabled:opacity-45 cursor-pointer"
                  >
                    <span className="flex items-center min-w-0">
                      {item.icon}
                      <span className="sidebar-label truncate">{item.label}</span>
                    </span>
                    {item.badge !== undefined && (
                      <span className="sidebar-badge text-xs tabular-nums px-1.5 py-0.5 rounded-md">
                        {item.badge}
                      </span>
                    )}
                  </button>
                )}
              </Tooltip>
            ))}

            {user.globalRole === 'admin' && (
              <>
                <div className="sidebar-divider border-t hairline" role="separator" />
                <Tooltip label="管理" placement="end" disabled={!collapsed} className="nav-item-tooltip">
                  {(tipProps) => (
                    <button
                      {...tipProps}
                      type="button"
                      aria-label="管理"
                      aria-current={route.page === 'admin' ? 'page' : 'false'}
                      onClick={() => go('/admin')}
                      className="nav-item w-full flex items-center justify-between rounded-lg text-sm font-medium text-left transition-colors cursor-pointer"
                    >
                      <span className="flex items-center min-w-0">
                        <Shield size={16} aria-hidden="true" className="shrink-0" />
                        <span className="sidebar-label truncate">管理</span>
                      </span>
                    </button>
                  )}
                </Tooltip>
              </>
            )}

            <div className="sidebar-project-card pt-4">
              <div className="px-2.5 pb-1.5 flex items-center justify-between text-xs font-medium text-[var(--muted-foreground)]">
                <span>当前项目</span>
                {canCreate && (
                  <button
                    type="button"
                    onClick={onOpenCreateProject}
                    aria-label="新建项目"
                    className="w-5 h-5 inline-flex items-center justify-center rounded hover:text-[var(--foreground)] cursor-pointer"
                  >
                    <Plus size={13} aria-hidden="true" />
                  </button>
                )}
              </div>
              {projects.length > 0 ? (
                <div className="rounded-xl border hairline bg-[var(--card)] p-2.5 space-y-1.5">
                  <label htmlFor="sidebar-project-select" className="visually-hidden">
                    切换当前项目
                  </label>
                  <select
                    id="sidebar-project-select"
                    value={projectKey ?? ''}
                    onChange={(e) => onSelectProject(e.target.value)}
                    className="w-full bg-transparent text-xs font-semibold outline-none cursor-pointer"
                  >
                    {projects.map((p) => (
                      <option key={p.id} value={p.key}>
                        {p.key} · {p.name}
                      </option>
                    ))}
                  </select>
                  {activeProject?.gitlabRepoPath && (
                    <div className="flex items-center gap-1.5 text-xs text-[var(--muted-foreground)] truncate">
                      <Activity size={11} aria-hidden="true" className="text-[var(--success)] shrink-0" />
                      <span className="truncate font-mono">{activeProject.gitlabRepoPath}</span>
                    </div>
                  )}
                </div>
              ) : (
                <div className="rounded-xl border hairline bg-[var(--card)] p-3 text-xs text-[var(--muted-foreground)]">
                  暂无项目
                </div>
              )}
            </div>
          </nav>

          <div className="sidebar-footer space-y-2.5 shrink-0">
            <div role="group" aria-label="切换明暗主题" className="sidebar-theme-full grid grid-cols-3 gap-1">
              {THEME_OPTIONS.map(({ mode, label, Icon }) => {
                const active = themeMode === mode
                return (
                  <Tooltip key={mode} label={label} placement="bottom">
                    {(tipProps) => (
                      <button
                        {...tipProps}
                        type="button"
                        onClick={() => setThemeMode(mode)}
                        aria-label={label}
                        aria-pressed={active}
                        className="h-7 inline-flex items-center justify-center rounded-md border hairline text-[var(--muted-foreground)] hover:text-[var(--foreground)] cursor-pointer transition-colors"
                        style={
                          active
                            ? {
                                borderColor: 'var(--primary)',
                                background: 'color-mix(in oklab, var(--primary) 12%, transparent)',
                                color: 'var(--primary)',
                              }
                            : undefined
                        }
                      >
                        <Icon size={14} aria-hidden="true" />
                      </button>
                    )}
                  </Tooltip>
                )
              })}
            </div>
            <Tooltip label={`切换外观：${THEME_LABELS[themeMode]}`} placement="end">
              {(tipProps) => (
                <button
                  {...tipProps}
                  type="button"
                  onClick={cycleTheme}
                  aria-label={`切换外观：${THEME_LABELS[themeMode]}`}
                  className="sidebar-theme-compact w-10 h-10 items-center justify-center rounded-lg border hairline text-[var(--muted-foreground)] hover:text-[var(--foreground)] cursor-pointer"
                >
                  {themeMode === 'light' ? (
                    <Sun size={16} aria-hidden="true" />
                  ) : themeMode === 'dark' ? (
                    <Moon size={16} aria-hidden="true" />
                  ) : (
                    <Monitor size={16} aria-hidden="true" />
                  )}
                </button>
              )}
            </Tooltip>
            <div className="sidebar-footer-divider w-full border-t hairline" role="separator" />
            <div className="flex items-center justify-between gap-2 w-full">
              <div className="flex items-center gap-1.5 min-w-0">
                <div className="w-10 h-8 flex items-center justify-center shrink-0">
                  <div
                    className="w-7 h-7 rounded-full flex items-center justify-center text-xs font-semibold shrink-0"
                    style={{ background: 'color-mix(in oklab, var(--primary) 16%, transparent)', color: 'var(--primary)' }}
                  >
                    {Array.from(user.name)[0] ?? '?'}
                  </div>
                </div>
                <div className="sidebar-user-meta min-w-0">
                  <div className="text-xs font-medium truncate">{user.name}</div>
                  <div className="text-xs text-[var(--muted-foreground)] truncate">{GLOBAL_ROLE_LABEL[user.globalRole]}</div>
                </div>
              </div>
              <Tooltip label="退出登录" placement="end">
                {(tipProps) => (
                  <button
                    {...tipProps}
                    type="button"
                    onClick={onLogout}
                    aria-label="退出登录"
                    className="sidebar-label w-7 h-7 inline-flex items-center justify-center rounded-lg text-[var(--muted-foreground)] hover:text-[var(--foreground)] cursor-pointer shrink-0"
                  >
                    <LogOut size={14} aria-hidden="true" />
                  </button>
                )}
              </Tooltip>
            </div>
          </div>
        </aside>

        {/* Main Workspace Column */}
        <div className="flex-1 flex flex-col min-w-0">
          <div ref={sentinelRef} aria-hidden="true" className="h-px -mb-px pointer-events-none" />
          <header
            className={`top-header border-b hairline bg-[color-mix(in_oklab,var(--background)_88%,transparent)] backdrop-blur-md ${headerStuck ? 'is-stuck' : ''}`}
          >
            <div className="top-header-inner px-4 sm:px-6 h-14 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <button
                  type="button"
                  onClick={() => setMobileNavOpen(true)}
                  className="md:hidden inline-flex items-center justify-center w-9 h-9 rounded-lg border hairline bg-[var(--card)] cursor-pointer"
                  aria-label="打开导航菜单"
                >
                  <Menu size={18} aria-hidden="true" />
                </button>
                <div className="md:hidden flex items-center gap-2">
                  <BrandLogo size={22} />
                  <span className="font-semibold text-sm">Maxout Flow</span>
                </div>
                <div className="hidden sm:flex items-center gap-2 text-xs text-[var(--muted-foreground)] min-w-0">
                  <span className="text-[var(--foreground)] font-medium truncate">{currentTitle}</span>
                  {activeProject && (
                    <>
                      <span aria-hidden="true">/</span>
                      <span className="truncate">{activeProject.name}</span>
                    </>
                  )}
                  <span aria-hidden="true">/</span>
                  <span className="tabular-nums truncate">{formatTodayCN()}</span>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <Tooltip label="搜索 ⌘K" placement="bottom">
                  {(tipProps) => (
                    <button
                      {...tipProps}
                      type="button"
                      id="search-trigger"
                      onClick={onOpenSearch}
                      aria-label="搜索"
                      className="inline-flex items-center justify-center w-9 h-9 rounded-lg border hairline bg-[var(--card)] text-[var(--muted-foreground)] hover:text-[var(--foreground)] hover:border-[var(--primary)] cursor-pointer"
                    >
                      <Search size={15} aria-hidden="true" />
                    </button>
                  )}
                </Tooltip>

                <button
                  type="button"
                  popovertarget="filter-popover"
                  className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg border hairline bg-[var(--card)] text-xs font-medium hover:border-[var(--primary)] cursor-pointer"
                >
                  <Filter size={14} aria-hidden="true" />
                  <span>筛选</span>
                  {filterParts.length > 0 && (
                    <span className="text-xs text-[var(--primary)] font-semibold">· {filterParts.join('+')}</span>
                  )}
                </button>

                {canCreate && (
                  <button
                    type="button"
                    onClick={activeProject ? onOpenCreateItem : onOpenCreateProject}
                    className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-lg bg-[var(--primary)] text-[var(--primary-foreground)] text-xs font-semibold shadow-sm hover:opacity-95 cursor-pointer"
                  >
                    <Plus size={14} aria-hidden="true" />
                    <span>{activeProject ? '新建' : '新建项目'}</span>
                  </button>
                )}
              </div>
            </div>
          </header>

          <main id="main-content" className="flex-1 p-4 sm:p-6 max-w-6xl w-full mx-auto space-y-6 min-w-0">
            {children}
          </main>
        </div>
      </div>

      {/* Filter Popover */}
      <div id="filter-popover" popover="auto" className="filter-popover" aria-label="工作项筛选条件">
        <div className="px-2 py-1.5 text-xs font-semibold text-[var(--muted-foreground)]">类型筛选</div>
        <div className="grid grid-cols-2 gap-1.5 p-1">
          {(['all', 'story', 'task', 'bug'] as const).map((t) => {
            const active = filters.type === t
            return (
              <button
                key={t}
                type="button"
                onClick={() => onChangeFilters({ ...filters, type: t })}
                className="px-2.5 py-1.5 rounded-md text-xs text-left border hairline cursor-pointer"
                style={
                  active
                    ? {
                        borderColor: 'var(--primary)',
                        background: 'color-mix(in oklab, var(--primary) 10%, transparent)',
                        color: 'var(--primary)',
                      }
                    : undefined
                }
              >
                {t === 'all' ? '全部类型' : TYPE_LABEL[t]}
              </button>
            )
          })}
        </div>
        <div className="mt-2 pt-2 border-t hairline px-2 py-1">
          <label className="flex items-center gap-2 text-xs cursor-pointer">
            <input
              type="checkbox"
              checked={filters.onlyMine}
              onChange={(e) => onChangeFilters({ ...filters, onlyMine: e.target.checked })}
              className="rounded"
            />
            <span>仅看我负责 / 待我验收</span>
          </label>
        </div>
      </div>

      {/* Mobile Navigation Drawer */}
      <Dialog open={mobileNavOpen} onClose={() => setMobileNavOpen(false)} variant="sheet-start" ariaLabel="移动端导航抽屉">
        <div className="p-4 flex items-center justify-between border-b hairline">
          <div className="flex items-center gap-2">
            <BrandLogo size={24} />
            <span className="font-semibold text-sm">Maxout Flow</span>
          </div>
          <button
            type="button"
            onClick={() => setMobileNavOpen(false)}
            className="w-8 h-8 inline-flex items-center justify-center rounded-lg border hairline cursor-pointer"
            aria-label="关闭导航菜单"
          >
            <X size={15} aria-hidden="true" />
          </button>
        </div>
        <nav aria-label="移动端工作视图" className="p-3 space-y-1 flex-1 overflow-y-auto scroller">
          {navItems.map((item) => (
            <button
              key={item.key}
              type="button"
              disabled={item.disabled}
              onClick={() => go(item.path)}
              className="w-full text-left px-3 py-2.5 rounded-lg text-sm font-medium hover:bg-[color-mix(in_oklab,var(--primary)_10%,transparent)] disabled:opacity-45"
            >
              {item.label}
            </button>
          ))}
          {user.globalRole === 'admin' && (
            <>
              <div className="my-2 border-t hairline" role="separator" />
              <button
                type="button"
                onClick={() => go('/admin')}
                className="w-full text-left px-3 py-2.5 rounded-lg text-sm font-medium hover:bg-[color-mix(in_oklab,var(--primary)_10%,transparent)]"
              >
                管理
              </button>
            </>
          )}
          <div role="group" aria-label="切换明暗主题" className="pt-4 px-1 grid grid-cols-3 gap-1">
            {THEME_OPTIONS.map(({ mode, label, Icon }) => {
              const active = themeMode === mode
              return (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setThemeMode(mode)}
                  aria-label={label}
                  aria-pressed={active}
                  title={label}
                  className="h-8 inline-flex items-center justify-center rounded-md border hairline text-[var(--muted-foreground)] hover:text-[var(--foreground)]"
                  style={
                    active
                      ? {
                          borderColor: 'var(--primary)',
                          background: 'color-mix(in oklab, var(--primary) 12%, transparent)',
                          color: 'var(--primary)',
                        }
                      : undefined
                  }
                >
                  <Icon size={14} aria-hidden="true" />
                </button>
              )
            })}
          </div>
        </nav>
        <div className="p-3 border-t hairline flex items-center justify-between gap-2">
          <span className="text-xs font-medium truncate">{user.name}</span>
          <button type="button" onClick={onLogout} className="text-xs text-[var(--muted-foreground)] hover:text-[var(--foreground)]">
            退出
          </button>
        </div>
      </Dialog>
    </>
  )
}
