import { and, eq, inArray, isNull, lte } from 'drizzle-orm'
import { dueStatus, shanghai } from '@maxout/shared'
import { notificationOutbox, projects, workItems } from '../../db/schema.js'
import type { Database } from '../../db/client.js'
import type { Clock } from '../../ports/clock.js'

const timeFormatter = new Intl.DateTimeFormat('en-GB', {
  timeZone: shanghai, hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
})

export async function enqueueDueReminders(db: Database, clock: Clock, publicUrl: string) {
  const now = clock.now()
  const today = clock.todayInTz(shanghai)
  const tomorrow = new Date(Date.parse(today) + 86_400_000).toISOString().slice(0, 10)
  const items = await db.select({ item: workItems, projectKey: projects.key }).from(workItems)
    .innerJoin(projects, eq(projects.id, workItems.projectId)).where(and(isNull(projects.archivedAt),
      inArray(workItems.status, ['todo', 'in_progress', 'paused', 'pending_review']), lte(workItems.deadline, tomorrow)))
  const outbox = items.flatMap(({ item, projectKey }) => {
    const status = dueStatus(item.deadline, today, item.status)
    if (status === 'none') return []
    const itemKey = projectKey + '-' + item.seq
    const recipientUserId = item.assigneeId ?? item.creatorId
    const label = status === 'overdue' ? '工作项逾期' : '工作项即将到期'
    return [{
      recipientUserId, eventType: status,
      idempotencyKey: ['reminder', status, item.id, today, recipientUserId].join(':'),
      payload: { itemKey, title: '【Maxout Flow】' + label,
        body: '[' + itemKey + '] ' + item.title + '\n截止日期 ' + item.deadline,
        url: new URL('/p/' + projectKey + '/items/' + item.seq, publicUrl).href },
      nextRetryAt: now, createdAt: now,
    }]
  })
  let queued = 0
  for (let offset = 0; offset < outbox.length; offset += 500) {
    queued += (await db.insert(notificationOutbox).values(outbox.slice(offset, offset + 500))
      .onConflictDoNothing().returning({ id: notificationOutbox.id })).length
  }
  return queued
}

export function createReminderSchedule(db: Database, clock: Clock, publicUrl: string) {
  let lastSlot = ''
  return async () => {
    const minutes = timeFormatter.format(clock.now())
    if (!['09:30', '17:30'].includes(minutes)) return
    const slot = clock.todayInTz(shanghai) + ' ' + minutes
    if (lastSlot === slot) return
    await enqueueDueReminders(db, clock, publicUrl)
    lastSlot = slot
  }
}
