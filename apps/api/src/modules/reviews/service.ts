import { completionReviewRecipient, decideCompletionReview, resolveInitialReviewStage, storyDecisionStatus } from '@maxout/shared'
import type { ReviewRouting } from '@maxout/shared'
import { workItemReviews } from '../../db/schema.js'
import type { Transaction } from '../../db/client.js'
import type { Actor } from '../../http.js'
import { badTransition, conflict, forbidden, invalid } from '../../http.js'
import { memberCanWrite } from '../projects/service.js'
import { canWork } from '../work-items/service.js'
import type { WorkDeps } from '../work-items/service.js'
import { getItem, latestCompletionSubmission, latestSubmission, summarize, updateItem } from '../work-items/storage.js'
import type { WorkItemRow } from '../work-items/storage.js'

export function routing(item: WorkItemRow, submitterId: string, parent?: WorkItemRow): ReviewRouting {
  return {
    mode: item.reviewMode, submitterId, reviewerId: item.reviewerId,
    assignerId: item.assignerId, requesterId: parent?.creatorId ?? null,
  }
}

type Context = Awaited<ReturnType<typeof getItem>>
type ReviewChange = {
  kind: typeof workItemReviews.$inferInsert.kind
  stage: typeof workItemReviews.$inferInsert.stage
  decision: typeof workItemReviews.$inferInsert.decision
  comment: string
  recipients: (string | null | undefined)[]
  includeActor?: boolean
  text: string
}

async function record(deps: WorkDeps, tx: Transaction, actor: Actor,
  { project }: Context, item: WorkItemRow, change: ReviewChange, now: Date) {
  await tx.insert(workItemReviews).values({
    workItemId: item.id, actorId: actor.id, kind: change.kind, stage: change.stage,
    decision: change.decision, comment: change.comment, workItemVersion: item.version, createdAt: now,
  })
  await deps.emit(tx, { kind: 'review', type: change.text, text: change.comment || change.text, project, item, actor,
    recipients: change.recipients, includeActor: change.includeActor, now,
    meta: { stage: change.stage, decision: change.decision, version: item.version } })
  return (await summarize(tx, project.key, [item], deps.clock))[0]
}

export async function submitStory(deps: WorkDeps, actor: Actor, key: string, input: { reviewerId?: string; expectedVersion: number }) {
  return deps.db.transaction(async (tx) => {
    const context = await getItem(tx, actor, key, 'write')
    const { item, project, maintain } = context
    if (actor.id !== item.creatorId && !canWork(actor, maintain, item)) throw forbidden()
    if (item.version !== input.expectedVersion) throw conflict()
    if (item.type !== 'story' || item.status !== 'draft') throw badTransition()
    const reviewerId = input.reviewerId ?? item.reviewerId
    if (!reviewerId || !(await memberCanWrite(tx, project.id, reviewerId))) {
      throw invalid('请选择有效的需求评审人', 'reviewerId')
    }
    const now = deps.clock.now()
    const updated = await updateItem(tx, item, { status: 'in_review', reviewerId }, now, input.expectedVersion)
    return record(deps, tx, actor, context, updated, {
      kind: 'story_review', stage: 'story', decision: 'submitted', comment: '',
      recipients: [reviewerId], text: '需求提交评审',
    }, now)
  })
}

export async function decideStory(deps: WorkDeps, actor: Actor, key: string, input: {
  decision: keyof typeof storyDecisionStatus; comment?: string; expectedVersion: number
}) {
  return deps.db.transaction(async (tx) => {
    const context = await getItem(tx, actor, key, 'write')
    const { item, maintain } = context
    if (actor.id !== item.reviewerId && !maintain) throw forbidden()
    if (item.version !== input.expectedVersion) throw conflict()
    if (item.type !== 'story' || item.status !== 'in_review') throw badTransition()
    const submission = await latestSubmission(tx, item, 'story_review')
    if (!submission) throw badTransition('找不到评审提交记录')
    const now = deps.clock.now()
    const updated = await updateItem(tx, item, { status: storyDecisionStatus[input.decision] }, now, input.expectedVersion)
    return record(deps, tx, actor, context, updated, {
      kind: 'story_review', stage: 'story', decision: input.decision, comment: input.comment ?? '',
      recipients: [item.creatorId, submission.actorId], includeActor: true, text: '需求评审结果',
    }, now)
  })
}

export async function submitCompletion(deps: WorkDeps, actor: Actor, key: string, input: {
  completionNote: string; expectedVersion: number
}) {
  return deps.db.transaction(async (tx) => {
    const context = await getItem(tx, actor, key, 'write')
    const { item, project, parent, maintain } = context
    if (!canWork(actor, maintain, item)) throw forbidden()
    if (item.version !== input.expectedVersion) throw conflict()
    if (item.type === 'story' || !['in_progress', 'paused'].includes(item.status)) throw badTransition()
    const route = routing(item, actor.id, parent)
    const next = resolveInitialReviewStage(route)
    if (!next || !(await memberCanWrite(tx, project.id, next.reviewerId)) ||
        (route.mode === 'two_stage' && route.requesterId && !await memberCanWrite(tx, project.id, route.requesterId))) {
      throw invalid('请先配置有权限的独立验收人', 'reviewerId')
    }
    const now = deps.clock.now()
    const updated = await updateItem(tx, item, {
      status: 'pending_review', reviewStage: next.stage, completionNote: input.completionNote,
    }, now, input.expectedVersion)
    return record(deps, tx, actor, context, updated, {
      kind: 'completion_review', stage: next.stage, decision: 'submitted', comment: input.completionNote,
      recipients: [next.reviewerId], text: '提交完工验收',
    }, now)
  })
}

export async function decideCompletion(deps: WorkDeps, actor: Actor, key: string, input: {
  decision: 'pass' | 'reject'; comment: string; expectedVersion: number
}) {
  return deps.db.transaction(async (tx) => {
    const context = await getItem(tx, actor, key, 'write')
    const { item, parent } = context
    if (item.version !== input.expectedVersion) throw conflict()
    if (item.type === 'story' || item.status !== 'pending_review' || !item.reviewStage) throw badTransition()
    const submission = await latestCompletionSubmission(tx, item)
    if (!submission) throw badTransition('找不到完工提交记录')
    const route = routing(item, submission.submittedById, parent)
    if (actor.id === submission.submittedById || actor.id !== completionReviewRecipient(route, item.reviewStage)) throw forbidden()
    const next = decideCompletionReview(route, item.reviewStage, input.decision)
    const now = deps.clock.now()
    const updated = await updateItem(tx, item, {
      status: next.status, reviewStage: next.stage, completedAt: next.status === 'done' ? now : null,
    }, now, input.expectedVersion)
    const recipients = next.stage ? [next.recipient] : input.decision === 'reject'
      ? [item.assigneeId ?? next.recipient] : [item.assigneeId, item.assignerId]
    return record(deps, tx, actor, context, updated, {
      kind: 'completion_review', stage: item.reviewStage, decision: input.decision, comment: input.comment,
      recipients, includeActor: next.stage !== null,
      text: next.stage === 'requester' ? '待二级验收' : input.decision === 'pass' ? '验收通过' : '验收退回',
    }, now)
  })
}
