import { useQuery } from '@tanstack/react-query'
import { useMemo, useRef, useState } from 'react'
import { DueBadge, StatusPill, TypeGlyph } from '../../components/Badges'
import type { WorkspaceFilters } from '../../components/AppShell'
import { listProjectItems } from '../../lib/api'
import type { PublicUser } from '../../lib/types'

interface StoriesPageProps {
  user: PublicUser
  projectKey: string
  filters: WorkspaceFilters
  onOpenDetail: (itemKey: string) => void
  onOpenReview: (itemKey: string, kind: 'story' | 'completion') => void
}

export function StoriesPage({ user, projectKey, filters, onOpenDetail, onOpenReview }: StoriesPageProps) {
  const [allExpanded, setAllExpanded] = useState(true)
  const groupRef = useRef<HTMLDivElement>(null)

  const { data: items = [], isLoading, error } = useQuery({
    queryKey: ['project-items', projectKey],
    queryFn: () => listProjectItems(projectKey),
  })

  const { stories, childrenByStory } = useMemo(() => {
    const visible = items.filter((item) => {
      if (filters.onlyMine && item.assigneeId !== user.id && item.reviewerId !== user.id && item.creatorId !== user.id) {
        return false
      }
      return true
    })
    const storyList = visible.filter((i) => i.type === 'story')
    const map = new Map<string, typeof items>()
    for (const item of visible) {
      if (item.type === 'story' || !item.parentStoryId) continue
      if (filters.type !== 'all' && filters.type !== 'story' && item.type !== filters.type) continue
      const existing = map.get(item.parentStoryId)
      if (existing) existing.push(item)
      else map.set(item.parentStoryId, [item])
    }
    return { stories: storyList, childrenByStory: map }
  }, [items, filters, user.id])

  const toggleAll = () => {
    const next = !allExpanded
    setAllExpanded(next)
    groupRef.current?.querySelectorAll('details').forEach((el) => {
      el.open = next
    })
  }

  if (isLoading) {
    return <div className="py-12 text-center text-sm text-[var(--muted-foreground)]">加载需求树中…</div>
  }
  if (error) {
    return (
      <div role="alert" className="rounded-xl border hairline bg-[var(--card)] p-6 text-sm text-[var(--error)]">
        {error instanceof Error ? error.message : '加载需求列表失败'}
      </div>
    )
  }

  return (
    <section aria-labelledby="main-heading" className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 id="main-heading" tabIndex={-1} className="text-xl font-semibold tracking-tight outline-none">
          需求与验收树
        </h1>
        {stories.length > 0 && (
          <button
            type="button"
            onClick={toggleAll}
            aria-expanded={allExpanded}
            className="px-3 py-1.5 rounded-lg border hairline bg-[var(--card)] text-xs font-medium cursor-pointer"
          >
            {allExpanded ? '全部收起' : '全部展开'}
          </button>
        )}
      </div>

      <div ref={groupRef} className="space-y-3">
        {stories.length > 0 ? (
          stories.map((story) => {
            const children = childrenByStory.get(story.id) ?? []
            return (
              <details key={story.id} open className="story-accordion rounded-xl border hairline bg-[var(--card)] p-4">
                <summary className="font-medium text-sm select-none">
                  <span className="font-mono text-xs text-[var(--muted-foreground)] tabular-nums">{story.itemKey}</span>
                  <span className="flex-1 min-w-0">{story.title}</span>
                  <StatusPill status={story.status} />
                  <span className="text-xs text-[var(--muted-foreground)] tabular-nums">{children.length} 个关联项</span>
                </summary>
                <div className="pt-4 mt-3 border-t hairline space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
                    <div className="flex flex-wrap items-center gap-3 text-[var(--muted-foreground)]">
                      <span>
                        评审人：<strong className="font-medium text-[var(--foreground)]">{story.reviewer?.name ?? '未指定'}</strong>
                      </span>
                      <span>·</span>
                      <span>
                        创建人：<strong className="font-medium text-[var(--foreground)]">{story.creator?.name ?? '—'}</strong>
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      {story.status === 'in_review' && (
                        <button
                          type="button"
                          onClick={() => onOpenReview(story.itemKey, 'story')}
                          className="px-2.5 py-1 rounded-md bg-[var(--primary)] text-[var(--primary-foreground)] text-xs font-medium cursor-pointer"
                        >
                          立即评审
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onOpenDetail(story.itemKey)}
                        className="px-2.5 py-1 rounded-md border hairline text-xs font-medium hover:border-[var(--primary)] cursor-pointer"
                      >
                        详情
                      </button>
                    </div>
                  </div>
                  {children.length > 0 ? (
                    <div className="rounded-lg border hairline surface-subtle divide-y divide-[color-mix(in_oklab,var(--border)_75%,transparent)]">
                      {children.map((ch) => (
                        <div key={ch.id} className="px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="font-mono text-xs text-[var(--muted-foreground)] tabular-nums">{ch.itemKey}</span>
                            <TypeGlyph type={ch.type} />
                            <button
                              type="button"
                              onClick={() => onOpenDetail(ch.itemKey)}
                              className="text-xs sm:text-sm text-left truncate hover:text-[var(--primary)] cursor-pointer"
                            >
                              {ch.title}
                            </button>
                          </div>
                          <div className="flex items-center gap-2">
                            <StatusPill status={ch.status} />
                            <DueBadge item={ch} />
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="text-xs text-[var(--muted-foreground)]">暂无关联子项</div>
                  )}
                </div>
              </details>
            )
          })
        ) : (
          <div className="rounded-xl border hairline bg-[var(--card)] p-8 text-center text-sm text-[var(--muted-foreground)]">
            当前项目暂无需求
          </div>
        )}
      </div>
    </section>
  )
}
