import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { X } from 'lucide-react'
import { useState } from 'react'
import type { ItemStatus } from '@maxout/shared'
import { DueBadge, StatusPill, toneStyle, TypeGlyph } from '../../components/Badges'
import { CopyButton } from '../../components/CopyButton'
import { Dialog } from '../../components/Dialog'
import { useToast } from '../../components/Toast'
import {
  ApiClientError, getWorkItem, listMembers, patchWorkItem, recordProgress,
  startWorkItem, submitStoryReview, transitionWorkItem,
} from '../../lib/api'
import { formatDateTimeCN, PRIORITY_LABEL, STATUS_LABEL } from '../../lib/format'
import type { WorkItemSummary } from '../../lib/types'

interface DetailDrawerProps {
  itemKey: string | null
  onClose: () => void
  onOpenDetail: (itemKey: string) => void
  onOpenSubmitCompletion: (item: WorkItemSummary) => void
  onOpenReview: (itemKey: string, kind: 'story' | 'completion') => void
}

export function DetailDrawer({
  itemKey,
  onClose,
  onOpenDetail,
  onOpenSubmitCompletion,
  onOpenReview,
}: DetailDrawerProps) {
  const queryClient = useQueryClient()
  const { showToast } = useToast()
  const [note, setNote] = useState('')
  const [storyReviewerId, setStoryReviewerId] = useState('')
  const [editingProps, setEditingProps] = useState(false)
  const [editAssignee, setEditAssignee] = useState('')
  const [editReviewer, setEditReviewer] = useState('')
  const [editEstimate, setEditEstimate] = useState('0')
  const [editDeadline, setEditDeadline] = useState('')
  const [editPlannedStartDate, setEditPlannedStartDate] = useState('')

  const { data: item, isLoading, error } = useQuery({
    queryKey: ['work-item', itemKey],
    queryFn: () => getWorkItem(itemKey!),
    enabled: Boolean(itemKey),
  })

  const { data: members = [] } = useQuery({
    queryKey: ['project-members', item?.projectKey],
    queryFn: () => listMembers(item!.projectKey),
    enabled: Boolean(item?.projectKey),
  })

  const writableMembers = members.filter((m) => m.role !== 'viewer')

  const refreshAll = (projectKey?: string) => {
    queryClient.invalidateQueries({ queryKey: ['work-item', itemKey] })
    queryClient.invalidateQueries({ queryKey: ['dashboard'] })
    if (projectKey) queryClient.invalidateQueries({ queryKey: ['project-items', projectKey] })
  }

  const progressMut = useMutation({
    mutationFn: (content: string) => recordProgress(item!.itemKey, content),
    onSuccess: () => {
      setNote('')
      refreshAll(item?.projectKey)
      showToast(`${item?.itemKey} 动态已写入`)
    },
    onError: (err) => showToast(err instanceof ApiClientError ? err.message : '提交失败', 'error'),
  })

  const startMut = useMutation({
    mutationFn: () => startWorkItem(item!.itemKey, item!.version),
    onSuccess: () => {
      refreshAll(item?.projectKey)
      showToast(`${item?.itemKey} 已开始`)
    },
    onError: (err) => showToast(err instanceof ApiClientError ? err.message : '操作失败', 'error'),
  })

  const submitStoryMut = useMutation({
    mutationFn: (reviewerId: string) =>
      submitStoryReview(item!.itemKey, {
        reviewerId: reviewerId || undefined,
        expectedVersion: item!.version,
      }),
    onSuccess: () => {
      refreshAll(item?.projectKey)
      showToast(`${item?.itemKey} 已提交需求评审`)
    },
    onError: (err) => showToast(err instanceof ApiClientError ? err.message : '提交失败', 'error'),
  })

  const transitionMut = useMutation({
    mutationFn: (status: ItemStatus) => transitionWorkItem(item!.itemKey, status, item!.version),
    onSuccess: (updated) => {
      refreshAll(item?.projectKey)
      showToast(`${updated.itemKey} 已更新为${STATUS_LABEL[updated.status]}`)
    },
    onError: (err) => showToast(err instanceof ApiClientError ? err.message : '操作失败', 'error'),
  })

  const patchMut = useMutation({
    mutationFn: () =>
      patchWorkItem(item!.itemKey, {
        assigneeId: editAssignee || null,
        reviewerId: editReviewer || null,
        estimateDays: Number(editEstimate || 0),
        plannedStartDate: editPlannedStartDate || null,
        deadline: editDeadline || null,
        expectedVersion: item!.version,
      }),
    onSuccess: () => {
      setEditingProps(false)
      refreshAll(item?.projectKey)
      showToast(`${item?.itemKey} 属性已更新`)
    },
    onError: (err) => showToast(err instanceof ApiClientError ? err.message : '保存失败', 'error'),
  })

  const openPropsEditor = () => {
    if (!item) return
    setEditAssignee(item.assigneeId ?? '')
    setEditReviewer(item.reviewerId ?? '')
    setEditEstimate(String(item.estimateDays))
    setEditDeadline(item.deadline ?? '')
    setEditPlannedStartDate(item.plannedStartDate ?? '')
    setEditingProps((prev) => !prev)
  }

  const actions = new Set(item?.availableActions ?? [])
  const transitionActions = (item?.availableActions ?? [])
    .filter((a) => a.startsWith('transition:'))
    .map((a) => a.slice('transition:'.length) as ItemStatus)

  return (
    <Dialog open={Boolean(itemKey)} onClose={onClose} variant="sheet-end" labelledBy="detail-dialog-title">
      {isLoading || !item ? (
        <div className="flex flex-col h-full">
          <div className="p-4 sm:p-5 border-b hairline flex items-center justify-between">
            <h1 id="detail-dialog-title" className="text-sm font-semibold">
              {itemKey ?? '工作项详情'}
            </h1>
            <button
              type="button"
              onClick={onClose}
              className="w-8 h-8 inline-flex items-center justify-center rounded-lg border hairline cursor-pointer"
              aria-label="关闭详情抽屉"
            >
              <X size={15} aria-hidden="true" />
            </button>
          </div>
          <div className="p-6 text-sm text-[var(--muted-foreground)]">
            {error ? (error instanceof Error ? error.message : '加载失败') : '加载详情中…'}
          </div>
        </div>
      ) : (
        <div className="flex flex-col h-full min-h-0">
          <div className="p-4 sm:p-5 border-b hairline flex items-start justify-between gap-3 shrink-0">
            <div className="space-y-1.5 min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-xs text-[var(--muted-foreground)] tabular-nums">{item.itemKey}</span>
                <TypeGlyph type={item.type} />
                <StatusPill status={item.status} />
                <DueBadge item={item} />
              </div>
              <h1 id="detail-dialog-title" className="text-base sm:text-lg font-semibold leading-snug">
                {item.title}
              </h1>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="w-8 h-8 inline-flex items-center justify-center rounded-lg border hairline shrink-0 cursor-pointer"
              aria-label="关闭详情抽屉"
            >
              <X size={15} aria-hidden="true" />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto scroller p-4 sm:p-5 space-y-5">
            {item.description && (
              <p className="pretty-copy text-sm text-[var(--muted-foreground)] whitespace-pre-wrap">
                {item.description}
              </p>
            )}

            <div className="rounded-xl border hairline surface-subtle p-3.5 space-y-3">
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs">
                <div>
                  <div className="text-[var(--muted-foreground)]">负责人</div>
                  <div className="font-medium mt-0.5">{item.assignee?.name ?? '未指派'}</div>
                </div>
                <div>
                  <div className="text-[var(--muted-foreground)]">验收 / 评审人</div>
                  <div className="font-medium mt-0.5">{item.reviewer?.name ?? '未指定'}</div>
                </div>
                <div>
                  <div className="text-[var(--muted-foreground)]">耗时 / 预计</div>
                  <div className="font-medium tabular-nums mt-0.5">
                    {item.cycleDays ?? 0} / {item.estimateDays} 天
                  </div>
                </div>
                <div>
                  <div className="text-[var(--muted-foreground)]">计划开始日期</div>
                  <div className="font-medium tabular-nums mt-0.5">{item.plannedStartDate ?? '—'}</div>
                </div>
                <div>
                  <div className="text-[var(--muted-foreground)]">截止日期</div>
                  <div className="font-medium tabular-nums mt-0.5">{item.deadline ?? '—'}</div>
                </div>
                <div>
                  <div className="text-[var(--muted-foreground)]">优先级</div>
                  <div className="font-medium mt-0.5">{PRIORITY_LABEL[item.priority]}</div>
                </div>
                <div>
                  <div className="text-[var(--muted-foreground)]">验收模式</div>
                  <div className="font-medium mt-0.5">{item.reviewMode === 'two_stage' ? '二级验收' : '单级验收'}</div>
                </div>
              </div>

              {actions.has('edit') && (
                <div className="pt-2 border-t hairline flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={openPropsEditor}
                    className="text-xs font-medium text-[var(--primary)] hover:underline cursor-pointer"
                  >
                    {editingProps ? '收起编辑' : '编辑指派 / 排期'}
                  </button>
                </div>
              )}

              {editingProps && (
                <div className="pt-2 border-t hairline grid grid-cols-2 gap-2.5 text-xs">
                  <div>
                    <label htmlFor="edit-assignee" className="block text-[var(--muted-foreground)] mb-1">负责人</label>
                    <select
                      id="edit-assignee"
                      value={editAssignee}
                      onChange={(e) => setEditAssignee(e.target.value)}
                      className="w-full px-2 py-1.5 rounded-lg border hairline bg-[var(--background)]"
                    >
                      <option value="">未指派</option>
                      {writableMembers.map((m) => (
                        <option key={m.userId} value={m.userId}>{m.name}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label htmlFor="edit-reviewer" className="block text-[var(--muted-foreground)] mb-1">评审 / 验收人</label>
                    <select
                      id="edit-reviewer"
                      value={editReviewer}
                      onChange={(e) => setEditReviewer(e.target.value)}
                      className="w-full px-2 py-1.5 rounded-lg border hairline bg-[var(--background)]"
                    >
                      <option value="">未指定</option>
                      {writableMembers.map((m) => (
                        <option key={m.userId} value={m.userId}>{m.name}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label htmlFor="edit-estimate" className="block text-[var(--muted-foreground)] mb-1">预计天数</label>
                    <input
                      id="edit-estimate"
                      type="number"
                      min={0}
                      step={1}
                      value={editEstimate}
                      onChange={(e) => setEditEstimate(e.target.value)}
                      className="w-full px-2 py-1.5 rounded-lg border hairline bg-[var(--background)] tabular-nums"
                    />
                  </div>
                  <div>
                    <label htmlFor="edit-start-date" className="block text-[var(--muted-foreground)] mb-1">计划开始日期</label>
                    <input
                      id="edit-start-date"
                      name="plannedStartDate"
                      type="date"
                      value={editPlannedStartDate}
                      onChange={(e) => setEditPlannedStartDate(e.target.value)}
                      className="w-full px-2 py-1.5 rounded-lg border hairline bg-[var(--background)] tabular-nums"
                    />
                  </div>
                  <div>
                    <label htmlFor="edit-deadline" className="block text-[var(--muted-foreground)] mb-1">截止日期</label>
                    <input
                      id="edit-deadline"
                      type="date"
                      value={editDeadline}
                      onChange={(e) => setEditDeadline(e.target.value)}
                      className="w-full px-2 py-1.5 rounded-lg border hairline bg-[var(--background)] tabular-nums"
                    />
                  </div>
                  <div className="col-span-2 flex justify-end gap-2">
                    <button
                      type="button"
                      disabled={patchMut.isPending}
                      onClick={() => patchMut.mutate()}
                      className="px-3 py-1.5 rounded-lg bg-[var(--primary)] text-[var(--primary-foreground)] font-medium cursor-pointer"
                    >
                      {patchMut.isPending ? '保存中…' : '保存属性'}
                    </button>
                  </div>
                </div>
              )}
            </div>

            {item.parentStory && (
              <div className="rounded-xl border hairline p-3 flex items-center justify-between gap-2 text-xs">
                <span className="text-[var(--muted-foreground)]">关联需求</span>
                <button
                  type="button"
                  onClick={() => onOpenDetail(item.parentStory!.itemKey)}
                  className="font-medium text-[var(--link)] hover:underline truncate cursor-pointer"
                >
                  {item.parentStory.itemKey} · {item.parentStory.title}
                </button>
              </div>
            )}

            {item.childItems.length > 0 && (
              <div className="space-y-2">
                <h2 className="text-xs font-semibold text-[var(--muted-foreground)]">关联工作项</h2>
                <div className="rounded-xl border hairline divide-y divide-[color-mix(in_oklab,var(--border)_70%,transparent)]">
                  {item.childItems.map((ch) => (
                    <div key={ch.id} className="px-3 py-2 flex items-center justify-between gap-2 text-xs">
                      <button
                        type="button"
                        onClick={() => onOpenDetail(ch.itemKey)}
                        className="truncate hover:text-[var(--primary)] text-left cursor-pointer"
                      >
                        <span className="font-mono text-[var(--muted-foreground)] mr-2">{ch.itemKey}</span>
                        {ch.title}
                      </button>
                      <StatusPill status={ch.status} />
                    </div>
                  ))}
                </div>
              </div>
            )}

            {item.gitlabLinks.length > 0 && (
              <div className="space-y-2">
                <h2 className="text-xs font-semibold text-[var(--muted-foreground)]">GitLab 联动</h2>
                <div className="space-y-2">
                  {item.gitlabLinks.map((link) => (
                    <div key={link.id} className="rounded-xl border hairline p-3 space-y-1.5 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <a
                          href={link.url}
                          target="_blank"
                          rel="noreferrer"
                          className="font-medium text-[var(--link)] hover:underline truncate"
                        >
                          {link.linkType.toUpperCase()} · {link.title}
                        </a>
                        <span
                          className="px-2 py-0.5 rounded-full font-mono"
                          style={toneStyle(link.status === 'merged' || link.status === 'success' ? 'success' : link.status === 'failed' ? 'error' : 'primary')}
                        >
                          {link.status}
                        </span>
                      </div>
                      {link.sourceBranch && (
                        <div className="flex items-center justify-between gap-2 text-[var(--muted-foreground)]">
                          <code className="font-mono truncate">{link.sourceBranch}</code>
                          <CopyButton value={link.sourceBranch} label="分支" ariaLabel="复制分支名" />
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="space-y-2.5">
              <h2 className="text-xs font-semibold text-[var(--muted-foreground)]">进度与通知时间线</h2>
              <ol className="space-y-2.5 border-s-2 hairline ps-3.5">
                {item.activities.map((act) => (
                  <li key={act.id} className="text-xs space-y-0.5">
                    <div className="flex items-center gap-2">
                      <span className="font-medium">{act.actor?.name ?? '系统 / GitLab'}</span>
                      <span className="text-[var(--muted-foreground)] tabular-nums">{formatDateTimeCN(act.createdAt)}</span>
                    </div>
                    <p className="pretty-copy text-[var(--muted-foreground)] whitespace-pre-wrap">{act.content}</p>
                  </li>
                ))}
              </ol>
            </div>
          </div>

          <div className="p-4 border-t hairline space-y-2.5 shrink-0 bg-[var(--card)]">
            {actions.has('recordProgress') && (
              <form
                onSubmit={(e) => {
                  e.preventDefault()
                  if (note.trim()) progressMut.mutate(note.trim())
                }}
                className="flex items-center gap-2"
              >
                <label htmlFor="quick-progress-note" className="visually-hidden">记录进度</label>
                <input
                  id="quick-progress-note"
                  type="text"
                  required
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="记录最新进度…"
                  className="flex-1 min-w-0 px-3 py-2 rounded-lg border hairline bg-[var(--background)] text-xs"
                />
                <button
                  type="submit"
                  disabled={progressMut.isPending}
                  className="px-3 py-2 rounded-lg border hairline text-xs font-medium hover:border-[var(--primary)] shrink-0 cursor-pointer"
                >
                  记录进度
                </button>
              </form>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                {transitionActions.map((nextStatus) => (
                  <button
                    key={nextStatus}
                    type="button"
                    disabled={transitionMut.isPending}
                    onClick={() => transitionMut.mutate(nextStatus)}
                    className="px-2.5 py-1.5 rounded-lg border hairline text-xs text-[var(--muted-foreground)] hover:text-[var(--foreground)] cursor-pointer"
                  >
                    设为{STATUS_LABEL[nextStatus]}
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-2 ms-auto">
                {actions.has('start') && (
                  <button
                    type="button"
                    disabled={startMut.isPending}
                    onClick={() => startMut.mutate()}
                    className="px-3.5 py-2 rounded-lg bg-[var(--primary)] text-[var(--primary-foreground)] text-xs font-semibold cursor-pointer"
                  >
                    开始工作
                  </button>
                )}
                {actions.has('submitStoryReview') && (
                  <div className="flex items-center gap-2">
                    {!item.reviewerId && (
                      <select
                        aria-label="选择需求评审人"
                        value={storyReviewerId}
                        onChange={(e) => setStoryReviewerId(e.target.value)}
                        className="px-2 py-1.5 rounded-lg border hairline bg-[var(--background)] text-xs"
                      >
                        <option value="">选择评审人</option>
                        {writableMembers.map((m) => (
                          <option key={m.userId} value={m.userId}>{m.name}</option>
                        ))}
                      </select>
                    )}
                    <button
                      type="button"
                      disabled={submitStoryMut.isPending}
                      onClick={() => submitStoryMut.mutate(storyReviewerId)}
                      className="px-3.5 py-2 rounded-lg bg-[var(--primary)] text-[var(--primary-foreground)] text-xs font-semibold cursor-pointer"
                    >
                      提交需求评审
                    </button>
                  </div>
                )}
                {actions.has('submitCompletion') && (
                  <button
                    type="button"
                    onClick={() => onOpenSubmitCompletion(item)}
                    className="px-3.5 py-2 rounded-lg bg-[var(--primary)] text-[var(--primary-foreground)] text-xs font-semibold cursor-pointer"
                  >
                    提交完成
                  </button>
                )}
                {actions.has('decideStoryReview') && (
                  <button
                    type="button"
                    onClick={() => onOpenReview(item.itemKey, 'story')}
                    className="px-3.5 py-2 rounded-lg bg-[var(--primary)] text-[var(--primary-foreground)] text-xs font-semibold cursor-pointer"
                  >
                    填写评审结论
                  </button>
                )}
                {actions.has('decideCompletion') && (
                  <button
                    type="button"
                    onClick={() => onOpenReview(item.itemKey, 'completion')}
                    className="px-3.5 py-2 rounded-lg bg-[var(--primary)] text-[var(--primary-foreground)] text-xs font-semibold cursor-pointer"
                  >
                    填写验收结论
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </Dialog>
  )
}
