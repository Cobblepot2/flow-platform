import { and, count, eq, isNull, sql } from 'drizzle-orm'
import { Hono } from 'hono'
import { z } from 'zod'
import { uuid } from '@maxout/shared'
import type { Database } from '../../db/client.js'
import { apiTokens, globalRole, projectMembers, projects, sessions, users } from '../../db/schema.js'
import type { Actor, ApiEnv } from '../../http.js'
import { ApiError, body, forbidden, invalid, missing, ok, parse } from '../../http.js'
import type { Clock } from '../../ports/clock.js'
import type { DirectorySyncProvider } from '../../ports/directory-sync.js'
import { findIdentityUser, lockUserDirectory } from '../auth/service.js'

const filters = z.object({
  q: z.string().trim().max(200).optional(),
  globalRole: z.enum(globalRole.enumValues).optional(),
  isActive: z.enum(['true', 'false']).optional(),
})
const change = z.strictObject({
  globalRole: z.enum(globalRole.enumValues).optional(),
  isActive: z.boolean().optional(),
}).refine(({ globalRole, isActive }) => globalRole !== undefined || isActive !== undefined)

function adminUser(user: Actor) {
  const { id, name, email, avatarUrl, departments, globalRole, isActive, firstLoginAt, workplaceSyncedAt } = user
  return { id, name, email, avatarUrl, departments, globalRole, isActive, hasLoggedIn: firstLoginAt !== null, workplaceSyncedAt }
}

async function confirmAdmin(db: Pick<Database, 'select'>, actorId: string) {
  const [admin] = await db.select({ id: users.id }).from(users)
    .where(and(eq(users.id, actorId), eq(users.globalRole, 'admin'), eq(users.isActive, true)))
  if (!admin) throw forbidden()
}

export function adminRoutes(db: Database, clock: Clock, provider?: DirectorySyncProvider, appId?: string) {
  const app = new Hono<ApiEnv>()
  app.use('*', async (c, next) => {
    if (c.req.header('Authorization') || c.get('actor').globalRole !== 'admin') throw forbidden()
    await next()
  })
  app.get('/users', async (c) => {
    const { q, globalRole, isActive } = parse(filters, c.req.query())
    const rows = await db.select().from(users).where(and(
      globalRole === undefined ? undefined : eq(users.globalRole, globalRole),
      isActive === undefined ? undefined : eq(users.isActive, isActive === 'true'),
      q ? sql`(strpos(lower(${users.name}), lower(${q})) > 0
        or strpos(lower(${users.email}), lower(${q})) > 0
        or exists (select 1 from jsonb_array_elements_text(${users.departments}) as department(value)
          where strpos(lower(department.value), lower(${q})) > 0))` : undefined,
    )).orderBy(users.name, users.id)
    return ok(c, rows.map(adminUser))
  })
  app.patch('/users/:id', async (c) => {
    const id = parse(uuid, c.req.param('id'))
    const input = await body(c, change)
    const user = await db.transaction(async (tx) => {
      await lockUserDirectory(tx)
      await confirmAdmin(tx, c.get('actor').id)
      const [target] = await tx.select().from(users).where(eq(users.id, id)).for('update')
      if (!target) throw missing('人员不存在')
      if (target.isActive && target.globalRole === 'admin' &&
          (input.isActive === false || (input.globalRole !== undefined && input.globalRole !== 'admin'))) {
        const [result] = await tx.select({ admins: count() }).from(users)
          .where(and(eq(users.globalRole, 'admin'), eq(users.isActive, true)))
        if ((result?.admins ?? 0) <= 1) throw invalid('至少保留一名启用的管理员')
      }
      const now = clock.now()
      const [updated] = await tx.update(users).set({ ...input, updatedAt: now }).where(eq(users.id, id)).returning()
      if (input.isActive === false) {
        await tx.delete(sessions).where(eq(sessions.userId, id))
        await tx.update(apiTokens).set({ revokedAt: now }).where(and(eq(apiTokens.userId, id), isNull(apiTokens.revokedAt)))
      }
      return updated!
    })
    return ok(c, adminUser(user))
  })
  app.get('/projects', async (c) => {
    const memberCount = db.select({ projectId: projectMembers.projectId, total: count().as('total') })
      .from(projectMembers).groupBy(projectMembers.projectId).as('members')
    const rows = await db.select({
      id: projects.id, key: projects.key, name: projects.name, owner: { id: users.id, name: users.name },
      memberCount: sql<number>`coalesce(${memberCount.total}, 0)`.mapWith(Number),
      gitlabRepoPath: projects.gitlabRepoPath, gitlabConnected: sql<boolean>`${projects.gitlabProjectId} is not null`,
      archivedAt: projects.archivedAt,
    }).from(projects).innerJoin(users, eq(users.id, projects.ownerId))
      .leftJoin(memberCount, eq(memberCount.projectId, projects.id)).orderBy(projects.key)
    return ok(c, rows)
  })
  app.post('/users/sync-workplace', async (c) => {
    const unavailable = () => new ApiError(503, 'SERVICE_UNAVAILABLE', '飞书中台同事目录暂不可用')
    if (!provider || !appId) throw unavailable()
    const snapshot = await provider.listPeople().catch(() => { throw unavailable() })
    const sameApp = snapshot.appId === appId
    const openIds = new Set<string>()
    const unionIds = new Set<string>()
    for (const { openId, unionId } of snapshot.people) {
      if (openIds.has(openId) || (unionId && unionIds.has(unionId))) throw unavailable()
      openIds.add(openId)
      if (unionId) unionIds.add(unionId)
    }
    const result = await db.transaction(async (tx) => {
      await lockUserDirectory(tx)
      await confirmAdmin(tx, c.get('actor').id)
      const now = clock.now()
      let synced = 0
      let skippedWithoutUnionId = 0
      let skippedInactive = 0
      for (const person of snapshot.people) {
        if (!sameApp && !person.unionId) {
          skippedWithoutUnionId++
          continue
        }
        const openId = sameApp ? person.openId : null
        const existing = await findIdentityUser(tx, openId, person.unionId)
        if (!existing && !person.active) {
          skippedInactive++
          continue
        }
        const fields = {
          name: person.name, avatarUrl: person.avatarUrl, departments: person.departments, updatedAt: now,
          feishuUnionId: person.unionId ?? existing?.feishuUnionId ?? null, workplaceSyncedAt: now,
        }
        if (existing) {
          await tx.update(users).set({ ...fields, feishuOpenId: openId ?? existing.feishuOpenId })
            .where(eq(users.id, existing.id))
        } else {
          await tx.insert(users).values({ ...fields, feishuOpenId: openId, createdAt: now })
        }
        synced++
      }
      return { synced, skippedWithoutUnionId, skippedInactive }
    })
    return ok(c, result)
  })
  return app
}
