import postgres from 'postgres'
import { drizzle } from 'drizzle-orm/postgres-js'
import * as schema from './schema.js'

export function connectDatabase(url: string) {
  const client = postgres(url, { connect_timeout: 5 })
  return { db: drizzle(client, { schema }), close: () => client.end({ timeout: 5 }) }
}

export type Database = ReturnType<typeof connectDatabase>['db']
export type Transaction = Parameters<Parameters<Database['transaction']>[0]>[0]
export type Queryable = Database | Transaction
