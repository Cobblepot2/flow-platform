import { and, eq, sql } from 'drizzle-orm'
import { canTransition, shanghai, workItemRegistry } from '@maxout/shared'
import type { ItemStatus, NewWorkItem, itemFilters, patchWorkItem } from '@maxout/shared'
import type { z } from 'zod'
import { projects, workItems } from '../../db/schema.js'
import type { Database, Transaction } from '../../db/client.js'
import type { Actor } from '../../http.js'
import { badTransition, forbidden, invalid, missing } from '../../http.js'
import type { Clock } from '../../ports/clock.js'
import type { EmitEvent } from '../../events/bus.js'
import { lockProject, projectAccess } from '../projects/service.js'
import { getItem, selectItems, summarize, updateItem, validateLinks } from './storage.js'
import type { ItemChanges, WorkItemRow } from './storage.js'

export interface WorkDeps { db: Database; clock: Clock; emit: EmitEvent }

export function canWork(actor: Actor, maintain: boolean, item: WorkItemRow) {
  return maintain || item.assigneeId === actor.id
}

export async function listProjectItems(deps: WorkDeps, actor: Actor, key: string, filters: z.infer<typeof itemFilters>) {
  const { project } = await projectAccess(deps.db, actor, key)
  return summarize(deps.db, key, await selectItems(deps.db, project.id, filters), deps.clock)
}

export async function createItem(deps: WorkDeps, actor: Actor, key: string, input: NewWorkItem) {
  const item = await deps.db.transaction(async (tx) => {
    const { project } = await projectAccess(tx, actor, key, 'write')
    await lockProject(tx, project.id)
    await projectAccess(tx, actor, key, 'write')
    await validateLinks(tx, project.id, input)
    const [sequence] = await tx.update(projects).set({ nextSeq: sql`${projects.nextSeq} + 1` })
      .where(eq(projects.id, project.id)).returning({ next: projects.nextSeq })
    if (!sequence) throw missing('项目不存在')
    const now = deps.clock.now()
    const [created] = await tx.insert(workItems).values({
      ...input, projectId: project.id, seq: sequence.next - 1, creatorId: actor.id,
      status: workItemRegistry[input.type].initial, assignerId: input.assigneeId ? actor.id : null,
      plannedStartDate: input.plannedStartDate ?? deps.clock.todayInTz(shanghai),
      createdAt: now, updatedAt: now,
    }).returning()
    if (!created) throw new Error('Work item insert returned no record')
    await deps.emit(tx, { kind: 'status_change', type: created.assigneeId ? '工作项指派' : '工作项创建',
      text: '创建工作项', item: created, project, actor, recipients: [created.assigneeId], now })
    return created
  })
  return (await summarize(deps.db, key, [item], deps.clock))[0]
}

export async function patchItem(deps: WorkDeps, actor: Actor, key: string, input: z.infer<typeof patchWorkItem>) {
  const { expectedVersion, ...changes } = input
  return deps.db.transaction(async (tx) => {
    const { item, project, maintain } = await getItem(tx, actor, key, 'write')
    if (!canWork(actor, maintain, item) && item.creatorId !== actor.id) throw forbidden()
    if (item.type === 'story' && (changes.parentStoryId !== undefined || changes.reviewMode === 'two_stage')) {
      throw invalid('需求不能关联父需求或开启完工验收')
    }
    if (item.type !== 'bug' && (changes.severity !== undefined || changes.environment !== undefined)) {
      throw invalid('严重程度和复现环境仅适用于缺陷')
    }
    if (['pending_review', 'in_review'].includes(item.status) &&
        ['parentStoryId', 'assigneeId', 'reviewerId', 'reviewMode'].some((key) => key in changes)) {
      throw badTransition('请先完成或退回当前评审，再修改指派与验收设置')
    }
    await validateLinks(tx, project.id, changes)
    const now = deps.clock.now()
    const reassigned = changes.assigneeId !== undefined && changes.assigneeId !== item.assigneeId
    const updated = await updateItem(tx, item, {
      ...changes, ...(reassigned ? { assignerId: changes.assigneeId ? actor.id : null } : {}),
    }, now, expectedVersion)
    if (reassigned) await deps.emit(tx, { kind: 'status_change', type: '工作项指派', text: '变更负责人',
      item: updated, project, actor, recipients: [updated.assigneeId], now })
    return (await summarize(tx, project.key, [updated], deps.clock))[0]
  })
}

async function applyStatus(deps: WorkDeps, tx: Transaction, actor: Actor,
  context: Awaited<ReturnType<typeof getItem>>, next: ItemStatus, expectedVersion?: number) {
  const { project, item, parent } = context
  if (!canTransition(item.type, item.status, next)) throw badTransition()
  const now = deps.clock.now()
  const changes: ItemChanges = { status: next, reviewStage: null }
  const reactivating = ['done', 'closed', 'canceled'].includes(item.status) &&
    ['todo', 'draft', 'in_progress'].includes(next)
  if (reactivating) {
    changes.startedAt = null
    changes.completedAt = null
    changes.completionNote = ''
  }
  if (next === 'in_progress' && (!item.startedAt || reactivating)) changes.startedAt = now
  if (next === 'done') changes.completedAt = now
  const updated = await updateItem(tx, item, changes, now, expectedVersion)
  await deps.emit(tx, { kind: 'status_change', type: '工作项状态更新', text: item.status + ' → ' + next,
    item: updated, project, actor, recipients: [], now, meta: { from: item.status, to: next } })
  if (next === 'in_progress' && parent?.status === 'approved') {
    const advanced = await updateItem(tx, parent, { status: 'in_progress', startedAt: parent.startedAt ?? now }, now)
    await deps.emit(tx, { kind: 'status_change', type: '需求开始执行', text: '关联工作项已开始',
      item: advanced, project, actor, recipients: [], now })
  }
  return (await summarize(tx, project.key, [updated], deps.clock))[0]
}

export async function startItem(deps: WorkDeps, actor: Actor, key: string, expectedVersion?: number) {
  return deps.db.transaction(async (tx) => {
    const context = await getItem(tx, actor, key, 'write')
    const { item, maintain } = context
    if (!canWork(actor, maintain, item)) throw forbidden()
    if (item.type === 'story' || !['todo', 'paused'].includes(item.status)) throw badTransition()
    return applyStatus(deps, tx, actor, context, 'in_progress', expectedVersion)
  })
}

export async function transitionItem(deps: WorkDeps, actor: Actor, key: string, next: ItemStatus, expectedVersion: number) {
  return deps.db.transaction(async (tx) => {
    const context = await getItem(tx, actor, key, 'write')
    const { item, maintain } = context
    if (!maintain && !(item.type !== 'story' && item.status === 'in_progress' && next === 'paused' &&
      canWork(actor, maintain, item))) throw forbidden()
    if (item.type !== 'story' && next === 'done') throw badTransition('请通过完工验收完成工作项')
    if (item.status === 'pending_review' && next === 'in_progress') throw badTransition('请通过验收退回工作项')
    return applyStatus(deps, tx, actor, context, next, expectedVersion)
  })
}

export async function recordProgress(deps: WorkDeps, actor: Actor, key: string, content: string) {
  return deps.db.transaction(async (tx) => {
    const { item, project, maintain } = await getItem(tx, actor, key, 'write')
    if (!canWork(actor, maintain, item)) throw forbidden()
    if (item.type === 'story' || item.status !== 'in_progress') throw badTransition()
    await deps.emit(tx, { kind: 'progress_note', type: '工作进度', text: content, item, project, actor,
      recipients: [item.assignerId, project.ownerId], now: deps.clock.now() })
    return { itemKey: key, version: item.version }
  })
}

export async function childItems(db: Database, item: WorkItemRow) {
  return item.type === 'story'
    ? db.select({ id: workItems.id, seq: workItems.seq, type: workItems.type, title: workItems.title, status: workItems.status })
      .from(workItems).where(and(eq(workItems.parentStoryId, item.id), eq(workItems.projectId, item.projectId)))
    : []
}
