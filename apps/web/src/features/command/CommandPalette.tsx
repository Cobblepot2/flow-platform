import { Search } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { StatusPill } from '../../components/Badges'
import { Dialog } from '../../components/Dialog'
import type { Project, PublicUser, WorkItemSummary } from '../../lib/types'

interface CommandPaletteProps {
  open: boolean
  user: PublicUser
  activeProject: Project | null
  items: WorkItemSummary[]
  onClose: () => void
  onNavigate: (path: string) => void
  onOpenDetail: (itemKey: string) => void
}

export function CommandPalette({
  open,
  user,
  activeProject,
  items,
  onClose,
  onNavigate,
  onOpenDetail,
}: CommandPaletteProps) {
  const [query, setQuery] = useState('')
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (open) {
      setQuery('')
      requestAnimationFrame(() => inputRef.current?.focus())
    }
  }, [open])

  const q = query.trim().toLowerCase()
  const key = activeProject?.key
  const viewCmds = [
    { label: '切换到：我的聚焦', path: '/my' },
    ...(key
      ? [
          { label: '切换到：协作看板', path: `/p/${key}/board` },
          { label: '切换到：需求与验收', path: `/p/${key}/stories` },
          { label: '切换到：项目设置', path: `/p/${key}/settings` },
        ]
      : []),
    { label: '切换到：令牌与 MCP', path: '/settings/tokens' },
    ...(user.globalRole === 'admin' ? [{ label: '切换到：管理', path: '/admin' }] : []),
  ].filter((v) => !q || v.label.toLowerCase().includes(q))

  const matchedItems = items.filter(
    (i) => !q || i.itemKey.toLowerCase().includes(q) || i.title.toLowerCase().includes(q) || (i.assignee?.name ?? '').toLowerCase().includes(q),
  )

  return (
    <Dialog open={open} onClose={onClose} variant="modal-card" labelledBy="cmd-dialog-title">
      <div className="p-4 space-y-3">
        <div className="flex items-center justify-between gap-2.5 pb-2 border-b hairline">
          <h1 id="cmd-dialog-title" className="visually-hidden">快捷命令与工作项检索</h1>
          <Search size={16} aria-hidden="true" className="shrink-0 text-[var(--muted-foreground)]" />
          <label htmlFor="cmd-input" className="visually-hidden">输入关键词搜索工作项或切换视图</label>
          <input
            ref={inputRef}
            id="cmd-input"
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder=""
            className="w-full bg-transparent text-sm outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            className="px-2 py-1 rounded border hairline text-xs font-mono cursor-pointer"
          >
            Esc
          </button>
        </div>

        <div className="max-h-72 overflow-y-auto scroller space-y-1">
          {viewCmds.map((v) => (
            <button
              key={v.path}
              type="button"
              onClick={() => {
                onClose()
                onNavigate(v.path)
              }}
              className="w-full text-left px-3 py-2 rounded-lg text-xs font-medium hover:bg-[color-mix(in_oklab,var(--primary)_10%,transparent)] flex items-center justify-between cursor-pointer"
            >
              <span>{v.label}</span>
              <span className="text-[var(--muted-foreground)]">视图</span>
            </button>
          ))}
          {matchedItems.map((it) => (
            <button
              key={it.id}
              type="button"
              onClick={() => {
                onClose()
                onOpenDetail(it.itemKey)
              }}
              className="w-full text-left px-3 py-2 rounded-lg text-xs hover:bg-[color-mix(in_oklab,var(--primary)_10%,transparent)] flex items-center justify-between gap-3 cursor-pointer"
            >
              <span className="truncate">
                <span className="font-mono text-[var(--muted-foreground)] mr-2">{it.itemKey}</span>
                {it.title}
              </span>
              <StatusPill status={it.status} />
            </button>
          ))}
        </div>
      </div>
    </Dialog>
  )
}
