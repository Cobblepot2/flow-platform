import { Hono } from 'hono'
import { deleteCookie, getCookie, getSignedCookie, setCookie, setSignedCookie } from 'hono/cookie'
import { z } from 'zod'
import { ApiError, body, ok, publicUser, unauthorized } from '../../http.js'
import type { Database } from '../../db/client.js'
import type { Clock } from '../../ports/clock.js'
import type { IdentityProvider } from '../../ports/identity.js'
import { endSession, findDevUser, issueSession, loginWithIdentity, randomToken, sessionName, sessionSeconds } from './service.js'

export interface AuthOptions {
  production: boolean
  allowDevAuth: boolean
  sessionSecret: string
  publicUrl: string
  adminOpenIds: ReadonlySet<string>
  identity?: IdentityProvider
}

const oauthCookie = 'flow_oauth'
const devLogin = z.union([
  z.strictObject({ openId: z.string().trim().min(1).max(200) }),
  z.strictObject({ email: z.email() }),
])

export function authRoutes(db: Database, clock: Clock, options: AuthOptions) {
  const app = new Hono()
  const secure = new URL(options.publicUrl).protocol === 'https:'
  const cookie = { httpOnly: true, sameSite: 'Lax' as const, secure, path: '/' }
  const oauthOptions = { ...cookie, path: '/api/auth/feishu', maxAge: 600 }
  const identity = options.identity
  app.get('/feishu/login', async (c) => {
    if (!identity) throw new ApiError(503, 'SERVICE_UNAVAILABLE', '飞书登录尚未配置')
    c.header('Cache-Control', 'no-store')
    const state = randomToken()
    await setSignedCookie(c, oauthCookie, state, options.sessionSecret, oauthOptions)
    return c.redirect(identity.getAuthorizeUrl(state))
  })
  app.get('/feishu/callback', async (c) => {
    if (!identity) throw new ApiError(503, 'SERVICE_UNAVAILABLE', '飞书登录尚未配置')
    c.header('Cache-Control', 'no-store')
    const state = await getSignedCookie(c, options.sessionSecret, oauthCookie)
    deleteCookie(c, oauthCookie, { path: oauthOptions.path, secure })
    const code = c.req.query('code')
    if (!state || state !== c.req.query('state') || !code) throw unauthorized()
    const account = await identity.exchangeCode(code).catch(() => { throw unauthorized() })
    const now = clock.now()
    const user = await loginWithIdentity(db, account, options.adminOpenIds, now)
    await endSession(db, getCookie(c, sessionName))
    setCookie(c, sessionName, await issueSession(db, user.id, now), { ...cookie, maxAge: sessionSeconds })
    return c.redirect('/my')
  })
  if (!options.production && options.allowDevAuth) {
    app.post('/dev-login', async (c) => {
      c.header('Cache-Control', 'no-store')
      const user = await findDevUser(db, await body(c, devLogin))
      await endSession(db, getCookie(c, sessionName))
      setCookie(c, sessionName, await issueSession(db, user.id, clock.now()), { ...cookie, maxAge: sessionSeconds })
      return ok(c, publicUser(user))
    })
  }
  app.post('/logout', async (c) => {
    await endSession(db, getCookie(c, sessionName))
    deleteCookie(c, sessionName, cookie)
    return ok(c, { loggedOut: true })
  })
  return app
}
