import { useMutation, useQueryClient } from '@tanstack/react-query'
import { X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Dialog } from '../../components/Dialog'
import { useToast } from '../../components/Toast'
import { ApiClientError, createProject } from '../../lib/api'
import type { Project } from '../../lib/types'

interface CreateProjectModalProps {
  open: boolean
  onClose: () => void
  onCreated: (project: Project) => void
}

export function CreateProjectModal({ open, onClose, onCreated }: CreateProjectModalProps) {
  const queryClient = useQueryClient()
  const { showToast } = useToast()
  const [key, setKey] = useState('')
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [errorMsg, setErrorMsg] = useState('')

  useEffect(() => {
    if (!open) {
      setKey('')
      setName('')
      setDescription('')
      setErrorMsg('')
    }
  }, [open])

  const createMut = useMutation({
    mutationFn: () => createProject({
      key: key.trim().toUpperCase(),
      name: name.trim(),
      description: description.trim() || undefined,
    }),
    onSuccess: (created) => {
      queryClient.invalidateQueries({ queryKey: ['projects'] })
      onCreated(created)
      onClose()
      showToast(`已创建项目 ${created.key}`)
    },
    onError: (err) => setErrorMsg(err instanceof ApiClientError ? err.message : '创建失败'),
  })

  return (
    <Dialog open={open} onClose={onClose} variant="modal-card" labelledBy="create-project-title">
      <form
        onSubmit={(e) => {
          e.preventDefault()
          setErrorMsg('')
          createMut.mutate()
        }}
        className="p-5 sm:p-6 space-y-4"
      >
        <div className="flex items-center justify-between gap-3">
          <h1 id="create-project-title" className="text-base font-semibold">新建项目</h1>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 inline-flex items-center justify-center rounded-lg border hairline cursor-pointer"
            aria-label="关闭新建项目弹窗"
          >
            <X size={15} aria-hidden="true" />
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="space-y-1.5">
            <label htmlFor="proj-key" className="block text-xs font-medium">
              项目短码 <span className="text-[var(--error)]">*</span>
            </label>
            <input
              id="proj-key"
              type="text"
              required
              pattern="^[A-Za-z][A-Za-z0-9]{1,7}$"
              value={key}
              onChange={(e) => setKey(e.target.value.toUpperCase())}
              placeholder="FLOW"
              className="w-full px-3 py-2 rounded-lg border hairline bg-[var(--background)] text-xs font-mono uppercase"
            />
          </div>
          <div className="sm:col-span-2 space-y-1.5">
            <label htmlFor="proj-name" className="block text-xs font-medium">
              项目名称 <span className="text-[var(--error)]">*</span>
            </label>
            <input
              id="proj-name"
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="输入项目名称"
              className="w-full px-3 py-2 rounded-lg border hairline bg-[var(--background)] text-xs"
            />
          </div>
        </div>

        <div className="space-y-1.5">
          <label htmlFor="proj-desc" className="block text-xs font-medium">说明</label>
          <textarea
            id="proj-desc"
            rows={2}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="项目简介（可选）"
            className="w-full px-3 py-2 rounded-lg border hairline bg-[var(--background)] text-xs"
          />
        </div>

        {errorMsg && <p role="alert" className="text-xs text-[var(--error)]">{errorMsg}</p>}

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
