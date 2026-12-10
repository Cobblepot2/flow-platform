import { and, asc, eq, or, isNull, sql } from 'drizzle-orm'
import { z } from 'zod'
import { calendarDate, projectKey, uuid } from '@maxout/shared'
import { iterations, projectMembers, projects, users, workItems } from '../../db/schema.js'
import type { Database, Queryable } from '../../db/client.js'
import type { Actor } from '../../http.js'
import { forbidden, invalid, missing } from '../../http.js'

export const projectInput = z.strictObject({
  key: projectKey, name: z.string().trim().min(1).max(120),
  description: z.string().max(10000).optional(),
})
export const projectPatch = projectInput.omit({ key: true }).partial()
export const memberInput = z.strictObject({
  userId: uuid, role: z.enum(['maintainer', 'member', 'viewer']).default('member'),
})
export const iterationInput = z.strictObject({
  name: z.string().trim().min(1).max(120),
  goal: z.string().max(10000).optional(),
  status: z.enum(['planned', 'active', 'closed']).optional(),
  startDate: calendarDate.nullable().optional(),
  endDate: calendarDate.nullable().optional(),
})
export const iterationPatch = iterationInput.partial()

export function projectView(project: typeof projects.$inferSelect) {
  const { id, key, name, description, ownerId, archivedAt, createdAt, updatedAt,
    gitlabProjectId, gitlabRepoPath, gitlabDefaultBranch, autoReviewOnMrMerge } = project
  return { id, key, name, description, ownerId, archivedAt, createdAt, updatedAt,
    gitlabProjectId, gitlabRepoPath, gitlabDefaultBranch, autoReviewOnMrMerge }
}

export async function projectAccess(db: Queryable, actor: Actor, key: string, mode: 'read' | 'write' | 'manage' = 'read') {
  const [found] = await db.select({ project: projects, role: projectMembers.role }).from(projects)
    .leftJoin(projectMembers, and(eq(projectMembers.projectId, projects.id), eq(projectMembers.userId, actor.id)))
    .where(eq(projects.key, key))
  if (!found || (actor.globalRole !== 'admin' && !found.role)) throw missing('项目不存在')
  const maintain = actor.globalRole === 'admin' ||
    (actor.globalRole !== 'viewer' && found.role === 'maintainer')
  const write = maintain || (actor.globalRole === 'member' && found.role === 'member')
  if ((mode === 'write' && (!write || found.project.archivedAt)) ||
      (mode === 'manage' && !maintain)) throw forbidden()
  return { project: found.project, maintain, write: write && !found.project.archivedAt }
}

export async function listProjects(db: Queryable, actor: Actor) {
  const rows = await db.select({ project: projects }).from(projects)
    .leftJoin(projectMembers, and(eq(projectMembers.projectId, projects.id), eq(projectMembers.userId, actor.id)))
    .where(actor.globalRole === 'admin' ? undefined : eq(projectMembers.userId, actor.id))
    .orderBy(asc(projects.key))
  return rows.map(({ project }) => projectView(project))
}

export async function createProject(db: Database, actor: Actor, input: z.infer<typeof projectInput>) {
  if (actor.globalRole === 'viewer') throw forbidden()
  return db.transaction(async (tx) => {
    const [project] = await tx.insert(projects).values({ ...input, ownerId: actor.id })
      .onConflictDoNothing({ target: projects.key }).returning()
    if (!project) throw invalid('项目短码已存在', 'key')
    await tx.insert(projectMembers).values({ projectId: project.id, userId: actor.id, role: 'maintainer' })
    return projectView(project)
  })
}

export async function patchProject(db: Queryable, actor: Actor, key: string, input: z.infer<typeof projectPatch>, now: Date) {
  const { project } = await projectAccess(db, actor, key, 'manage')
  const [updated] = await db.update(projects).set({ ...input, updatedAt: now })
    .where(eq(projects.id, project.id)).returning()
  if (!updated) throw missing()
  return projectView(updated)
}

export async function lockProject(tx: Queryable, id: string) {
  await tx.select({ id: projects.id }).from(projects).where(eq(projects.id, id)).for('update')
}

export async function listMembers(db: Queryable, actor: Actor, key: string) {
  const { project } = await projectAccess(db, actor, key)
  return db.select({
    userId: users.id, name: users.name, email: users.email, avatarUrl: users.avatarUrl,
    role: projectMembers.role, joinedAt: projectMembers.joinedAt,
  }).from(projectMembers).innerJoin(users, eq(projectMembers.userId, users.id))
    .where(eq(projectMembers.projectId, project.id)).orderBy(asc(users.name))
}

export async function memberCanWrite(db: Queryable, projectId: string, userId: string) {
  const [user] = await db.select({ id: users.id }).from(users)
    .innerJoin(projectMembers, and(eq(projectMembers.userId, users.id), eq(projectMembers.projectId, projectId)))
    .where(and(eq(users.id, userId), eq(users.isActive, true),
      sql`${users.globalRole} <> 'viewer' and ${projectMembers.role} <> 'viewer'`))
  return Boolean(user)
}

export async function changeMember(db: Database, actor: Actor, key: string, userId: string, role?: z.infer<typeof memberInput>['role']) {
  return db.transaction(async (tx) => {
    const { project } = await projectAccess(tx, actor, key, 'manage')
    await lockProject(tx, project.id)
    await projectAccess(tx, actor, key, 'manage')
    if (project.ownerId === userId && role !== 'maintainer') throw invalid('项目负责人必须保留维护权限')
    if (role === undefined || role === 'viewer') {
      const [blocked] = await tx.select({ id: workItems.id }).from(workItems)
        .where(and(eq(workItems.projectId, project.id),
          or(eq(workItems.assigneeId, userId), eq(workItems.reviewerId, userId),
            eq(workItems.assignerId, userId), and(eq(workItems.creatorId, userId), eq(workItems.type, 'story'))),
          sql`${workItems.status} not in ('closed', 'canceled')`)).limit(1)
      if (blocked) throw invalid('请先转交仍关联该成员的工作项')
    }
    if (role === undefined) {
      await tx.delete(projectMembers).where(and(eq(projectMembers.projectId, project.id), eq(projectMembers.userId, userId)))
      return { userId }
    }
    const [user] = await tx.select({ id: users.id }).from(users)
      .where(and(eq(users.id, userId), eq(users.isActive, true)))
    if (!user) throw invalid('用户不存在或已停用', 'userId')
    const [member] = await tx.insert(projectMembers).values({ projectId: project.id, userId, role })
      .onConflictDoUpdate({ target: [projectMembers.projectId, projectMembers.userId], set: { role } }).returning()
    return member
  })
}

function validateDates(start?: string | null, end?: string | null) {
  if (start && end && start > end) throw invalid('结束日期不能早于开始日期', 'endDate')
}

export async function listIterations(db: Queryable, actor: Actor, key: string) {
  const { project } = await projectAccess(db, actor, key)
  return db.select().from(iterations).where(eq(iterations.projectId, project.id)).orderBy(asc(iterations.createdAt))
}

export async function createIteration(db: Queryable, actor: Actor, key: string, input: z.infer<typeof iterationInput>) {
  const { project } = await projectAccess(db, actor, key, 'manage')
  validateDates(input.startDate, input.endDate)
  const [created] = await db.insert(iterations).values({ projectId: project.id, ...input }).returning()
  return created
}

export async function patchIteration(db: Database, actor: Actor, id: string, input: z.infer<typeof iterationPatch>, now: Date) {
  return db.transaction(async (tx) => {
    const [found] = await tx.select({ iteration: iterations, key: projects.key }).from(iterations)
      .innerJoin(projects, eq(iterations.projectId, projects.id)).where(and(eq(iterations.id, id), isNull(projects.archivedAt)))
      .for('update', { of: iterations })
    if (!found) throw missing()
    await projectAccess(tx, actor, found.key, 'manage')
    validateDates(input.startDate === undefined ? found.iteration.startDate : input.startDate,
      input.endDate === undefined ? found.iteration.endDate : input.endDate)
    const [updated] = await tx.update(iterations).set({ ...input, updatedAt: now }).where(eq(iterations.id, id)).returning()
    return updated
  })
}
