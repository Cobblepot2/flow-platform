import { createHash, randomBytes } from 'node:crypto'
import { and, eq, gt, or, sql } from 'drizzle-orm'
import { sessions, users } from '../../db/schema.js'
import type { Database } from '../../db/client.js'
import type { ExternalIdentity } from '../../ports/identity.js'
import { invalid, unauthorized } from '../../http.js'

export const sessionName = 'flow_session'
export const sessionSeconds = 60 * 60 * 24 * 7

export function digest(value: string) {
  return createHash('sha256').update(value).digest('hex')
}

export function randomToken() {
  return randomBytes(32).toString('base64url')
}

export async function lockUserDirectory(db: Pick<Database, 'execute'>) {
  await db.execute(sql`select pg_advisory_xact_lock(214970356, 1)`)
}

export async function findIdentityUser(db: Pick<Database, 'select'>, openId: string | null, unionId: string | null) {
  const matches = await db.select().from(users).where(or(
    openId ? eq(users.feishuOpenId, openId) : undefined,
    unionId ? eq(users.feishuUnionId, unionId) : undefined,
  )).limit(2)
  const [user] = matches
  if (matches.length > 1 || (openId && user?.feishuOpenId && openId !== user.feishuOpenId) ||
      (unionId && user?.feishuUnionId && unionId !== user.feishuUnionId)) {
    throw invalid('飞书身份标识冲突，请联系管理员')
  }
  return user
}

export async function loginWithIdentity(db: Database, identity: ExternalIdentity, admins: ReadonlySet<string>, now: Date) {
  return db.transaction(async (tx) => {
    await lockUserDirectory(tx)
    const unionId = identity.unionId?.trim() || null
    const existing = await findIdentityUser(tx, identity.openId, unionId)
    if (existing && !existing.isActive) throw unauthorized()
    const fields = {
      feishuOpenId: identity.openId, feishuUnionId: unionId ?? existing?.feishuUnionId ?? null,
      name: identity.name, email: identity.email ?? null, avatarUrl: identity.avatarUrl ?? null,
      firstLoginAt: existing?.firstLoginAt ?? now, updatedAt: now,
    }
    if (existing) {
      const [user] = await tx.update(users).set(fields).where(eq(users.id, existing.id)).returning()
      return user!
    }
    const [user] = await tx.insert(users).values({
      ...fields, globalRole: admins.has(identity.openId) ? 'admin' : 'member', createdAt: now,
    }).returning()
    return user!
  })
}

export async function findDevUser(db: Database, input: { openId?: string; email?: string }) {
  const found = await db.select().from(users).where(and(eq(users.isActive, true),
    input.openId ? eq(users.feishuOpenId, input.openId) : sql`lower(${users.email}) = lower(${input.email})`)).limit(2)
  if (found.length !== 1 || !found[0]) throw unauthorized()
  return found[0]
}

export async function issueSession(db: Database, userId: string, now: Date) {
  const token = randomToken()
  await db.transaction(async (tx) => {
    const [user] = await tx.select({ id: users.id }).from(users)
      .where(and(eq(users.id, userId), eq(users.isActive, true))).for('update')
    if (!user) throw unauthorized()
    await tx.insert(sessions).values({
      id: digest(token), userId, expiresAt: new Date(now.getTime() + sessionSeconds * 1000), createdAt: now,
    })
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
