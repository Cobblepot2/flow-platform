import { and, asc, eq, inArray, lte } from 'drizzle-orm'
import { notificationOutbox, users } from '../../db/schema.js'
import type { Database } from '../../db/client.js'
import type { Clock } from '../../ports/clock.js'
import type { NotificationSender } from '../../ports/notifier.js'

const retryWindowMs = 45 * 60_000
const batchSize = 10

export async function deliverOutbox(db: Database, clock: Clock, sender: NotificationSender) {
  let processed = 0
  for (let index = 0; index < batchSize; index++) {
    const found = await db.transaction(async (tx) => {
      const now = clock.now()
      const [entry] = await tx.select({ notice: notificationOutbox, user: users })
        .from(notificationOutbox).innerJoin(users, eq(notificationOutbox.recipientUserId, users.id))
        .where(and(inArray(notificationOutbox.status, ['pending', 'failed']), lte(notificationOutbox.nextRetryAt, now)))
        .orderBy(asc(notificationOutbox.nextRetryAt), asc(notificationOutbox.id))
        .limit(1).for('update', { of: notificationOutbox, skipLocked: true })
      if (!entry) return false
      const { notice, user } = entry
      const firstAttemptAt = notice.firstAttemptAt ?? now
      const expiresAt = firstAttemptAt.getTime() + retryWindowMs
      const where = eq(notificationOutbox.id, notice.id)
      if (!user.isActive || !user.feishuOpenId || now.getTime() >= expiresAt) {
        await tx.update(notificationOutbox).set({
          status: 'needs_review', lastError: !user.isActive ? 'Recipient inactive' :
            !user.feishuOpenId ? 'Recipient Feishu identity unavailable' : 'Retry window elapsed',
        }).where(where)
        return true
      }
      const attempts = notice.attempts + 1
      const result = await sender.sendDirectMessage({ openId: user.feishuOpenId }, notice.payload, notice.idempotencyKey)
        .catch(() => null)
      if (result) {
        await tx.update(notificationOutbox).set({
          status: 'sent', firstAttemptAt, attempts, sentAt: clock.now(), feishuMessageId: result.messageId, lastError: null,
        }).where(where)
      } else {
        const nextRetryAt = new Date(Math.min(expiresAt, now.getTime() + Math.min(2 ** Math.min(attempts, 9) * 2500, 300_000)))
        await tx.update(notificationOutbox).set({
          status: 'failed', firstAttemptAt, attempts, nextRetryAt, lastError: 'Notification provider rejected or timed out',
        }).where(where)
      }
      return true
    })
    if (!found) break
    processed++
  }
  return processed
}
