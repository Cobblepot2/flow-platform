import type { ItemStatus } from './registry.js'
import { calendarDate } from './schema.js'

export const shanghai = 'Asia/Shanghai'
const dayMilliseconds = 86_400_000

export function dateInTimeZone(instant: Date, zone = shanghai): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(instant)
  const value = (type: string) => parts.find((part) => part.type === type)?.value
  return [value('year'), value('month'), value('day')].join('-')
}

export function fridayOnOrAfter(value: string): string | null {
  if (!calendarDate.safeParse(value).success) return null
  const date = new Date(value)
  const friday = 5
  const daysUntilFriday = (friday - date.getUTCDay() + 7) % 7
  date.setUTCDate(date.getUTCDate() + daysUntilFriday)
  const result = calendarDate.safeParse(date.toISOString().split('T')[0])
  return result.success ? result.data : null
}

export function computeNaturalCycleDays(startedAt: Date, endAt: Date, zone = shanghai) {
  return Math.max(0, (Date.parse(dateInTimeZone(endAt, zone)) - Date.parse(dateInTimeZone(startedAt, zone))) / dayMilliseconds)
}

export function dueStatus(deadline: string | null, today: string, status: ItemStatus) {
  if (!deadline || ['done', 'closed', 'canceled'].includes(status)) return 'none'
  if (deadline < today) return 'overdue'
  if ((Date.parse(deadline) - Date.parse(today)) <= dayMilliseconds) return 'due_soon'
  return 'none'
}
