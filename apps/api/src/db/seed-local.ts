import { users } from './schema.js'
import { connectDatabase } from './client.js'

const databaseUrl = process.env.DATABASE_URL
if (!databaseUrl || process.env.NODE_ENV === 'production' || process.env.ENABLE_DEV_AUTH !== 'true') {
  throw new Error('Local seed requires DATABASE_URL and ENABLE_DEV_AUTH=true in a non-production environment')
}
const url = new URL(databaseUrl)
if (!['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname)) {
  throw new Error('Local seed requires a loopback database')
}
const connection = connectDatabase(databaseUrl)
try {
  await connection.db.insert(users).values([
    { feishuOpenId: 'dev-admin', name: '本地管理员', globalRole: 'admin' },
    { feishuOpenId: 'dev-worker', name: '本地执行人', globalRole: 'member' },
    { feishuOpenId: 'dev-reviewer', name: '本地评审人', globalRole: 'member' },
  ]).onConflictDoNothing({ target: users.feishuOpenId })
} finally {
  await connection.close()
}
