import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { X } from 'lucide-react'
import { useEffect, useState } from 'react'
import type { ItemType, ReviewMode } from '@maxout/shared'
import { dateInTimeZone, defaultWorkItemPriority, fridayOnOrAfter, priorities, severities } from '@maxout/shared'
import { Dialog } from '../../components/Dialog'
import { useToast } from '../../components/Toast'
import { ApiClientError, createWorkItem, listIterations, listMembers, listProjectItems } from '../../lib/api'
import { PRIORITY_LABEL } from '../../lib/format'
import type { Priority, Severity } from '../../lib/types'

interface CreateItemModalProps {
  open: boolean
  projectKey: string | null
  onClose: () => void
}

export function CreateItemModal({ open, projectKey, onClose }: CreateItemModalProps) {
  const queryClient = useQueryClient()
  const { showToast } = useToast()
  const [type, setType] = useState<ItemType>('task')
  const [title, setTitle] = useState('')
  const [priority, setPriority] = useState<Priority>(defaultWorkItemPriority)
  const [assigneeId, setAssigneeId] = useState('')
  const [reviewerId, setReviewerId] = useState('')
  const [plannedStartDate, setPlannedStartDate] = useState<string | null>(null)
  const [deadlineOverride, setDeadlineOverride] = useState<string | null>(null)
  const [iterationId, setIterationId] = useState('')
  const [parentStoryId, setParentStoryId] = useState('')
  const [reviewMode, setReviewMode] = useState<ReviewMode>('single')
  const [severity, setSeverity] = useState<Severity>('major')
  const [environment, setEnvironment] = useState('')
  const [description, setDescription] = useState('')
  const [errorMsg, setErrorMsg] = useState('')
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})

  useEffect(() => {
    if (!open) {
      setTitle('')
      setDescription('')
      setPriority(defaultWorkItemPriority)
      setPlannedStartDate(null)
      setDeadlineOverride(null)
      setEnvironment('')
      setErrorMsg('')
      setFieldErrors({})
    }
  }, [open])

  const { data: members = [] } = useQuery({
    queryKey: ['project-members', projectKey],
    queryFn: () => listMembers(projectKey!),
    enabled: open && Boolean(projectKey),
  })
  const { data: iterations = [] } = useQuery({
    queryKey: ['project-iterations', projectKey],
    queryFn: () => listIterations(projectKey!),
    enabled: open && Boolean(projectKey),
  })
  const { data: stories = [] } = useQuery({
    queryKey: ['project-stories', projectKey],
    queryFn: () => listProjectItems(projectKey!, { type: 'story' }),
    enabled: open && Boolean(projectKey) && type !== 'story',
  })

  const writableMembers = members.filter((m) => m.role !== 'viewer')
  const startDate = plannedStartDate ?? dateInTimeZone(new Date())
  const deadline = deadlineOverride ?? fridayOnOrAfter(startDate) ?? ''

  const createMut = useMutation({
    mutationFn: () => {
      if (!projectKey) throw new Error('请先选择项目')
      const base = {
        title: title.trim(),
        description: description.trim() || undefined,
        priority,
        iterationId: iterationId || null,
        assigneeId: assigneeId || null,
        reviewerId: reviewerId || null,
        plannedStartDate: startDate,
        deadline: deadline || null,
      }
      if (type === 'story') {
        return createWorkItem(projectKey, { ...base, type: 'story', reviewMode: 'single' })
      }
      if (type === 'bug') {
        return createWorkItem(projectKey, {
          ...base,
          type: 'bug',
          parentStoryId: parentStoryId || null,
          reviewMode,
          severity,
          environment: environment.trim() || null,
        })
      }
      return createWorkItem(projectKey, {
        ...base,
        type: 'task',
        parentStoryId: parentStoryId || null,
        reviewMode,
      })
    },
    onSuccess: (created) => {
      queryClient.invalidateQueries({ queryKey: ['project-items', projectKey] })
      queryClient.invalidateQueries({ queryKey: ['dashboard'] })
      if (type === 'story') queryClient.invalidateQueries({ queryKey: ['project-stories', projectKey] })
      onClose()
      showToast(`已创建 ${created.itemKey} · ${created.title}`)
    },
    onError: (err) => {
      if (err instanceof ApiClientError) {
        setErrorMsg(err.message)
        setFieldErrors(err.fieldErrors ?? {})
      } else {
        setErrorMsg('创建失败')
      }
    },
  })

  return (
    <Dialog open={open} onClose={onClose} variant="modal-card" labelledBy="create-dialog-title">
      <form
        onSubmit={(e) => {
          e.preventDefault()
          setErrorMsg('')
          setFieldErrors({})
          createMut.mutate()
        }}
        className="p-5 sm:p-6 space-y-4"
      >
        <div className="flex items-center justify-between gap-3">
          <h1 id="create-dialog-title" className="text-base font-semibold">新建工作项</h1>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 inline-flex items-center justify-center rounded-lg border hairline cursor-pointer"
            aria-label="关闭新建弹窗"
          >
            <X size={15} aria-hidden="true" />
          </button>
        </div>

        <fieldset className="space-y-2 border-0 p-0 m-0">
          <legend className="text-xs font-medium text-[var(--muted-foreground)] mb-1.5">工作项类型</legend>
          <div className="grid grid-cols-3 gap-2">
            {(['task', 'story', 'bug'] as const).map((t) => (
              <label key={t} className="choice-card p-2.5 flex items-center gap-2 text-xs font-medium">
                <input
                  type="radio"
                  name="type"
                  value={t}
                  checked={type === t}
                  onChange={() => setType(t)}
                  className="accent-[var(--primary)]"
                />
                <span>{t === 'task' ? '任务 Task' : t === 'story' ? '需求 Story' : '缺陷 Bug'}</span>
              </label>
            ))}
          </div>
        </fieldset>

        <div className={`field-group space-y-1.5 ${fieldErrors.title ? 'has-error-fallback' : ''}`}>
          <label htmlFor="new-title" className="block text-xs font-medium">
            标题 <span className="text-[var(--error)]">*</span>
          </label>
          <input
            id="new-title"
            type="text"
            required
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="输入工作项标题"
            className="w-full px-3 py-2 rounded-lg border hairline bg-[var(--background)] text-sm"
          />
          <p className="field-error text-xs text-[var(--error)]">{fieldErrors.title ?? '请输入工作项标题。'}</p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="space-y-1.5">
            <label htmlFor="new-assignee" className="block text-xs font-medium">负责人</label>
            <select
              id="new-assignee"
              value={assigneeId}
              onChange={(e) => setAssigneeId(e.target.value)}
              className="w-full px-2.5 py-2 rounded-lg border hairline bg-[var(--background)] text-xs"
            >
              <option value="">暂不指派</option>
              {writableMembers.map((m) => (
                <option key={m.userId} value={m.userId}>{m.name}</option>
              ))}
            </select>
          </div>
          <div className="space-y-1.5">
            <label htmlFor="new-start-date" className="block text-xs font-medium">开始日期</label>
            <input
              id="new-start-date"
              name="plannedStartDate"
              type="date"
              required
              value={startDate}
              onChange={(e) => setPlannedStartDate(e.target.value)}
              aria-invalid={fieldErrors.plannedStartDate ? true : undefined}
              aria-describedby={fieldErrors.plannedStartDate ? 'new-start-date-error' : undefined}
              className="w-full px-2.5 py-2 rounded-lg border hairline bg-[var(--background)] text-xs tabular-nums"
            />
            {fieldErrors.plannedStartDate && (
              <p id="new-start-date-error" className="text-xs text-[var(--error)]">{fieldErrors.plannedStartDate}</p>
            )}
          </div>
          <div className="space-y-1.5">
            <label htmlFor="new-deadline" className="block text-xs font-medium">截止日期</label>
            <input
              id="new-deadline"
              name="deadline"
              type="date"
              value={deadline}
              onChange={(e) => setDeadlineOverride(e.target.value)}
              aria-invalid={fieldErrors.deadline ? true : undefined}
              aria-describedby={fieldErrors.deadline ? 'new-deadline-error' : undefined}
              className="w-full px-2.5 py-2 rounded-lg border hairline bg-[var(--background)] text-xs tabular-nums"
            />
            {fieldErrors.deadline && (
              <p id="new-deadline-error" className="text-xs text-[var(--error)]">{fieldErrors.deadline}</p>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="space-y-1.5">
            <label htmlFor="new-priority" className="block text-xs font-medium">优先级</label>
            <select
              id="new-priority"
              value={priority}
              onChange={(e) => setPriority(e.target.value as Priority)}
              className="w-full px-2.5 py-2 rounded-lg border hairline bg-[var(--background)] text-xs"
            >
              {priorities.map((p) => (
                <option key={p} value={p}>{PRIORITY_LABEL[p]}</option>
              ))}
            </select>
          </div>
          <div className="space-y-1.5">
            <label htmlFor="new-reviewer" className="block text-xs font-medium">
              {type === 'story' ? '评审人' : '验收人'}
            </label>
            <select
              id="new-reviewer"
              value={reviewerId}
              onChange={(e) => setReviewerId(e.target.value)}
              className="w-full px-2.5 py-2 rounded-lg border hairline bg-[var(--background)] text-xs"
            >
              <option value="">默认规则</option>
              {writableMembers.map((m) => (
                <option key={m.userId} value={m.userId}>{m.name}</option>
              ))}
            </select>
          </div>
          <div className="space-y-1.5">
            <label htmlFor="new-iteration" className="block text-xs font-medium">迭代</label>
            <select
              id="new-iteration"
              value={iterationId}
              onChange={(e) => setIterationId(e.target.value)}
              className="w-full px-2.5 py-2 rounded-lg border hairline bg-[var(--background)] text-xs"
            >
              <option value="">暂不归属</option>
              {iterations.map((it) => (
                <option key={it.id} value={it.id}>{it.name}</option>
              ))}
            </select>
          </div>
        </div>

        {type !== 'story' && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label htmlFor="new-story" className="block text-xs font-medium">关联需求</label>
              <select
                id="new-story"
                value={parentStoryId}
                onChange={(e) => setParentStoryId(e.target.value)}
                className="w-full px-2.5 py-2 rounded-lg border hairline bg-[var(--background)] text-xs"
              >
                <option value="">不关联需求</option>
                {stories.map((s) => (
                  <option key={s.id} value={s.id}>{s.itemKey} · {s.title}</option>
                ))}
              </select>
            </div>
            <div className="space-y-1.5">
              <label htmlFor="new-review-mode" className="block text-xs font-medium">验收模式</label>
              <select
                id="new-review-mode"
                value={reviewMode}
                onChange={(e) => setReviewMode(e.target.value as ReviewMode)}
                className="w-full px-2.5 py-2 rounded-lg border hairline bg-[var(--background)] text-xs"
              >
                <option value="single">单级验收（指派人）</option>
                <option value="two_stage">二级验收（指派人 + 需求发起人）</option>
              </select>
            </div>
          </div>
        )}

        {type === 'bug' && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label htmlFor="new-severity" className="block text-xs font-medium">严重程度</label>
              <select
                id="new-severity"
                value={severity}
                onChange={(e) => setSeverity(e.target.value as Severity)}
                className="w-full px-2.5 py-2 rounded-lg border hairline bg-[var(--background)] text-xs"
              >
                {severities.map((s) => (
                  <option key={s} value={s}>{s}</option>
                ))}
              </select>
            </div>
            <div className="space-y-1.5">
              <label htmlFor="new-env" className="block text-xs font-medium">复现环境</label>
              <input
                id="new-env"
                type="text"
                value={environment}
                onChange={(e) => setEnvironment(e.target.value)}
                placeholder="内网测试 / 线上"
                className="w-full px-2.5 py-2 rounded-lg border hairline bg-[var(--background)] text-xs"
              />
            </div>
          </div>
        )}

        <div className="space-y-1.5">
          <label htmlFor="new-desc" className="block text-xs font-medium">补充说明</label>
          <textarea
            id="new-desc"
            rows={3}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="补充说明（可选）"
            className="w-full px-3 py-2 rounded-lg border hairline bg-[var(--background)] text-xs"
          />
        </div>

        {errorMsg && (
          <p role="alert" className="text-xs text-[var(--error)]">{errorMsg}</p>
        )}

        <div className="pt-2 border-t hairline flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-2 rounded-lg border hairline text-xs font-medium cursor-pointer"
          >
            取消
          </button>
          <button
            type="submit"
            disabled={createMut.isPending}
            className="px-4 py-2 rounded-lg bg-[var(--primary)] text-[var(--primary-foreground)] text-xs font-semibold cursor-pointer"
          >
            {createMut.isPending ? '创建中…' : '创建'}
          </button>
        </div>
      </form>
    </Dialog>
  )
}
