import { describe, expect, it, vi } from 'vitest'
import { workplaceDirectory } from './directory.js'
import { memoryDirectory } from '../memory/index.js'

const snapshot = {
  appId: 'workplace-app',
  people: [{
    openId: 'workplace-person', unionId: null, name: '同事', avatarUrl: null, departments: ['研发中心'], active: true,
  }],
}
const token = 'a'.repeat(43)

describe('Workplace directory contract', () => {
  it('uses a dedicated token and returns the same directory shape as the memory adapter', async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(Response.json(snapshot))
    const provider = workplaceDirectory('https://workplace.example', token, fetcher)
    expect(await provider.listPeople()).toEqual(await memoryDirectory(snapshot).listPeople())
    expect(fetcher).toHaveBeenCalledWith(new URL('https://workplace.example/auth/internal/directory/people'), {
      headers: { Authorization: 'Bearer ' + token, Accept: 'application/json' }, redirect: 'error', signal: expect.any(AbortSignal),
    })
  })

  it('rejects insecure configuration, upstream errors and records containing fields outside the contract', async () => {
    expect(() => workplaceDirectory('http://workplace.example', token)).toThrow()
    const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(new Response(null, { status: 401 }))
      .mockResolvedValueOnce(Response.json({ ...snapshot, people: [{ ...snapshot.people[0], isAdmin: true }] }))
    const provider = workplaceDirectory('https://workplace.example', token, fetcher)
    await expect(provider.listPeople()).rejects.toThrow()
    await expect(provider.listPeople()).rejects.toThrow()
  })
})
