import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useMemo } from 'react'
import { DueBadge, PriorityPill, StatusPill, TypeGlyph } from '../../components/Badges'
import type { WorkspaceFilters } from '../../components/AppShell'
import { useToast } from '../../components/Toast'
import { ApiClientError, listProjectItems, startWorkItem } from '../../lib/api'
import type { PublicUser, WorkItemSummary } from '../../lib/types'

interface BoardPageProps {
  user: PublicUser
  projectKey: string
  filters: WorkspaceFilters
  onOpenDetail: (itemKey: string) => void
  onOpenSubmitCompletion: (item: WorkItemSummary) => void
  onOpenReview: (itemKey: string, kind: 'story' | 'completion') => void
}

export function BoardPage({
  user,
  projectKey,
  filters,
  onOpenDetail,
  onOpenSubmitCompletion,
  onOpenReview,
}: BoardPageProps) {
  const queryClient = useQueryClient()
  const { showToast } = useToast()

  const { data: items = [], isLoading, error } = useQuery({
    queryKey: ['project-items', projectKey],
    queryFn: () => listProjectItems(projectKey),
  })

  const startMutation = useMutation({
    mutationFn: ({ itemKey, version }: { itemKey: string; version: number }) => startWorkItem(itemKey, version),
    onSuccess: (updated) => {
      const update = () => {
        queryClient.invalidateQueries({ queryKey: ['project-items', projectKey] })
        queryClient.invalidateQueries({ queryKey: ['dashboard'] })
      }
      const doc = document as Document & { startViewTransition?: (cb: () => void) => unknown }
      if (doc.startViewTransition && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        doc.startViewTransition(update)
      } else {
        update()
      }
      showToast(`${updated.itemKey} 已开始`)
    },
    onError: (err) => {
      showToast(err instanceof ApiClientError ? err.message : '操作失败', 'error')
    },
  })

  const filtered = useMemo(() => {
    return items.filter((item) => {
      if (filters.type !== 'all' && item.type !== filters.type) return false
      if (filters.onlyMine && item.assigneeId !== user.id && item.reviewerId !== user.id) return false
      return true
    })
  }, [items, filters, user.id])

  const columns: Array<{ key: string; title: string; match: (item: WorkItemSummary) => boolean }> = [
    { key: 'queued', title: '待评审 / 未开始', match: (i) => ['draft', 'in_review', 'approved', 'todo'].includes(i.status) },
    { key: 'doing', title: '开发中', match: (i) => ['in_progress', 'paused'].includes(i.status) },
    { key: 'review', title: '待验收', match: (i) => i.status === 'pending_review' },
    { key: 'done', title: '已完成', match: (i) => ['done', 'closed'].includes(i.status) },
  ]

  if (isLoading) {
    return <div className="py-12 text-center text-sm text-[var(--muted-foreground)]">加载看板中…</div>
  }
  if (error) {
    return (
      <div role="alert" className="rounded-xl border hairline bg-[var(--card)] p-6 text-sm text-[var(--error)]">
        {error instanceof Error ? error.message : '加载看板失败'}
      </div>
    )
  }

  return (
    <section aria-labelledby="main-heading" className="space-y-4">
      <div>
        <h1 id="main-heading" tabIndex={-1} className="text-xl font-semibold tracking-tight outline-none">
          协作看板
        </h1>
      </div>
      <div className="cq-board">
        <div className="board-grid">
          {columns.map((col) => {
            const list = filtered.filter(col.match)
            return (
              <section key={col.key} className="rounded-xl border hairline surface-subtle p-3 flex flex-col gap-3 min-w-0">
                <header className="flex items-center justify-between px-1">
                  <h2 className="text-xs font-semibold">{col.title}</h2>
                  <span className="px-2 py-0.5 rounded-full border hairline text-xs tabular-nums text-[var(--muted-foreground)]">
                    {list.length}
                  </span>
                </header>
                <div className="space-y-2.5">
                  {list.map((item) => (
                    <article
                      key={item.id}
                      className="rounded-xl border hairline bg-[var(--card)] p-3.5 space-y-2.5 shadow-sm"
                      style={{ viewTransitionName: `card-${item.id}` }}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-xs text-[var(--muted-foreground)] tabular-nums">{item.itemKey}</span>
                        <div className="flex items-center gap-1.5">
                          <PriorityPill priority={item.priority} />
                          <TypeGlyph type={item.type} />
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => onOpenDetail(item.itemKey)}
                        className="text-left text-sm font-medium leading-snug hover:text-[var(--primary)] block w-full cursor-pointer"
                      >
                        {item.title}
                      </button>
                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t hairline text-xs text-[var(--muted-foreground)]">
                        <span>{item.assignee?.name ?? '待认领'}</span>
                        <DueBadge item={item} />
                      </div>
                      <div className="pt-1 flex items-center justify-between gap-2">
                        <StatusPill status={item.status} />
                        {item.type !== 'story' && ['todo', 'paused'].includes(item.status) && item.assigneeId === user.id && (
                          <button
                            type="button"
                            disabled={startMutation.isPending}
                            onClick={() => startMutation.mutate({ itemKey: item.itemKey, version: item.version })}
                            className="text-xs font-medium text-[var(--primary)] hover:underline cursor-pointer"
                          >
                            开始 →
                          </button>
                        )}
                        {item.type !== 'story' && ['in_progress', 'paused'].includes(item.status) && item.assigneeId === user.id && (
                          <button
                            type="button"
                            onClick={() => onOpenSubmitCompletion(item)}
                            className="text-xs font-medium text-[var(--primary)] hover:underline cursor-pointer"
                          >
                            提交验收 →
                          </button>
                        )}
                        {(item.status === 'in_review' || item.status === 'pending_review') && (
                          <button
                            type="button"
                            onClick={() => onOpenReview(item.itemKey, item.status === 'in_review' ? 'story' : 'completion')}
                            className="text-xs font-medium text-[var(--primary)] hover:underline cursor-pointer"
                          >
                            {item.status === 'in_review' ? '评审 →' : '验收 →'}
                          </button>
                        )}
                      </div>
                    </article>
                  ))}
                  {list.length === 0 && (
                    <div className="py-6 text-center text-xs text-[var(--muted-foreground)]">暂无工作项</div>
                  )}
                </div>
              </section>
            )
          })}
        </div>
      </div>
    </section>
  )
}
