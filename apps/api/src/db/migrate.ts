import { fileURLToPath } from 'node:url'
import { migrate } from 'drizzle-orm/postgres-js/migrator'
import { connectDatabase } from './client.js'

const url = process.env.DATABASE_URL
if (!url) throw new Error('DATABASE_URL is required')
const connection = connectDatabase(url)
try {
  await migrate(connection.db, {
    migrationsFolder: fileURLToPath(new URL('../../drizzle', import.meta.url)),
  })
} finally {
  await connection.close()
}
