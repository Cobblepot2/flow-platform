import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Dialog } from '../../components/Dialog'
import { useToast } from '../../components/Toast'
import { ApiClientError, decideCompletion, decideStoryReview, getWorkItem } from '../../lib/api'
import { formatDateTimeCN } from '../../lib/format'

export interface ReviewTarget {
  itemKey: string
  kind: 'story' | 'completion'
}

interface ReviewModalProps {
  target: ReviewTarget | null
  onClose: () => void
}

export function ReviewModal({ target, onClose }: ReviewModalProps) {
  const queryClient = useQueryClient()
  const { showToast } = useToast()
  const [decision, setDecision] = useState<'pass' | 'reject' | 'clarify'>('pass')
  const [note, setNote] = useState('')
  const [errorMsg, setErrorMsg] = useState('')

  useEffect(() => {
    if (target) {
      setDecision('pass')
      setNote('')
      setErrorMsg('')
    }
  }, [target])

  const { data: detail, isLoading } = useQuery({
    queryKey: ['work-item', target?.itemKey],
    queryFn: () => getWorkItem(target!.itemKey),
    enabled: Boolean(target?.itemKey),
  })

  const decideMut = useMutation({
    mutationFn: () => {
      if (!target || !detail) throw new Error('工作项未加载')
      if (target.kind === 'story') {
        return decideStoryReview(detail.itemKey, {
          decision,
          comment: note.trim() || undefined,
          expectedVersion: detail.version,
        })
      }
      return decideCompletion(detail.itemKey, {
        decision: decision === 'pass' ? 'pass' : 'reject',
        comment: note.trim(),
        expectedVersion: detail.version,
      })
    },
    onSuccess: (updated) => {
      queryClient.invalidateQueries({ queryKey: ['work-item', updated.itemKey] })
      queryClient.invalidateQueries({ queryKey: ['project-items', updated.projectKey] })
      queryClient.invalidateQueries({ queryKey: ['dashboard'] })
      onClose()
      showToast(`${updated.itemKey} 结论已提交`)
    },
    onError: (err) => {
      setErrorMsg(err instanceof ApiClientError ? err.message : '提交结论失败')
    },
  })

  const noteRequired = target?.kind === 'completion' || decision !== 'pass'

  return (
    <Dialog
      open={Boolean(target)}
      onClose={onClose}
      variant="modal-card"
      closedBy="closerequest"
      labelledBy="review-dialog-title"
    >
      <form
        onSubmit={(e) => {
          e.preventDefault()
          if (noteRequired && !note.trim()) {
            setErrorMsg('请填写意见说明')
            return
          }
          setErrorMsg('')
          decideMut.mutate()
        }}
        className="p-5 sm:p-6 space-y-4"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h1 id="review-dialog-title" className="text-base font-semibold">
              {target?.kind === 'story' ? '需求评审结论' : '完工验收结论'}
            </h1>
            {detail && (
              <p className="text-xs text-[var(--muted-foreground)] mt-0.5">
                {detail.itemKey} · {detail.title}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 inline-flex items-center justify-center rounded-lg border hairline cursor-pointer"
            aria-label="关闭验收弹窗"
          >
            <X size={15} aria-hidden="true" />
          </button>
        </div>

        {isLoading ? (
          <div className="text-xs text-[var(--muted-foreground)] py-4">读取提交详情中…</div>
        ) : (
          detail?.completionNote && target?.kind === 'completion' && (
            <div className="rounded-xl border hairline surface-subtle p-3 space-y-1.5 text-xs">
              <div className="flex items-center justify-between text-[var(--muted-foreground)]">
                <span>提交人：{detail.assignee?.name ?? '—'}</span>
                <span className="tabular-nums">
                  {detail.completionSubmission ? formatDateTimeCN(detail.completionSubmission.createdAt) : ''}
                </span>
              </div>
              <p className="text-[var(--foreground)] whitespace-pre-wrap">{detail.completionNote}</p>
            </div>
          )
        )}

        <fieldset className="space-y-2 border-0 p-0 m-0">
          <legend className="text-xs font-medium text-[var(--muted-foreground)] mb-1.5">结论决定</legend>
          <div className={`grid gap-2.5 ${target?.kind === 'story' ? 'grid-cols-3' : 'grid-cols-2'}`}>
            <label className="choice-card p-2.5 flex items-center gap-2 text-xs font-medium">
              <input
                type="radio"
                name="decision"
                value="pass"
                checked={decision === 'pass'}
                onChange={() => setDecision('pass')}
                className="accent-[var(--success)]"
              />
              <span>通过</span>
            </label>
            {target?.kind === 'story' && (
              <label className="choice-card p-2.5 flex items-center gap-2 text-xs font-medium">
                <input
                  type="radio"
                  name="decision"
                  value="clarify"
                  checked={decision === 'clarify'}
                  onChange={() => setDecision('clarify')}
                  className="accent-[var(--warning)]"
                />
                <span>待明确</span>
              </label>
            )}
            <label className="choice-card p-2.5 flex items-center gap-2 text-xs font-medium">
              <input
                type="radio"
                name="decision"
                value="reject"
                checked={decision === 'reject'}
                onChange={() => setDecision('reject')}
                className="accent-[var(--error)]"
              />
              <span>{target?.kind === 'story' ? '拒绝' : '退回修改'}</span>
            </label>
          </div>
        </fieldset>

        <div className={`field-group space-y-1.5 ${errorMsg ? 'has-error-fallback' : ''}`}>
          <label htmlFor="review-note" className="block text-xs font-medium">
            评审 / 验收意见 {noteRequired && <span className="text-[var(--error)]">*</span>}
          </label>
          <textarea
            id="review-note"
            rows={3}
            required={noteRequired}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="填写评审或验收意见"
            className="w-full px-3 py-2 rounded-lg border hairline bg-[var(--background)] text-xs"
          />
          <p className="field-error text-xs text-[var(--error)]">{errorMsg || '请填写意见说明。'}</p>
        </div>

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
            disabled={decideMut.isPending || !detail}
            className="px-4 py-2 rounded-lg bg-[var(--primary)] text-[var(--primary-foreground)] text-xs font-semibold cursor-pointer"
          >
            {decideMut.isPending ? '提交中…' : '确认结论'}
          </button>
        </div>
      </form>
    </Dialog>
  )
}
