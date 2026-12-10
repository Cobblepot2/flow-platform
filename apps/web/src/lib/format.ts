import type { ItemStatus, ItemType } from '@maxout/shared'
import type { DueStatus, GlobalRole, IterationStatus, Priority, ProjectRole } from './types'

export const STATUS_LABEL: Record<ItemStatus, string> = {
  draft: '草稿',
  in_review: '待评审',
  approved: '已通过',
  todo: '未开始',
  in_progress: '进行中',
  paused: '已暂停',
  pending_review: '待验收',
  done: '已完成',
  closed: '已关闭',
  canceled: '已取消',
}

export const TYPE_LABEL: Record<ItemType, string> = {
  story: '需求',
  task: '任务',
  bug: '缺陷',
}

export const PRIORITY_LABEL: Record<Priority, string> = {
  urgent: 'P0',
  high: 'P1',
  medium: 'P2',
  low: 'P3',
}

export const GLOBAL_ROLE_LABEL: Record<GlobalRole, string> = {
  admin: '管理员',
  member: '普通成员',
  viewer: '只读访客',
}

export const PROJECT_ROLE_LABEL: Record<ProjectRole, string> = {
  maintainer: '维护者',
  member: '成员',
  viewer: '只读',
}

export const ITERATION_STATUS_LABEL: Record<IterationStatus, string> = {
  planned: '规划中',
  active: '进行中',
  closed: '已结束',
}

export const DUE_LABEL: Record<DueStatus, string> = {
  none: '',
  due_soon: '即将到期',
  overdue: '已逾期',
}

export function formatTodayCN(date = new Date()): string {
  try {
    return new Intl.DateTimeFormat('zh-CN', {
      timeZone: 'Asia/Shanghai',
      month: 'long',
      day: 'numeric',
      weekday: 'short',
    }).format(date)
  } catch {
    return 'Asia/Shanghai'
  }
}

export function formatDateTimeCN(iso: string | null | undefined): string {
  if (!iso) return '—'
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return iso
  try {
    return new Intl.DateTimeFormat('zh-CN', {
      timeZone: 'Asia/Shanghai',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(date)
  } catch {
    return iso
  }
}
