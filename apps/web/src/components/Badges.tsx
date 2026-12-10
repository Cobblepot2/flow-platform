import type { CSSProperties } from 'react'
import type { ItemStatus, ItemType } from '@maxout/shared'
import { DUE_LABEL, GLOBAL_ROLE_LABEL, PRIORITY_LABEL, STATUS_LABEL, TYPE_LABEL } from '../lib/format'
import type { GlobalRole, Priority, WorkItemSummary } from '../lib/types'

export type Tone = 'primary' | 'success' | 'warning' | 'error' | 'muted'

export function toneStyle(tone: Tone): CSSProperties {
  if (tone === 'primary') {
    return {
      background: 'color-mix(in oklab, var(--primary) 13%, transparent)',
      color: 'var(--primary)',
      border: '1px solid color-mix(in oklab, var(--primary) 26%, transparent)',
    }
  }
  if (tone === 'success') {
    return {
      background: 'color-mix(in oklab, var(--success) 14%, transparent)',
      color: 'var(--success)',
      border: '1px solid color-mix(in oklab, var(--success) 28%, transparent)',
    }
  }
  if (tone === 'warning') {
    return {
      background: 'color-mix(in oklab, var(--warning) 14%, transparent)',
      color: 'var(--warning)',
      border: '1px solid color-mix(in oklab, var(--warning) 30%, transparent)',
    }
  }
  if (tone === 'error') {
    return {
      background: 'color-mix(in oklab, var(--error) 13%, transparent)',
      color: 'var(--error)',
      border: '1px solid color-mix(in oklab, var(--error) 28%, transparent)',
    }
  }
  return {
    background: 'color-mix(in oklab, var(--muted-foreground) 10%, transparent)',
    color: 'var(--muted-foreground)',
    border: '1px solid color-mix(in oklab, var(--border) 80%, transparent)',
  }
}

export function statusTone(status: ItemStatus): Tone {
  if (status === 'done' || status === 'approved') return 'success'
  if (status === 'in_progress') return 'primary'
  if (status === 'pending_review' || status === 'in_review' || status === 'paused') return 'warning'
  return 'muted'
}

export function StatusPill({ status }: { status: ItemStatus }) {
  const tone = statusTone(status)
  let glyph = <circle cx="8" cy="8" r="5.5" stroke="currentColor" strokeWidth="1.5" strokeDasharray="2.5 2" />
  if (status === 'done' || status === 'approved') {
    glyph = (
      <>
        <circle cx="8" cy="8" r="6" stroke="currentColor" strokeWidth="1.4" />
        <path d="M5.2 8.2L7.1 10.1L10.8 6.2" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
      </>
    )
  } else if (status === 'in_progress') {
    glyph = (
      <>
        <circle cx="8" cy="8" r="6" stroke="currentColor" strokeWidth="1.4" />
        <path d="M8 2A6 6 0 0 1 14 8H8V2Z" fill="currentColor" />
      </>
    )
  } else if (status === 'pending_review' || status === 'in_review') {
    glyph = (
      <>
        <circle cx="8" cy="8" r="6" stroke="currentColor" strokeWidth="1.4" />
        <circle cx="8" cy="8" r="2.2" fill="currentColor" />
      </>
    )
  }

  return (
    <span
      className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-medium whitespace-nowrap"
      style={toneStyle(tone)}
    >
      <svg width="13" height="13" viewBox="0 0 16 16" fill="none" aria-hidden="true">
        {glyph}
      </svg>
      <span>{STATUS_LABEL[status] ?? status}</span>
    </span>
  )
}

export function TypeGlyph({ type }: { type: ItemType }) {
  if (type === 'story') {
    return (
      <span className="inline-flex items-center gap-1 text-xs font-medium text-[var(--primary)] whitespace-nowrap">
        <svg width="12" height="12" viewBox="0 0 16 16" fill="none" aria-hidden="true">
          <path d="M8 2L14 8L8 14L2 8L8 2Z" stroke="currentColor" strokeWidth="1.5" />
        </svg>
        {TYPE_LABEL.story}
      </span>
    )
  }
  if (type === 'bug') {
    return (
      <span className="inline-flex items-center gap-1 text-xs font-medium text-[var(--error)] whitespace-nowrap">
        <svg width="12" height="12" viewBox="0 0 16 16" fill="none" aria-hidden="true">
          <circle cx="8" cy="8" r="5.5" stroke="currentColor" strokeWidth="1.5" />
          <line x1="8" y1="5" x2="8" y2="8.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
          <circle cx="8" cy="11" r="0.8" fill="currentColor" />
        </svg>
        {TYPE_LABEL.bug}
      </span>
    )
  }
  return (
    <span className="inline-flex items-center gap-1 text-xs font-medium text-[var(--link)] whitespace-nowrap">
      <svg width="12" height="12" viewBox="0 0 16 16" fill="none" aria-hidden="true">
        <rect x="2.5" y="2.5" width="11" height="11" rx="2.5" stroke="currentColor" strokeWidth="1.5" />
        <path d="M5.5 8.2L7.2 9.9L10.6 6.3" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
      </svg>
      {TYPE_LABEL.task}
    </span>
  )
}

export function DueBadge({ item }: { item: Pick<WorkItemSummary, 'status' | 'cycleDays' | 'dueStatus' | 'deadline' | 'estimateDays'> }) {
  if (item.status === 'done' || item.status === 'closed') {
    return (
      <span className="text-xs tabular-nums text-[var(--success)] whitespace-nowrap">
        {item.cycleDays !== null ? `耗时 ${item.cycleDays} 天` : '已完成'}
      </span>
    )
  }
  if (item.dueStatus === 'overdue') {
    return (
      <span className="px-2 py-0.5 rounded-md text-xs tabular-nums whitespace-nowrap" style={toneStyle('error')}>
        {DUE_LABEL.overdue}{item.deadline ? ` · ${item.deadline.slice(5)}` : ''}
      </span>
    )
  }
  if (item.dueStatus === 'due_soon') {
    return (
      <span className="px-2 py-0.5 rounded-md text-xs tabular-nums whitespace-nowrap" style={toneStyle('warning')}>
        {DUE_LABEL.due_soon}{item.deadline ? ` · ${item.deadline.slice(5)}` : ''}
      </span>
    )
  }
  if (item.deadline || item.estimateDays > 0) {
    return (
      <span className="text-xs tabular-nums text-[var(--muted-foreground)] whitespace-nowrap">
        {item.estimateDays > 0 ? `预计 ${item.estimateDays} 天` : ''}
        {item.estimateDays > 0 && item.deadline ? ' · ' : ''}
        {item.deadline ? `止 ${item.deadline.slice(5)}` : ''}
      </span>
    )
  }
  return null
}

const PRIORITY_TONE: Record<Priority, Tone> = {
  urgent: 'error',
  high: 'warning',
  medium: 'muted',
  low: 'muted',
}

export function PriorityPill({ priority }: { priority: Priority }) {
  return (
    <span
      className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-mono font-semibold whitespace-nowrap tabular-nums"
      style={toneStyle(PRIORITY_TONE[priority])}
    >
      {PRIORITY_LABEL[priority]}
    </span>
  )
}

export function RolePill({ role }: { role: GlobalRole }) {
  const tone: Tone = role === 'admin' ? 'primary' : role === 'member' ? 'success' : 'muted'
  return (
    <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium whitespace-nowrap" style={toneStyle(tone)}>
      {GLOBAL_ROLE_LABEL[role]}
    </span>
  )
}
