import { randomBytes, timingSafeEqual } from 'node:crypto'
import { and, eq, inArray, or } from 'drizzle-orm'
import { extractWorkItemKeys, resolveInitialReviewStage } from '@maxout/shared'
import { z } from 'zod'
import { gitlabLinks, projects, workItems } from '../../db/schema.js'
import type { Transaction } from '../../db/client.js'
import type { Actor } from '../../http.js'
import { invalid, unauthorized } from '../../http.js'
import type { GitlabEvent } from '../../adapters/gitlab/parser.js'
import { gitlabWebhookParser } from '../../adapters/gitlab/parser.js'
import { digest } from '../auth/service.js'
import { lockProject, memberCanWrite, projectAccess, projectView } from '../projects/service.js'
import { routing } from '../reviews/service.js'
import type { WorkDeps } from '../work-items/service.js'
import type { WorkItemRow } from '../work-items/storage.js'
import { updateItem } from '../work-items/storage.js'

export const gitlabBindingInput = z.strictObject({
  gitlabProjectId: z.int32().positive().nullable().default(null),
  gitlabRepoPath: z.string().trim().max(300).regex(/^[\w.-]+(?:\/[\w.-]+)+$/).nullable().default(null),
  gitlabDefaultBranch: z.string().trim().min(1).max(250).default('main'),
  autoReviewOnMrMerge: z.boolean().default(true),
}).refine((input) => input.gitlabProjectId !== null || input.gitlabRepoPath !== null,
  '需要 GitLab 项目 ID 或仓库路径')

export async function bindGitlab(deps: WorkDeps, actor: Actor, key: string, input: z.infer<typeof gitlabBindingInput>) {
  return deps.db.transaction(async (tx) => {
    const { project } = await projectAccess(tx, actor, key, 'manage')
    await lockProject(tx, project.id)
    await projectAccess(tx, actor, key, 'manage')
    const secret = randomBytes(32).toString('base64url')
    const [updated] = await tx.update(projects).set({ ...input,
      gitlabWebhookSecretHash: digest(secret), updatedAt: deps.clock.now(),
    }).where(eq(projects.id, project.id)).returning()
    if (!updated) throw new Error('GitLab binding update returned no record')
    return { ...projectView(updated), webhookSecret: secret, webhookPath: '/api/webhooks/gitlab/' + key }
  })
}

type Project = typeof projects.$inferSelect
type Link = Omit<typeof gitlabLinks.$inferInsert, 'id' | 'workItemId' | 'projectId'>

async function storeLink(deps: WorkDeps, tx: Transaction, project: Project, item: WorkItemRow, link: Link) {
  const [existing] = await tx.select().from(gitlabLinks).where(and(eq(gitlabLinks.workItemId, item.id),
    eq(gitlabLinks.linkType, link.linkType), eq(gitlabLinks.externalId, link.externalId)))
  if (existing && ((link.updatedAt && existing.updatedAt > link.updatedAt) ||
    (link.linkType === 'mr' && existing.status === 'merged' && link.status !== 'merged'))) return false
  if (existing && existing.status === link.status && existing.title === link.title &&
    existing.url === link.url && existing.sourceBranch === (link.sourceBranch ?? null) &&
    existing.targetBranch === (link.targetBranch ?? null)) return false
  const { linkType, externalId, ...values } = link
  const now = deps.clock.now()
  await tx.insert(gitlabLinks).values({ workItemId: item.id, projectId: project.id, ...link })
    .onConflictDoUpdate({ target: [gitlabLinks.workItemId, gitlabLinks.linkType, gitlabLinks.externalId], set: values })
  if (existing?.status === link.status) return true
  const activity = { commit: 'gitlab_commit', mr: 'gitlab_mr', pipeline: 'gitlab_pipeline' } as const
  await deps.emit(tx, { item, project, kind: activity[linkType], type: 'GitLab ' + linkType,
    text: link.title + ' · ' + link.status, actor: null, now,
    meta: { externalId, url: link.url, status: link.status, authorName: link.authorName ?? null },
    recipients: linkType !== 'pipeline' || link.status === 'failed' ? [item.assigneeId] : [],
  })
  return true
}

async function itemsWithSeq(tx: Transaction, projectId: string, seqs: number[]) {
  if (!seqs.length) return []
  return tx.select().from(workItems).where(and(eq(workItems.projectId, projectId), inArray(workItems.seq, seqs)))
}

function eventTime(raw: string | undefined, fallback: Date) {
  const milliseconds = raw ? Date.parse(raw) : NaN
  return Number.isFinite(milliseconds) ? new Date(milliseconds) : fallback
}

async function advanceMerge(deps: WorkDeps, tx: Transaction, project: Project, item: WorkItemRow,
  mr: Extract<GitlabEvent, { object_kind: 'merge_request' }>['object_attributes']) {
  if (item.type === 'story' || !item.assigneeId || !['todo', 'in_progress'].includes(item.status) ||
    !project.autoReviewOnMrMerge || mr.state !== 'merged' || mr.target_branch !== project.gitlabDefaultBranch) return
  const [parent] = item.parentStoryId ? await tx.select().from(workItems).where(eq(workItems.id, item.parentStoryId)) : []
  const route = routing(item, item.assigneeId, parent)
  const next = resolveInitialReviewStage(route)
  if (!next || !(await memberCanWrite(tx, project.id, next.reviewerId)) ||
    (route.mode === 'two_stage' && route.requesterId && !(await memberCanWrite(tx, project.id, route.requesterId)))) return
  const now = deps.clock.now()
  const completionNote = '关联 MR !' + mr.iid + ' 已合入 ' + mr.target_branch
  const updated = await updateItem(tx, item, {
    status: 'pending_review', reviewStage: next.stage, completionNote, startedAt: item.startedAt ?? now,
  }, now)
  await deps.emit(tx, { item: updated, project, kind: 'review', type: 'GitLab 合入待验收',
    text: completionNote, actor: null, meta: { gitlabSubmission: true, submitterId: item.assigneeId,
      version: updated.version, stage: next.stage, url: mr.url },
    recipients: [next.reviewerId], now,
  })
}

async function applyEvent(deps: WorkDeps, tx: Transaction, project: Project, event: GitlabEvent) {
  let linked = 0
  if (event.object_kind === 'push') {
    for (const commit of event.commits) {
      const items = await itemsWithSeq(tx, project.id, extractWorkItemKeys(commit.message, project.key))
      for (const item of items) {
        if (await storeLink(deps, tx, project, item, {
          linkType: 'commit', externalId: commit.id, title: commit.title ?? commit.message.split('\n')[0] ?? commit.id,
          url: commit.url, status: 'pushed', sourceBranch: event.ref.replace(/^refs\/heads\//, ''),
          authorName: commit.author?.name ?? event.user_name, updatedAt: deps.clock.now(),
        })) linked++
      }
    }
  } else if (event.object_kind === 'merge_request') {
    const mr = event.object_attributes
    const items = await itemsWithSeq(tx, project.id,
      extractWorkItemKeys([mr.title, mr.description, mr.source_branch].join('\n'), project.key))
    for (const item of items) {
      if (await storeLink(deps, tx, project, item, {
        linkType: 'mr', externalId: String(mr.iid), title: mr.title, url: mr.url, status: mr.state,
        sourceBranch: mr.source_branch, targetBranch: mr.target_branch, authorName: event.user?.name,
        updatedAt: eventTime(mr.updated_at, deps.clock.now()),
      })) {
        linked++
        await advanceMerge(deps, tx, project, item, mr)
      }
    }
  } else {
    const pipeline = event.object_attributes
    const references = await tx.selectDistinct({ id: gitlabLinks.workItemId }).from(gitlabLinks)
      .where(and(eq(gitlabLinks.projectId, project.id), or(
        and(eq(gitlabLinks.linkType, 'commit'), eq(gitlabLinks.externalId, pipeline.sha)),
        event.merge_request ? and(eq(gitlabLinks.linkType, 'mr'), eq(gitlabLinks.externalId, String(event.merge_request.iid))) : undefined,
      )))
    const items = references.length ? await tx.select().from(workItems)
      .where(inArray(workItems.id, references.map(({ id }) => id))) : []
    for (const item of items) {
      if (await storeLink(deps, tx, project, item, {
        linkType: 'pipeline', externalId: pipeline.id, status: pipeline.status,
        title: 'Pipeline #' + pipeline.id, url: pipeline.url, sourceBranch: pipeline.ref,
        authorName: event.user?.name, updatedAt: eventTime(pipeline.updated_at, deps.clock.now()),
      })) linked++
    }
  }
  return { linked }
}

export async function handleGitlab(deps: WorkDeps, key: string, secret: string | undefined, readPayload: () => Promise<unknown>) {
  if (!secret || secret.length > 256) throw unauthorized()
  return deps.db.transaction(async (tx) => {
    const [project] = await tx.select().from(projects).where(eq(projects.key, key)).for('update')
    if (!project?.gitlabWebhookSecretHash || project.archivedAt ||
      !timingSafeEqual(Buffer.from(project.gitlabWebhookSecretHash, 'hex'), Buffer.from(digest(secret), 'hex'))) throw unauthorized()
    const event = gitlabWebhookParser.parse(await readPayload())
    if (!event) throw invalid('GitLab 事件格式无效')
    if ((project.gitlabProjectId && event.project.id !== project.gitlabProjectId) ||
      (project.gitlabRepoPath && event.project.path_with_namespace !== project.gitlabRepoPath)) throw unauthorized()
    return applyEvent(deps, tx, project, event)
  })
}
