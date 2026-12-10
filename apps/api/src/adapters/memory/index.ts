import type { ExternalIdentity, IdentityProvider } from '../../ports/identity.js'
import type { NoticeMessage, NotificationSender } from '../../ports/notifier.js'

export function memoryIdentity(identities: ReadonlyMap<string, ExternalIdentity>): IdentityProvider {
  return {
    getAuthorizeUrl(state) {
      const url = new URL('https://example.invalid/oauth')
      url.searchParams.set('state', state)
      return url.href
    },
    async exchangeCode(code) {
      const user = identities.get(code)
      if (!user) throw new Error('Invalid authorization code')
      return user
    },
  }
}

export function memoryNotifier() {
  const messages = new Map<string, { openId: string; payload: NoticeMessage; messageId: string }>()
  const notifier: NotificationSender = {
    async sendDirectMessage({ openId }, payload, key) {
      const existing = messages.get(key)
      if (existing) return { messageId: existing.messageId }
      const messageId = 'message-' + (messages.size + 1)
      messages.set(key, { openId, payload, messageId })
      return { messageId }
    },
  }
  return { notifier, messages }
}
