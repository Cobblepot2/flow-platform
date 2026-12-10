import { createHash, randomBytes } from 'node:crypto'
import { and, eq, gt, sql } from 'drizzle-orm'
import { sessions, users } from '../../db/schema.js'
import type { Database } from '../../db/client.js'
import type { ExternalIdentity } from '../../ports/identity.js'
import { unauthorized } from '../../http.js'

export const sessionName = 'flow_session'
export const sessionSeconds = 60 * 60 * 24 * 7

export function digest(value: string) {
  return createHash('sha256').update(value).digest('hex')
}

export function randomToken() {
  return randomBytes(32).toString('base64url')
}

export async function loginWithIdentity(db: Database, identity: ExternalIdentity, admins: ReadonlySet<string>, now: Date) {
  const elevated = admins.has(identity.openId)
  const fields = {
    feishuUnionId: identity.unionId ?? null, name: identity.name,
    email: identity.email ?? null, avatarUrl: identity.avatarUrl ?? null, updatedAt: now,
  }
  const [user] = await db.insert(users).values({
    feishuOpenId: identity.openId, ...fields, globalRole: elevated ? 'admin' : 'member', createdAt: now,
  }).onConflictDoUpdate({
    target: users.feishuOpenId,
    set: { ...fields, ...(elevated ? { globalRole: 'admin' as const } : {}) },
    setWhere: eq(users.isActive, true),
  }).returning()
  if (!user?.isActive) throw unauthorized()
  return user
}

export async function findDevUser(db: Database, input: { openId?: string; email?: string }) {
  const found = await db.select().from(users).where(and(eq(users.isActive, true),
    input.openId ? eq(users.feishuOpenId, input.openId) : sql`lower(${users.email}) = lower(${input.email})`)).limit(2)
  if (found.length !== 1 || !found[0]) throw unauthorized()
  return found[0]
}

export async function issueSession(db: Database, userId: string, now: Date) {
  const token = randomToken()
  await db.insert(sessions).values({
    id: digest(token), userId, expiresAt: new Date(now.getTime() + sessionSeconds * 1000), createdAt: now,
  })
  return token
}

export async function readSession(db: Database, token: string | undefined, now: Date) {
  if (!token || !/^[A-Za-z0-9_-]{43}$/.test(token)) throw unauthorized()
  const [entry] = await db.select({ user: users }).from(sessions).innerJoin(users, eq(users.id, sessions.userId))
    .where(and(eq(sessions.id, digest(token)), gt(sessions.expiresAt, now), eq(users.isActive, true)))
  if (!entry) throw unauthorized()
  return entry.user
}

export async function endSession(db: Database, token: string | undefined) {
  if (token) await db.delete(sessions).where(eq(sessions.id, digest(token)))
}
