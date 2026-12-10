import { createHash } from 'node:crypto'
import { z } from 'zod'
import type { IdentityProvider } from '../../ports/identity.js'
import type { NotificationSender } from '../../ports/notifier.js'

const api = 'https://open.feishu.cn/open-apis'
const userInfo = z.object({
  code: z.literal(0),
  data: z.object({
    open_id: z.string().min(1), union_id: z.string().optional(),
    name: z.string().min(1), email: z.string().optional(), avatar_url: z.string().optional(),
  }),
})

export interface FeishuConfig {
  appId: string
  appSecret: string
  redirectUri: string
}

export function createFeishuAdapters(config: FeishuConfig, request: typeof fetch = fetch) {
  async function requestJson<T>(path: string, schema: z.ZodType<T>, init?: RequestInit) {
    const response = await request(api + path, { ...init, signal: AbortSignal.timeout(8000) })
    if (!response.ok) throw new Error('Feishu request failed with HTTP ' + response.status)
    const result = schema.safeParse(await response.json())
    if (!result.success) throw new Error('Feishu rejected the request or returned an invalid result')
    return result.data
  }

  const post = (json: unknown, accessToken?: string) => ({
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(accessToken ? { Authorization: 'Bearer ' + accessToken } : {}),
    },
    body: JSON.stringify(json),
  })

  const identity: IdentityProvider = {
    getAuthorizeUrl(state) {
      const url = new URL('https://accounts.feishu.cn/open-apis/authen/v1/authorize')
      url.search = new URLSearchParams({
        client_id: config.appId, redirect_uri: config.redirectUri, state, response_type: 'code',
      }).toString()
      return url.href
    },
    async exchangeCode(code) {
      const token = await requestJson('/authen/v2/oauth/token',
        z.object({ code: z.literal(0), access_token: z.string().min(1) }),
        post({ grant_type: 'authorization_code', client_id: config.appId,
          client_secret: config.appSecret, code, redirect_uri: config.redirectUri }))
      const { data } = await requestJson('/authen/v1/user_info', userInfo, {
        headers: { Authorization: 'Bearer ' + token.access_token },
      })
      return { openId: data.open_id, unionId: data.union_id, name: data.name,
        email: data.email, avatarUrl: data.avatar_url }
    },
  }

  let tenant: { token: string; renewAt: number } | undefined
  let renewal: Promise<string> | undefined

  async function tenantToken() {
    if (tenant && tenant.renewAt > Date.now()) return tenant.token
    renewal ??= requestJson('/auth/v3/tenant_access_token/internal',
      z.object({ code: z.literal(0), tenant_access_token: z.string().min(1), expire: z.number() }),
      post({ app_id: config.appId, app_secret: config.appSecret })).then((response) => {
      tenant = { token: response.tenant_access_token, renewAt: Date.now() + (response.expire - 60) * 1000 }
      return tenant.token
    }).finally(() => { renewal = undefined })
    return renewal
  }

  const notifier: NotificationSender = {
    async sendDirectMessage(target, payload, key) {
      const token = await tenantToken()
      const uuid = createHash('sha256').update(key).digest('hex').slice(0, 48)
      try {
        const { data } = await requestJson('/im/v1/messages?receive_id_type=open_id',
          z.object({ code: z.literal(0), data: z.object({ message_id: z.string().min(1) }) }),
          post({ receive_id: target.openId, msg_type: 'text', uuid,
            content: JSON.stringify({ text: [payload.title, payload.body, payload.url].join('\n') }) }, token))
        return { messageId: data.message_id }
      } catch (error) {
        if (tenant?.token === token) tenant = undefined
        throw error
      }
    },
  }
  return { identity, notifier }
}
