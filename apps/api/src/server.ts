import { randomBytes } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { serve } from '@hono/node-server'
import { createApp } from './app.js'
import { createFeishuAdapters } from './adapters/feishu/client.js'
import { workplaceDirectory } from './adapters/feishu/directory.js'
import { connectDatabase } from './db/client.js'
import { createReminderSchedule } from './modules/reminders/service.js'
import { deliverOutbox } from './modules/notifications/worker.js'
import { systemClock } from './ports/clock.js'

const production = process.env.NODE_ENV === 'production'
const port = Number(process.env.PORT ?? 3000)
const host = process.env.HOST ?? '127.0.0.1'
const publicUrl = process.env.PUBLIC_URL ?? 'http://127.0.0.1:' + port
const databaseUrl = process.env.DATABASE_URL
if (!databaseUrl) throw new Error('DATABASE_URL is required')
const sessionSecret = process.env.SESSION_SECRET ?? (production ? '' : randomBytes(32).toString('base64url'))
if (sessionSecret.length < 32) throw new Error('SESSION_SECRET must contain at least 32 characters')
const appId = process.env.FEISHU_APP_ID
const appSecret = process.env.FEISHU_APP_SECRET
if (Boolean(appId) !== Boolean(appSecret)) throw new Error('Both FEISHU_APP_ID and FEISHU_APP_SECRET are required')
const feishu = appId && appSecret ? createFeishuAdapters({
  appId, appSecret, redirectUri: new URL('/api/auth/feishu/callback', publicUrl).href,
}) : undefined
const directoryUrl = process.env.WORKPLACE_DIRECTORY_URL
const directoryToken = process.env.WORKPLACE_DIRECTORY_TOKEN
if ((directoryUrl || directoryToken) && (!directoryUrl || !directoryToken || !appId)) {
  throw new Error('WORKPLACE_DIRECTORY_URL, WORKPLACE_DIRECTORY_TOKEN and FEISHU_APP_ID are required for directory sync')
}
const directory = directoryUrl && directoryToken ? workplaceDirectory(directoryUrl, directoryToken) : undefined
const connection = connectDatabase(databaseUrl)
const app = createApp(connection.db, systemClock, {
  production, allowDevAuth: process.env.ENABLE_DEV_AUTH === 'true' && host === '127.0.0.1',
  publicUrl, sessionSecret, directory, feishuAppId: appId, identity: feishu?.identity, webRoot: fileURLToPath(new URL('../../web/dist', import.meta.url)),
  adminOpenIds: new Set((process.env.BOOTSTRAP_ADMIN_OPEN_IDS ?? '').split(',').map((id) => id.trim()).filter(Boolean)),
})

const server = serve({ fetch: app.fetch, port, hostname: host }, ({ address, port }) => {
  console.info('Maxout Flow API listening on ' + address + ':' + port)
})
let running: Promise<unknown> | undefined
const scanReminders = createReminderSchedule(connection.db, systemClock, publicUrl)
const worker = setInterval(() => {
  running ??= (async () => {
    try { await scanReminders() } catch { console.error('Reminder scan failed') }
    if (feishu) await deliverOutbox(connection.db, systemClock, feishu.notifier)
  })().catch(() => console.error('Outbox processing failed')).finally(() => { running = undefined })
}, 5000)

function close() {
  clearInterval(worker)
  server.close(() => {
    void Promise.resolve(running).finally(() => connection.close())
  })
}
process.once('SIGINT', close)
process.once('SIGTERM', close)
