import { useMutation, useQueryClient } from '@tanstack/react-query'
import { X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Dialog } from '../../components/Dialog'
import { useToast } from '../../components/Toast'
import { ApiClientError, submitCompletion } from '../../lib/api'
import type { WorkItemSummary } from '../../lib/types'

interface SubmitCompletionModalProps {
  target: WorkItemSummary | null
  onClose: () => void
}

export function SubmitCompletionModal({ target, onClose }: SubmitCompletionModalProps) {
  const queryClient = useQueryClient()
  const { showToast } = useToast()
  const [completionNote, setCompletionNote] = useState('')
  const [errorMsg, setErrorMsg] = useState('')

  useEffect(() => {
    if (!target) {
      setCompletionNote('')
      setErrorMsg('')
    }
  }, [target])

  const submitMut = useMutation({
    mutationFn: () => submitCompletion(target!.itemKey, {
      completionNote: completionNote.trim(),
      expectedVersion: target!.version,
    }),
    onSuccess: (updated) => {
      queryClient.invalidateQueries({ queryKey: ['work-item', updated.itemKey] })
      queryClient.invalidateQueries({ queryKey: ['project-items', updated.projectKey] })
      queryClient.invalidateQueries({ queryKey: ['dashboard'] })
      onClose()
      showToast(`${updated.itemKey} 已提交验收`)
    },
    onError: (err) => {
      setErrorMsg(err instanceof ApiClientError ? err.message : '提交失败')
    },
  })

  return (
    <Dialog
      open={Boolean(target)}
      onClose={onClose}
      variant="modal-card"
      closedBy="closerequest"
      labelledBy="completion-dialog-title"
    >
      <form
        onSubmit={(e) => {
          e.preventDefault()
          if (!completionNote.trim()) {
            setErrorMsg('请填写完成说明')
            return
          }
          setErrorMsg('')
          submitMut.mutate()
        }}
        className="p-5 sm:p-6 space-y-4"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h1 id="completion-dialog-title" className="text-base font-semibold">提交完成并送审</h1>
            {target && (
              <p className="text-xs text-[var(--muted-foreground)] mt-0.5">
                {target.itemKey} · {target.title}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 inline-flex items-center justify-center rounded-lg border hairline cursor-pointer"
            aria-label="关闭提交完成弹窗"
          >
            <X size={15} aria-hidden="true" />
          </button>
        </div>

        <div className={`field-group space-y-1.5 ${errorMsg ? 'has-error-fallback' : ''}`}>
          <label htmlFor="completion-note-input" className="block text-xs font-medium">
            完成情况说明 <span className="text-[var(--error)]">*</span>
          </label>
          <textarea
            id="completion-note-input"
            rows={4}
            required
            value={completionNote}
            onChange={(e) => setCompletionNote(e.target.value)}
            placeholder="填写完成结果、自测范围或关联 MR"
            className="w-full px-3 py-2 rounded-lg border hairline bg-[var(--background)] text-xs"
          />
          <p className="field-error text-xs text-[var(--error)]">{errorMsg || '请填写有效完成说明。'}</p>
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
            disabled={submitMut.isPending}
            className="px-4 py-2 rounded-lg bg-[var(--primary)] text-[var(--primary-foreground)] text-xs font-semibold cursor-pointer"
          >
            {submitMut.isPending ? '提交中…' : '提交验收'}
          </button>
        </div>
      </form>
    </Dialog>
  )
}
