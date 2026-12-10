import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { serveStatic } from '@hono/node-server/serve-static'
import { sql } from 'drizzle-orm'
import { Hono } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import { getCookie } from 'hono/cookie'
import type { Database } from './db/client.js'
import { createEventBus } from './events/bus.js'
import type { ApiEnv } from './http.js'
import { ApiError, forbidden, body, invalid, missing, ok, parse, publicUser } from './http.js'
import { authRoutes } from './modules/auth/routes.js'
import type { AuthOptions } from './modules/auth/routes.js'
import { readToken, requireScope, tokenRoutes } from './modules/auth/tokens.js'
import { mcpRoutes } from './mcp/routes.js'
import { readSession, sessionName } from './modules/auth/service.js'
import { projectKey } from '@maxout/shared'
import { bindGitlab, gitlabBindingInput, handleGitlab } from './modules/gitlab/service.js'
import { projectRoutes } from './modules/projects/routes.js'
import { workItemRoutes } from './modules/work-items/routes.js'
import { adminRoutes } from './modules/admin/routes.js'
import type { DirectorySyncProvider } from './ports/directory-sync.js'
import type { Clock } from './ports/clock.js'

export function createApp(db: Database, clock: Clock, config: AuthOptions & { webRoot?: string; directory?: DirectorySyncProvider; feishuAppId?: string }) {
  const app = new Hono<ApiEnv>()
  const publicOrigin = new URL(config.publicUrl).origin
  const business = new Hono<ApiEnv>()
  const emit = createEventBus(publicOrigin)
  const deps = { db, clock, emit }

  app.onError((error, c) => {
    if (error instanceof ApiError) {
      return c.json({ ok: false, error: {
        code: error.code, message: error.message, fieldErrors: error.fieldErrors,
      } }, error.status)
    }
    console.error('Unhandled API failure', { name: error.name })
    return c.json({ ok: false, error: { code: 'INTERNAL_ERROR', message: '服务器处理请求失败' } }, 500)
  })
  app.notFound((c) => c.json({ ok: false, error: { code: 'NOT_FOUND', message: missing().message } }, 404))

  app.use('/api/*', bodyLimit({
    maxSize: 256 * 1024,
    onError: () => { throw invalid('请求体过大') },
  }))
  app.use('/api/*', async (c, next) => {
    const origin = c.req.header('Origin')
    if (origin && !['GET', 'HEAD', 'OPTIONS'].includes(c.req.method) &&
        origin !== publicOrigin && origin !== new URL(c.req.url).origin) throw forbidden()
    await next()
  })
  app.get('/api/health', async (c) => {
    try { await db.execute(sql`select 1`) } catch {
      throw new ApiError(503, 'SERVICE_UNAVAILABLE', '数据库暂不可用')
    }
    return ok(c, { database: 'connected' })
  })
  app.route('/api/auth', authRoutes(db, clock, config))
  business.use('*', async (c, next) => {
    c.header('Cache-Control', 'no-store')
    const auth = c.req.header('Authorization')
    if (auth) {
      const { actor, scopes } = await readToken(db, auth, clock.now())
      const path = c.req.path
      if (!/^\/api\/v1\/(?:me$|my\/dashboard$|items\/|projects\/[^/]+\/items$)/.test(path)) throw forbidden()
      requireScope(scopes, ['GET', 'HEAD'].includes(c.req.method) ? 'work_items:read' : 'work_items:write')
      c.set('actor', actor)
    } else {
      c.set('actor', await readSession(db, getCookie(c, sessionName), clock.now()))
    }
    await next()
  })
  app.post('/api/webhooks/gitlab/:key', async (c) => ok(c, await handleGitlab(deps,
    parse(projectKey, c.req.param('key')), c.req.header('X-Gitlab-Token'),
    () => c.req.json().catch(() => { throw invalid('JSON 格式无效') }))))
  business.put('/projects/:key/gitlab', async (c) => ok(c, await bindGitlab(deps, c.get('actor'),
    parse(projectKey, c.req.param('key')), await body(c, gitlabBindingInput))))
  business.get('/me', (c) => ok(c, publicUser(c.get('actor'))))
  business.route('/', projectRoutes(db, clock))
  business.route('/', workItemRoutes(deps))
  business.route('/admin', adminRoutes(db, clock, config.directory, config.feishuAppId))
  business.route('/tokens', tokenRoutes(db, clock))
  app.route('/api/v1', business)
  app.route('/mcp', mcpRoutes(deps, publicOrigin))

  const root = config.webRoot
  if (root && existsSync(join(root, 'index.html'))) {
    const assets = serveStatic({ root })
    const index = serveStatic({ root, path: 'index.html' })
    const reserved = /^\/(?:api|mcp)(?:\/|$)/
    app.get('*', (c, next) => reserved.test(c.req.path) ? next() : assets(c, next))
    app.get('*', (c, next) => {
      if (reserved.test(c.req.path) || c.req.path.includes('.') ||
        c.req.header('Accept')?.includes('application/json')) return next()
      return index(c, next)
    })
  }
  return app
}
