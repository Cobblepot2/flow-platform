import { Hono } from 'hono'
import {
  canTransition, completionDecisionInput, completionInput, completionReviewRecipient, createWorkItem, itemFilters, itemKey,
  patchWorkItem, progressInput, projectKey, resolveInitialReviewStage, startInput, storyDecisionInput, storySubmitInput,
  transitionInput, shanghai,
} from '@maxout/shared'
import { and, desc, eq } from 'drizzle-orm'
import { notificationOutbox } from '../../db/schema.js'
import type { ApiEnv, Actor } from '../../http.js'
import { body, ok, parse } from '../../http.js'
import { listProjects } from '../projects/service.js'
import { decideCompletion, decideStory, routing, submitCompletion, submitStory } from '../reviews/service.js'
import {
  canWork, childItems, createItem, listProjectItems, patchItem, recordProgress, startItem, transitionItem,
} from './service.js'
import type { WorkDeps } from './service.js'
import { getItem, itemHistory, latestCompletionSubmission, selectItems, summarize } from './storage.js'

export async function dashboard(deps: WorkDeps, actor: Actor) {
  const groups = await Promise.all((await listProjects(deps.db, actor)).filter((p) => !p.archivedAt).map(async (project) => {
    const rows = await selectItems(deps.db, project.id, {})
    const map = new Map(rows.map((item) => [item.id, item]))
    const summaries = await summarize(deps.db, project.key, rows, deps.clock)
    return summaries.map((item) => ({
      item, requesterId: item.parentStoryId ? map.get(item.parentStoryId)?.creatorId : undefined,
    }))
  }))
  const visible = groups.flat()
  const todoItems = visible.filter(({ item }) => item.assigneeId === actor.id &&
    ['todo', 'in_progress', 'paused'].includes(item.status)).map(({ item }) => item)
  const storyReviewItems = visible.filter(({ item }) => item.status === 'in_review' &&
    item.reviewerId === actor.id).map(({ item }) => item)
  const completionReviewItems = visible.filter(({ item, requesterId }) =>
    item.status === 'pending_review' && (item.reviewStage === 'requester' ? requesterId :
      item.reviewMode === 'single' ? item.reviewerId ?? item.assignerId : item.assignerId) === actor.id)
    .map(({ item }) => item)
  const dueWarningItems = visible.filter(({ item }) => ['todo', 'in_progress', 'paused', 'pending_review'].includes(item.status)
    && (item.assigneeId ?? item.creatorId) === actor.id && item.dueStatus !== 'none').map(({ item }) => item)
  const recentNotifications = await deps.db.select({
    id: notificationOutbox.id, payload: notificationOutbox.payload, createdAt: notificationOutbox.createdAt,
  }).from(notificationOutbox).where(and(eq(notificationOutbox.recipientUserId, actor.id), eq(notificationOutbox.status, 'sent')))
    .orderBy(desc(notificationOutbox.createdAt)).limit(20)
  return {
    todayDate: deps.clock.todayInTz(shanghai), counts: {
      todo: todoItems.length, storyReview: storyReviewItems.length,
      completionReview: completionReviewItems.length, dueWarning: dueWarningItems.length,
    }, todoItems, storyReviewItems, completionReviewItems, dueWarningItems, recentNotifications,
  }
}

export async function detail(deps: WorkDeps, actor: Actor, key: string) {
  const { item, project, maintain, parent, write } = await getItem(deps.db, actor, key)
  const [[summary], history, children, submission] = await Promise.all([
    summarize(deps.db, project.key, [item], deps.clock),
    itemHistory(deps.db, item.id),
    childItems(deps.db, item),
    latestCompletionSubmission(deps.db, item),
  ])
  const availableActions: string[] = []
  if (write) {
    const ownWork = canWork(actor, maintain, item)
    if (ownWork || item.creatorId === actor.id) availableActions.push('edit')
    if (item.type === 'story') {
      if (item.status === 'draft' && (ownWork || item.creatorId === actor.id)) availableActions.push('submitStoryReview')
      if (item.status === 'in_review' && (maintain || item.reviewerId === actor.id)) availableActions.push('decideStoryReview')
    } else {
      if (ownWork && ['todo', 'paused'].includes(item.status)) availableActions.push('start')
      if (ownWork && item.status === 'in_progress') availableActions.push('recordProgress')
      if (ownWork && ['in_progress', 'paused'].includes(item.status) &&
          resolveInitialReviewStage(routing(item, actor.id, parent))) availableActions.push('submitCompletion')
      if (submission && item.status === 'pending_review' && item.reviewStage && submission.submittedById !== actor.id &&
          actor.id === completionReviewRecipient(routing(item, submission.submittedById, parent), item.reviewStage)) {
        availableActions.push('decideCompletion')
      }
    }
    for (const status of ['paused', 'in_progress', 'done', 'closed', 'canceled', 'draft', 'todo'] as const) {
      if ((!maintain && !(ownWork && item.type !== 'story' && status === 'paused')) ||
          (status === 'done' && item.type !== 'story') ||
          (item.status === 'pending_review' && status === 'in_progress')) continue
      if (canTransition(item.type, item.status, status)) availableActions.push('transition:' + status)
    }
  }
  return { ...summary, ...history, description: item.description, completionNote: item.completionNote,
    completionSubmission: submission ?? null,
    parentStory: parent ? { id: parent.id, itemKey: project.key + '-' + parent.seq, title: parent.title } : null,
    childItems: children.map((child) => ({ ...child, itemKey: project.key + '-' + child.seq })), availableActions }
}

export function workItemRoutes(deps: WorkDeps) {
  const app = new Hono<ApiEnv>()
  app.get('/projects/:key/items', async (c) => ok(c, await listProjectItems(deps, c.get('actor'),
    parse(projectKey, c.req.param('key')), parse(itemFilters, c.req.query()))))
  app.post('/projects/:key/items', async (c) => ok(c, await createItem(deps, c.get('actor'),
    parse(projectKey, c.req.param('key')), await body(c, createWorkItem)), 201))
  app.get('/items/:itemKey', async (c) => ok(c, await detail(deps, c.get('actor'), parse(itemKey, c.req.param('itemKey')))))
  app.patch('/items/:itemKey', async (c) => ok(c, await patchItem(deps, c.get('actor'),
    parse(itemKey, c.req.param('itemKey')), await body(c, patchWorkItem))))
  app.post('/items/:itemKey/start', async (c) => {
    const key = parse(itemKey, c.req.param('itemKey'))
    const { expectedVersion } = c.req.raw.body ? await body(c, startInput) : {}
    return ok(c, await startItem(deps, c.get('actor'), key, expectedVersion))
  })
  app.post('/items/:itemKey/transition', async (c) => {
    const input = await body(c, transitionInput)
    return ok(c, await transitionItem(deps, c.get('actor'), parse(itemKey, c.req.param('itemKey')), input.status, input.expectedVersion))
  })
  app.post('/items/:itemKey/progress', async (c) => ok(c, await recordProgress(deps, c.get('actor'),
    parse(itemKey, c.req.param('itemKey')), (await body(c, progressInput)).content), 201))
  app.post('/items/:itemKey/story-review/submit', async (c) => ok(c, await submitStory(deps, c.get('actor'),
    parse(itemKey, c.req.param('itemKey')), await body(c, storySubmitInput))))
  app.post('/items/:itemKey/story-review/decide', async (c) => ok(c, await decideStory(deps, c.get('actor'),
    parse(itemKey, c.req.param('itemKey')), await body(c, storyDecisionInput))))
  app.post('/items/:itemKey/completion/submit', async (c) => ok(c, await submitCompletion(deps, c.get('actor'),
    parse(itemKey, c.req.param('itemKey')), await body(c, completionInput))))
  app.post('/items/:itemKey/completion/decide', async (c) => ok(c, await decideCompletion(deps, c.get('actor'),
    parse(itemKey, c.req.param('itemKey')), await body(c, completionDecisionInput))))
  app.get('/my/dashboard', async (c) => ok(c, await dashboard(deps, c.get('actor'))))
  return app
}
