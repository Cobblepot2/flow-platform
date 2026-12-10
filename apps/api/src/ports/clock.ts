import { dateInTimeZone } from '@maxout/shared'

export interface Clock {
  now(): Date
  todayInTz(zone: string): string
}

export const systemClock: Clock = {
  now: () => new Date(),
  todayInTz: (zone) => dateInTimeZone(new Date(), zone),
}
