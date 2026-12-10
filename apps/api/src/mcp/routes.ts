import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js'
import { Hono } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import { z } from 'zod'
import { completionInput, createWorkItem, itemFilters, itemKey, progressInput, projectKey } from '@maxout/shared'
import { ApiError, forbidden } from '../http.js'
import { readToken, requireScope } from '../modules/auth/tokens.js'
import type { TokenScope } from '../modules/auth/tokens.js'
import { submitCompletion } from '../modules/reviews/service.js'
import { dashboard, detail } from '../modules/work-items/routes.js'
import { createItem, listProjectItems, recordProgress } from '../modules/work-items/service.js'
import type { WorkDeps } from '../modules/work-items/service.js'

export function mcpRoutes(deps: WorkDeps, publicOrigin: string) {
  const app = new Hono()
  app.use('*', bodyLimit({ maxSize: 256 * 1024 }))
  app.post('/', async (c) => {
    const origin = c.req.header('Origin')
    if (origin && origin !== publicOrigin && origin !== new URL(c.req.url).origin) throw forbidden()
    const { actor, scopes } = await readToken(deps.db, c.req.header('Authorization'), deps.clock.now())
    const server = new McpServer({ name: 'maxout-flow', version: '0.1.0' })
    const transport = new WebStandardStreamableHTTPServerTransport({
      sessionIdGenerator: undefined, enableJsonResponse: true,
    })
    function register<T extends z.ZodObject>(name: string, description: string,
      inputSchema: T, scope: TokenScope, handler: (input: z.infer<T>) => Promise<unknown>) {
      if (!scopes.includes(scope)) return
      const schema: z.ZodObject = inputSchema
      server.registerTool(name, { description, inputSchema: schema, annotations: { readOnlyHint: scope === 'work_items:read' } },
        async (input) => {
          try {
            requireScope(scopes, scope)
            const value = await handler(input as z.infer<T>)
            return { content: [{ type: 'text' as const, text: JSON.stringify(value) }] }
          } catch (error) {
            const message = error instanceof ApiError ? error.code + ': ' + error.message : 'INTERNAL_ERROR'
            return { isError: true, content: [{ type: 'text' as const, text: message }] }
          }
        })
    }

    register('list_my_pending_items', '查看待处理、待评审和待验收工作项',
      z.strictObject({}), 'work_items:read', () => dashboard(deps, actor))
    register('get_work_item', '按工作项编号读取详情和进度',
      z.strictObject({ itemKey }), 'work_items:read', (input) => detail(deps, actor, input.itemKey))
    register('create_work_item', '创建需求、任务或缺陷',
      z.strictObject({ projectKey, item: createWorkItem }), 'work_items:write',
      (input) => createItem(deps, actor, input.projectKey, input.item))
    register('record_work_item_progress', '记录工作项阶段进展',
      progressInput.extend({ itemKey }), 'work_items:write',
      (input) => recordProgress(deps, actor, input.itemKey, input.content))
    register('submit_work_item_completion', '提交工作项完工说明',
      completionInput.extend({ itemKey }), 'work_items:write',
      (input) => submitCompletion(deps, actor, input.itemKey, input))
    register('list_project_items', '按项目、迭代及状态查询工作项',
      itemFilters.extend({ projectKey }), 'work_items:read',
      (input) => listProjectItems(deps, actor, input.projectKey, input))

    await server.connect(transport)
    try {
      return await transport.handleRequest(c.req.raw)
    } finally {
      await server.close()
    }
  })
  app.on(['GET', 'DELETE'], '/', (c) => c.body(null, 405, { Allow: 'POST' }))
  return app
}
