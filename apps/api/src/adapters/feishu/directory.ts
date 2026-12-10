import { z } from 'zod'
import type { DirectorySyncProvider } from '../../ports/directory-sync.js'

const identity = z.string().trim().min(1).max(200)
const person = z.strictObject({
  openId: identity, unionId: identity.nullable(), name: z.string().trim().min(1).max(200),
  avatarUrl: z.url({ protocol: /^https?$/ }).nullable(),
  departments: z.array(z.string().trim().min(1).max(100)).max(100), active: z.boolean(),
})
const snapshot = z.strictObject({ appId: identity, people: z.array(person).max(20_000) })

export function workplaceDirectory(baseUrl: string, token: string, request = fetch): DirectorySyncProvider {
  const url = new URL('/auth/internal/directory/people', baseUrl)
  if (url.protocol !== 'https:' || url.username || url.password || !/^[A-Za-z0-9_-]{43,}$/.test(token)) {
    throw new Error('Workplace directory requires HTTPS and a dedicated service token')
  }
  return {
    async listPeople() {
      const response = await request(url, {
        headers: { Authorization: 'Bearer ' + token, Accept: 'application/json' },
        redirect: 'error', signal: AbortSignal.timeout(10_000),
      })
      if (!response.ok) throw new Error('Workplace directory unavailable')
      return snapshot.parse(await response.json())
    },
  }
}
