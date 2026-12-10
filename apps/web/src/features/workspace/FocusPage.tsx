import { useQuery } from '@tanstack/react-query'
import { useEffect, useMemo, useRef, useState } from 'react'
import { DueBadge, PriorityPill, StatusPill, toneStyle, TypeGlyph } from '../../components/Badges'
import type { WorkspaceFilters } from '../../components/AppShell'
import { getDashboard } from '../../lib/api'
import { workspaceGreeting } from '../../lib/format'
import type { Project, PublicUser, WorkItemSummary } from '../../lib/types'

type FocusTab = 'all' | 'todo' | 'story_review' | 'completion_review' | 'due'

interface FocusPageProps {
  user: PublicUser
  projects: Project[]
  filters: WorkspaceFilters
  onOpenDetail: (itemKey: string) => void
  onOpenReview: (itemKey: string, kind: 'story' | 'completion') => void
  onOpenCreateProject: () => void
}

export function FocusPage({
  user,
  projects,
  filters,
  onOpenDetail,
  onOpenReview,
  onOpenCreateProject,
}: FocusPageProps) {
  const [greeting, setGreeting] = useState(workspaceGreeting)
  const [tab, setTab] = useState<FocusTab>('all')
  const tabRefs = useRef<Record<FocusTab, HTMLButtonElement | null>>({
    all: null,
    todo: null,
    story_review: null,
    completion_review: null,
    due: null,
  })

  const { data, isLoading, error } = useQuery({
    queryKey: ['dashboard'],
    queryFn: getDashboard,
  })

  useEffect(() => {
    const minute = 60_000
    let timer: number | undefined

    const refreshGreeting = () => {
      window.clearTimeout(timer)
      const now = new Date()
      setGreeting(workspaceGreeting(now))
      timer = window.setTimeout(refreshGreeting, minute - now.getTime() % minute)
    }
    const refreshWhenVisible = () => {
      if (document.visibilityState === 'visible') refreshGreeting()
    }

    refreshGreeting()
    document.addEventListener('visibilitychange', refreshWhenVisible)
    return () => {
      window.clearTimeout(timer)
      document.removeEventListener('visibilitychange', refreshWhenVisible)
    }
  }, [])

  const filteredList = useMemo(() => {
    if (!data) return []
    let raw: WorkItemSummary[]
    if (tab === 'todo') raw = data.todoItems
    else if (tab === 'story_review') raw = data.storyReviewItems
    else if (tab === 'completion_review') raw = data.completionReviewItems
    else if (tab === 'due') raw = data.dueWarningItems
    else {
      const seen = new Set<string>()
      raw = [
        ...data.completionReviewItems,
        ...data.storyReviewItems,
        ...data.todoItems,
        ...data.dueWarningItems,
      ].filter((item) => {
        if (seen.has(item.id)) return false
        seen.add(item.id)
        return true
      })
    }

    return raw.filter((item) => {
      if (filters.type !== 'all' && item.type !== filters.type) return false
      if (filters.onlyMine && item.assigneeId !== user.id && item.reviewerId !== user.id) return false
      return true
    })
  }, [data, tab, filters, user.id])

  const tabs: Array<{ key: FocusTab; label: string }> = [
    { key: 'all', label: '全部活跃' },
    { key: 'todo', label: '待处理' },
    { key: 'story_review', label: '待需求评审' },
    { key: 'completion_review', label: '待验收' },
    { key: 'due', label: '临期 / 逾期' },
  ]

  const onTabKeyDown = (e: React.KeyboardEvent) => {
    const keys = tabs.map((t) => t.key)
    const idx = keys.indexOf(tab)
    if (idx === -1) return
    let nextIdx = -1
    if (e.key === 'ArrowRight') nextIdx = (idx + 1) % keys.length
    else if (e.key === 'ArrowLeft') nextIdx = (idx - 1 + keys.length) % keys.length
    else if (e.key === 'Home') nextIdx = 0
    else if (e.key === 'End') nextIdx = keys.length - 1
    if (nextIdx >= 0) {
      e.preventDefault()
      const nextKey = keys[nextIdx]
      if (nextKey) {
        setTab(nextKey)
        tabRefs.current[nextKey]?.focus()
      }
    }
  }

  const toggleKpi = (target: FocusTab) => {
    setTab((prev) => (prev === target ? 'all' : target))
  }

  if (isLoading) {
    return <div className="py-12 text-center text-sm text-[var(--muted-foreground)]">加载工作台中…</div>
  }
  if (error) {
    return (
      <div role="alert" className="rounded-xl border hairline bg-[var(--card)] p-6 text-sm text-[var(--error)]">
        {error instanceof Error ? error.message : '加载工作台失败'}
      </div>
    )
  }

  const counts = data?.counts ?? { todo: 0, storyReview: 0, completionReview: 0, dueWarning: 0 }

  return (
    <section aria-labelledby="main-heading" className="space-y-6">
      <div>
        <h1 id="main-heading" tabIndex={-1} className="text-xl sm:text-2xl font-semibold tracking-tight outline-none">
          {greeting}，{user.name}
        </h1>
      </div>

      {projects.length === 0 && (
        <div className="rounded-xl border hairline bg-[var(--card)] p-5 flex flex-wrap items-center justify-between gap-4">
          <div className="text-sm text-[var(--muted-foreground)]">暂无参与的项目</div>
          {user.globalRole !== 'viewer' && (
            <button
              type="button"
              onClick={onOpenCreateProject}
              className="px-3.5 py-2 rounded-lg bg-[var(--primary)] text-[var(--primary-foreground)] text-xs font-semibold cursor-pointer"
            >
              创建第一个项目
            </button>
          )}
        </div>
      )}

      <div className="cq-kpi">
        <div className="kpi-grid">
          <button
            type="button"
            onClick={() => toggleKpi('todo')}
            aria-pressed={tab === 'todo'}
            className="kpi-card-btn rounded-xl border hairline bg-[var(--card)] p-4"
          >
            <div className="text-xs text-[var(--muted-foreground)]">待我处理</div>
            <div className="text-2xl font-semibold tabular-nums mt-1">{counts.todo}</div>
          </button>
          <button
            type="button"
            onClick={() => toggleKpi('story_review')}
            aria-pressed={tab === 'story_review'}
            className="kpi-card-btn rounded-xl border hairline bg-[var(--card)] p-4"
          >
            <div className="text-xs text-[var(--muted-foreground)]">待需求评审</div>
            <div className="text-2xl font-semibold tabular-nums mt-1">{counts.storyReview}</div>
          </button>
          <button
            type="button"
            onClick={() => toggleKpi('completion_review')}
            aria-pressed={tab === 'completion_review'}
            className="kpi-card-btn rounded-xl border hairline bg-[var(--card)] p-4"
          >
            <div className="text-xs text-[var(--muted-foreground)]">待结果验收</div>
            <div className="text-2xl font-semibold tabular-nums mt-1">{counts.completionReview}</div>
          </button>
          <button
            type="button"
            onClick={() => toggleKpi('due')}
            aria-pressed={tab === 'due'}
            className="kpi-card-btn rounded-xl border hairline bg-[var(--card)] p-4"
          >
            <div className="text-xs text-[var(--muted-foreground)]">临期 / 逾期</div>
            <div className={`text-2xl font-semibold tabular-nums mt-1 ${counts.dueWarning > 0 ? 'text-[var(--error)]' : ''}`}>
              {counts.dueWarning}
            </div>
          </button>
        </div>
      </div>

      <div className="cq-list space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b hairline">
          <div role="tablist" aria-label="工作项状态筛选" className="view-tabs" onKeyDown={onTabKeyDown}>
            {tabs.map((t) => {
              const active = tab === t.key
              return (
                <button
                  key={t.key}
                  ref={(el) => { tabRefs.current[t.key] = el }}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  tabIndex={active ? 0 : -1}
                  onClick={() => setTab(t.key)}
                  className="view-tab cursor-pointer"
                >
                  {t.label}
                </button>
              )
            })}
          </div>
          <span className="text-xs text-[var(--muted-foreground)] tabular-nums py-2">{filteredList.length} 项</span>
        </div>

        <div className="rounded-xl border hairline bg-[var(--card)] divide-y divide-[color-mix(in_oklab,var(--border)_75%,transparent)]">
          {filteredList.length > 0 ? (
            filteredList.map((item) => {
              const canReview = item.status === 'in_review' || item.status === 'pending_review'
              return (
                <article key={item.id} className="p-4 hover:bg-[color-mix(in_oklab,var(--primary)_4%,transparent)] transition-colors">
                  <div className="work-row-grid">
                    <div className="min-w-0 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-xs text-[var(--muted-foreground)] tabular-nums">{item.itemKey}</span>
                        <TypeGlyph type={item.type} />
                        <PriorityPill priority={item.priority} />
                        <StatusPill status={item.status} />
                        {item.gitlabSummary.latestMr && (
                          <span
                            className="px-2 py-0.5 rounded-md font-mono text-xs tabular-nums"
                            style={toneStyle(item.gitlabSummary.latestMr.status === 'merged' ? 'success' : 'primary')}
                          >
                            MR !{item.gitlabSummary.latestMr.externalId}
                            {item.gitlabSummary.latestPipeline ? ` · CI ${item.gitlabSummary.latestPipeline.status}` : ''}
                          </span>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => onOpenDetail(item.itemKey)}
                        className="text-left text-sm font-medium hover:text-[var(--primary)] transition-colors block w-full truncate cursor-pointer"
                      >
                        {item.title}
                      </button>
                    </div>
                    <div>
                      <DueBadge item={item} />
                    </div>
                    <div className="flex items-center gap-2 justify-end">
                      {canReview ? (
                        <button
                          type="button"
                          onClick={() => onOpenReview(item.itemKey, item.status === 'in_review' ? 'story' : 'completion')}
                          className="px-3 py-1.5 rounded-lg bg-[var(--primary)] text-[var(--primary-foreground)] text-xs font-medium whitespace-nowrap cursor-pointer"
                        >
                          {item.status === 'in_review' ? '去评审' : '去验收'}
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => onOpenDetail(item.itemKey)}
                          className="px-3 py-1.5 rounded-lg border hairline text-xs font-medium whitespace-nowrap hover:border-[var(--primary)] cursor-pointer"
                        >
                          详情
                        </button>
                      )}
                    </div>
                  </div>
                </article>
              )
            })
          ) : (
            <div className="p-8 text-center text-sm text-[var(--muted-foreground)]">当前筛选条件下暂无工作项。</div>
          )}
        </div>
      </div>
    </section>
  )
}
