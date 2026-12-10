import type { Context } from 'hono'
import type { z } from 'zod'
import type { users } from './db/schema.js'

export type Actor = typeof users.$inferSelect
export type ApiEnv = { Variables: { actor: Actor } }
type ErrorCode = 'UNAUTHORIZED' | 'FORBIDDEN' | 'NOT_FOUND' | 'VALIDATION_ERROR' |
  'CONFLICT_VERSION' | 'INVALID_TRANSITION' | 'INTERNAL_ERROR' | 'SERVICE_UNAVAILABLE'

export class ApiError extends Error {
  constructor(
    readonly status: 400 | 401 | 403 | 404 | 409 | 500 | 503,
    readonly code: ErrorCode,
    message: string,
    readonly fieldErrors?: Record<string, string>,
  ) {
    super(message)
  }
}

export const missing = (message = '找不到资源') => new ApiError(404, 'NOT_FOUND', message)
export const forbidden = () => new ApiError(403, 'FORBIDDEN', '无权执行此操作')
export const invalid = (message: string, field?: string) =>
  new ApiError(400, 'VALIDATION_ERROR', message, field ? { [field]: message } : undefined)
export const conflict = () => new ApiError(409, 'CONFLICT_VERSION', '工作项已更新，请刷新后重试')
export const badTransition = (message = '当前状态不允许此操作') =>
  new ApiError(409, 'INVALID_TRANSITION', message)
export const unauthorized = () => new ApiError(401, 'UNAUTHORIZED', '请先登录')

export function parse<T>(schema: z.ZodType<T>, value: unknown): T {
  const result = schema.safeParse(value)
  if (result.success) return result.data
  const fields = Object.fromEntries(result.error.issues.map((issue) => [
    issue.path.join('.') || 'body', issue.message,
  ]))
  throw new ApiError(400, 'VALIDATION_ERROR', '请求参数无效', fields)
}

export async function body<T>(context: Context, schema: z.ZodType<T>) {
  if (!context.req.header('content-type')?.split(';')[0]?.trim().match(/^application\/json$/i)) {
    throw invalid('请求必须使用 application/json')
  }
  const content: unknown = await context.req.json().catch(() => { throw invalid('JSON 格式无效') })
  return parse(schema, content)
}

export const ok = <T>(c: Context, data: T, status: 200 | 201 = 200) => c.json({ ok: true as const, data }, status)
export const publicUser = (user: Actor) => ({
  id: user.id, feishuOpenId: user.feishuOpenId, name: user.name, email: user.email,
  avatarUrl: user.avatarUrl, globalRole: user.globalRole, isActive: user.isActive,
})
