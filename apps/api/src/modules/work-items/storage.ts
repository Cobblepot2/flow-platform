import { and, desc, eq, inArray, sql } from 'drizzle-orm'
import type { z } from 'zod'
import { computeNaturalCycleDays, dueStatus, shanghai } from '@maxout/shared'
import type { itemFilters } from '@maxout/shared'
import { gitlabLinks, iterations, users, workItemActivities, workItemReviews, workItems } from '../../db/schema.js'
import type { Queryable, Transaction } from '../../db/client.js'
import type { Actor } from '../../http.js'
import { conflict, invalid, missing } from '../../http.js'
import type { Clock } from '../../ports/clock.js'
import { lockProject, memberCanWrite, projectAccess } from '../projects/service.js'

export type WorkItemRow = typeof workItems.$inferSelect
export type ItemChanges = Partial<typeof workItems.$inferInsert>

export async function getItem(db: Queryable, actor: Actor, key: string, mode: 'read' | 'write' = 'read') {
  const [projectKey = '', seqText] = key.split('-')
  const seq = Number(seqText)
  if (seq > 2147483647) throw missing('工作项不存在')
  let access = await projectAccess(db, actor, projectKey, mode)
  const query = db.select().from(workItems).where(and(eq(workItems.projectId, access.project.id), eq(workItems.seq, seq)))
  if (mode === 'write') {
    await lockProject(db, access.project.id)
    access = await projectAccess(db, actor, projectKey, mode)
  }
  const [item] = await (mode === 'write' ? query.for('update') : query)
  if (!item) throw missing('工作项不存在')
  const [parent] = item.parentStoryId
    ? await db.select().from(workItems).where(eq(workItems.id, item.parentStoryId))
    : []
  return { ...access, item, parent }
}

export async function validateLinks(db: Queryable, projectId: string, changes: ItemChanges) {
  if (changes.iterationId) {
    const [iteration] = await db.select({ id: iterations.id }).from(iterations).where(
      and(eq(iterations.id, changes.iterationId), eq(iterations.projectId, projectId)),
    )
    if (!iteration) throw invalid('迭代不属于当前项目', 'iterationId')
  }
  if (changes.parentStoryId) {
    const [parent] = await db.select({ id: workItems.id }).from(workItems).where(
      and(eq(workItems.id, changes.parentStoryId), eq(workItems.projectId, projectId), eq(workItems.type, 'story')),
    )
    if (!parent) throw invalid('关联需求不属于当前项目', 'parentStoryId')
  }
  for (const field of ['assigneeId', 'reviewerId'] as const) {
    const userId = changes[field]
    if (userId && !(await memberCanWrite(db, projectId, userId))) {
      throw invalid('请选择当前项目中有效的可写成员', field)
    }
  }
}

export async function updateItem(tx: Transaction, item: WorkItemRow, changes: ItemChanges, now: Date, expected = item.version) {
  if (expected !== item.version) throw conflict()
  const [updated] = await tx.update(workItems).set({ ...changes, version: item.version + 1, updatedAt: now })
    .where(and(eq(workItems.id, item.id), eq(workItems.version, expected))).returning()
  if (!updated) throw conflict()
  return updated
}

export async function selectItems(db: Queryable, projectId: string, filters: z.infer<typeof itemFilters>) {
  const q = filters.q?.replace(/[\\%_]/g, '\\$&')
  return db.select().from(workItems).where(and(
    eq(workItems.projectId, projectId),
    filters.type ? eq(workItems.type, filters.type) : undefined,
    filters.status ? eq(workItems.status, filters.status) : undefined,
    filters.iterationId ? eq(workItems.iterationId, filters.iterationId) : undefined,
    filters.assigneeId ? eq(workItems.assigneeId, filters.assigneeId) : undefined,
    q ? sql`${workItems.title} ilike ${'%' + q + '%'}` : undefined,
  )).orderBy(desc(workItems.seq))
}

const userFields = { id: users.id, name: users.name, avatarUrl: users.avatarUrl }

export async function summarize(db: Queryable, key: string, items: WorkItemRow[], clock: Clock) {
  if (!items.length) return []
  const ids = [...new Set(items.flatMap((item) =>
    [item.creatorId, item.assigneeId, item.reviewerId].filter((id): id is string => id !== null)))]
  const parentIds = [...new Set(items.flatMap((item) => item.parentStoryId ? [item.parentStoryId] : []))]
  const [people, parents, links] = await Promise.all([
    db.select(userFields).from(users).where(inArray(users.id, ids)),
    parentIds.length ? db.select({ id: workItems.id, seq: workItems.seq }).from(workItems).where(inArray(workItems.id, parentIds)) : [],
    db.select().from(gitlabLinks).where(inArray(gitlabLinks.workItemId, items.map((item) => item.id)))
      .orderBy(desc(gitlabLinks.updatedAt)),
  ])
  const peopleById = new Map(people.map((person) => [person.id, person]))
  const parentsById = new Map(parents.map((parent) => [parent.id, key + '-' + parent.seq]))
  const linksByItem = Map.groupBy(links, (link) => link.workItemId)
  const today = clock.todayInTz(shanghai)
  const now = clock.now()
  return items.map(({ creatorId, assigneeId, reviewerId, parentStoryId, description: _description,
    completionNote: _completion, ...item }) => {
    void _description
    void _completion
    const related = linksByItem.get(item.id) ?? []
    return {
      ...item, creatorId, assigneeId, reviewerId, parentStoryId,
      projectKey: key, itemKey: key + '-' + item.seq,
      parentStoryKey: parentStoryId ? parentsById.get(parentStoryId) ?? null : null,
      creator: peopleById.get(creatorId) ?? null,
      assignee: assigneeId ? peopleById.get(assigneeId) ?? null : null,
      reviewer: reviewerId ? peopleById.get(reviewerId) ?? null : null,
      cycleDays: item.startedAt ? computeNaturalCycleDays(item.startedAt, item.completedAt ?? now) : null,
      dueStatus: dueStatus(item.deadline, today, item.status),
      gitlabSummary: {
        commitCount: related.filter((link) => link.linkType === 'commit').length,
        latestMr: related.find((link) => link.linkType === 'mr') ?? null,
        latestPipeline: related.find((link) => link.linkType === 'pipeline') ?? null,
      },
    }
  })
}

export async function latestSubmission(db: Queryable, item: WorkItemRow, kind: 'story_review' | 'completion_review') {
  const [submission] = await db.select().from(workItemReviews).where(and(
    eq(workItemReviews.workItemId, item.id), eq(workItemReviews.kind, kind), eq(workItemReviews.decision, 'submitted'),
  )).orderBy(desc(workItemReviews.workItemVersion)).limit(1)
  return submission
}

export async function latestCompletionSubmission(db: Queryable, item: WorkItemRow) {
  const [manual, [automated]] = await Promise.all([
    latestSubmission(db, item, 'completion_review'),
    db.select().from(workItemActivities).where(and(eq(workItemActivities.workItemId, item.id),
      sql`${workItemActivities.meta}->>'gitlabSubmission' = 'true'`,
    )).orderBy(sql`(${workItemActivities.meta}->>'version')::int desc`).limit(1),
  ])
  const automatedVersion = Number(automated?.meta.version)
  if (automated && typeof automated.meta.submitterId === 'string' &&
    (!manual || automatedVersion > manual.workItemVersion)) {
    return {
      ...automated, actorId: null, submittedById: automated.meta.submitterId,
      workItemVersion: automatedVersion, source: 'gitlab' as const,
    }
  }
  return manual ? { ...manual, submittedById: manual.actorId, source: 'manual' as const } : undefined
}

export async function itemHistory(db: Queryable, itemId: string) {
  const [reviews, activities, links] = await Promise.all([
    db.select({ review: workItemReviews, actor: userFields }).from(workItemReviews)
      .innerJoin(users, eq(workItemReviews.actorId, users.id)).where(eq(workItemReviews.workItemId, itemId))
      .orderBy(desc(workItemReviews.workItemVersion)),
    db.select({ activity: workItemActivities, actor: userFields }).from(workItemActivities)
      .leftJoin(users, eq(workItemActivities.actorId, users.id)).where(eq(workItemActivities.workItemId, itemId))
      .orderBy(desc(workItemActivities.createdAt), desc(workItemActivities.id)),
    db.select().from(gitlabLinks).where(eq(gitlabLinks.workItemId, itemId)).orderBy(desc(gitlabLinks.updatedAt)),
  ])
  return {
    reviews: reviews.map(({ review, actor }) => ({ ...review, actor })),
    activities: activities.map(({ activity, actor }) => ({ ...activity, actor })),
    gitlabLinks: links,
  }
}
