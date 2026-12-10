import { and, eq, gt, isNull, or, desc } from 'drizzle-orm'
import { Hono } from 'hono'
import { z } from 'zod'
import { uuid } from '@maxout/shared'
import { apiTokens, users } from '../../db/schema.js'
import type { Database } from '../../db/client.js'
import type { ApiEnv } from '../../http.js'
import { body, forbidden, invalid, missing, ok, parse, unauthorized } from '../../http.js'
import type { Clock } from '../../ports/clock.js'
import { digest, randomToken } from './service.js'

const scopes = ['work_items:read', 'work_items:write'] as const
export type TokenScope = typeof scopes[number]
const createToken = z.strictObject({
  name: z.string().trim().min(1).max(100),
  scopes: z.array(z.enum(scopes)).min(1).max(scopes.length),
  expiresAt: z.iso.datetime({ offset: true }).nullable().optional(),
})
const visible = {
  id: apiTokens.id, name: apiTokens.name, scopes: apiTokens.scopes,
  createdAt: apiTokens.createdAt, lastUsedAt: apiTokens.lastUsedAt,
  expiresAt: apiTokens.expiresAt, revokedAt: apiTokens.revokedAt,
}

export async function readToken(db: Database, authorization: string | undefined, now: Date) {
  const match = authorization?.match(/^Bearer (flow_[A-Za-z0-9_-]{43})$/i)
  if (!match?.[1]) throw unauthorized()
  const [entry] = await db.select({ actor: users, token: apiTokens }).from(apiTokens)
    .innerJoin(users, eq(apiTokens.userId, users.id)).where(and(
      eq(apiTokens.tokenHash, digest(match[1])), eq(users.isActive, true),
      isNull(apiTokens.revokedAt), or(isNull(apiTokens.expiresAt), gt(apiTokens.expiresAt, now)),
    ))
  if (!entry) throw unauthorized()
  if (!entry.token.lastUsedAt || now.getTime() - entry.token.lastUsedAt.getTime() >= 60_000) {
    await db.update(apiTokens).set({ lastUsedAt: now }).where(eq(apiTokens.id, entry.token.id))
  }
  return { actor: entry.actor, scopes: entry.token.scopes }
}

export function requireScope(granted: readonly string[], scope: TokenScope) {
  if (!granted.includes(scope)) throw forbidden()
}

export function tokenRoutes(db: Database, clock: Clock) {
  const app = new Hono<ApiEnv>()
  app.use('*', async (c, next) => {
    if (c.req.header('Authorization')) throw forbidden()
    await next()
  })
  app.get('/', async (c) => ok(c, await db.select(visible).from(apiTokens)
    .where(eq(apiTokens.userId, c.get('actor').id)).orderBy(desc(apiTokens.createdAt))))
  app.post('/', async (c) => {
    const actor = c.get('actor')
    const input = await body(c, createToken)
    const now = clock.now()
    const expiresAt = input.expiresAt ? new Date(input.expiresAt) : null
    if (expiresAt && expiresAt <= now) throw invalid('过期时间必须晚于当前时间', 'expiresAt')
    const token = 'flow_' + randomToken()
    const created = await db.transaction(async (tx) => {
      const [user] = await tx.select({ globalRole: users.globalRole }).from(users)
        .where(and(eq(users.id, actor.id), eq(users.isActive, true))).for('update')
      if (!user) throw unauthorized()
      if (user.globalRole === 'viewer' && input.scopes.includes('work_items:write')) throw forbidden()
      const [entry] = await tx.insert(apiTokens).values({
        userId: actor.id, tokenHash: digest(token), name: input.name,
        scopes: [...new Set(input.scopes)], expiresAt, createdAt: now,
      }).returning(visible)
      return entry
    })
    return ok(c, { ...created, token }, 201)
  })
  app.delete('/:id', async (c) => {
    const id = parse(uuid, c.req.param('id'))
    const [revoked] = await db.update(apiTokens).set({ revokedAt: clock.now() }).where(and(
      eq(apiTokens.id, id), eq(apiTokens.userId, c.get('actor').id), isNull(apiTokens.revokedAt),
    )).returning(visible)
    if (!revoked) throw missing('访问令牌不存在或已撤销')
    return ok(c, revoked)
  })
  return app
}
