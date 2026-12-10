import { describe, expect, it, vi } from 'vitest'
import { createFeishuAdapters } from './client.js'
import { memoryIdentity, memoryNotifier } from '../memory/index.js'
import type { IdentityProvider } from '../../ports/identity.js'
import type { NotificationSender } from '../../ports/notifier.js'

const identity = { openId: 'user-1', name: 'Test User' }
const sent = new Map<string, string>()
const config = { appId: 'test-app', appSecret: 'test-only', redirectUri: 'http://localhost/callback' }
const request = vi.fn<typeof fetch>(async (input, init) => {
  const url = new URL(String(input))
  const json = JSON.parse(typeof init?.body === 'string' ? init.body : '{}')
  if (url.pathname.endsWith('/oauth/token')) return Response.json(json.code === 'valid'
    ? { code: 0, access_token: 'test-token' } : { code: 1 })
  if (url.pathname.endsWith('/user_info')) return Response.json({ code: 0, data: { open_id: 'user-1', name: 'Test User' } })
  if (url.pathname.endsWith('/internal')) return Response.json({ code: 0, tenant_access_token: 'test-tenant', expire: 7200 })
  if (url.pathname.endsWith('/messages')) {
    const messageId = sent.get(json.uuid) ?? String(sent.size + 1)
    sent.set(json.uuid, messageId)
    return Response.json({ code: 0, data: { message_id: messageId } })
  }
  return new Response(null, { status: 404 })
})
const feishu = createFeishuAdapters(config, request)

function identityContract(label: string, provider: IdentityProvider) {
  describe(label, () => {
    it('returns OAuth state, normalizes identity and rejects an invalid code', async () => {
      expect(new URL(provider.getAuthorizeUrl('test-state')).searchParams.get('state')).toBe('test-state')
      await expect(provider.exchangeCode('valid')).resolves.toMatchObject(identity)
      await expect(provider.exchangeCode('invalid')).rejects.toThrow()
    })
  })
}
function notificationContract(label: string, sender: NotificationSender) {
  describe(label, () => {
    it('reuses the identifier when retried and differentiates distinct messages', async () => {
      const recipient = { openId: 'user-1' }
      const payload = { itemKey: 'FLOW-1', title: '标题', body: '正文', url: 'http://localhost/p/FLOW/items/1' }
      const first = await sender.sendDirectMessage(recipient, payload, 'key-1')
      expect(await sender.sendDirectMessage(recipient, payload, 'key-1')).toEqual(first)
      expect(await sender.sendDirectMessage(recipient, payload, 'key-2')).not.toEqual(first)
    })
  })
}
identityContract('Feishu identity over mocked HTTP', feishu.identity)
identityContract('Memory identity', memoryIdentity(new Map([['valid', identity]])))
notificationContract('Feishu notification over mocked HTTP', feishu.notifier)
notificationContract('Memory notification', memoryNotifier().notifier)
