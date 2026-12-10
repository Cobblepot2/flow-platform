import { notificationOutbox, workItemActivities } from '../db/schema.js'
import type { projects, workItems } from '../db/schema.js'
import type { Transaction } from '../db/client.js'
import type { Actor } from '../http.js'
import type { NoticeMessage } from '../ports/notifier.js'

export type FlowEvent = {
  kind: typeof workItemActivities.$inferInsert.kind
  type: string
  text: string
  item: typeof workItems.$inferSelect
  project: typeof projects.$inferSelect
  actor: Actor | null
  recipients: (string | null | undefined)[]
  now: Date
  meta?: Record<string, unknown>
  includeActor?: boolean
}
type Subscriber = (tx: Transaction, event: FlowEvent, activityId: string) => Promise<void>

export function createEventBus(publicUrl: string, subscribers: Subscriber[] = []) {
  const notify: Subscriber = async (tx, event, activityId) => {
    const recipients = [...new Set(event.recipients)]
      .filter((id): id is string => Boolean(id) && (event.includeActor === true || id !== event.actor?.id))
    if (!recipients.length) return
    const itemKey = event.project.key + '-' + event.item.seq
    const payload: NoticeMessage = {
      title: '【Maxout Flow】' + event.type,
      body: '[' + itemKey + '] ' + event.item.title + '\n' +
        (event.actor?.name ?? '系统') + ' · ' + event.text,
      url: new URL('/p/' + event.project.key + '/items/' + event.item.seq, publicUrl).href,
      itemKey,
    }
    await tx.insert(notificationOutbox).values(recipients.map((recipientUserId) => ({
      recipientUserId, eventType: event.type, idempotencyKey: 'event:' + activityId + ':' + recipientUserId,
      payload, nextRetryAt: event.now, createdAt: event.now,
    }))).onConflictDoNothing()
  }

  return async (tx: Transaction, event: FlowEvent) => {
    const [activity] = await tx.insert(workItemActivities).values({
      workItemId: event.item.id, actorId: event.actor?.id, kind: event.kind, content: event.text,
      meta: event.meta, createdAt: event.now,
    }).returning({ id: workItemActivities.id })
    if (!activity) throw new Error('Activity insert returned no record')
    for (const subscriber of [notify, ...subscribers]) await subscriber(tx, event, activity.id)
  }
}

export type EmitEvent = ReturnType<typeof createEventBus>
