import { fileURLToPath } from 'node:url'
import { and, eq } from 'drizzle-orm'
import { migrate } from 'drizzle-orm/postgres-js/migrator'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { dateInTimeZone } from '@maxout/shared'
import { createApp } from '../app.js'
import { connectDatabase } from '../db/client.js'
import { notificationOutbox, users } from '../db/schema.js'
import { memoryDirectory, memoryIdentity, memoryNotifier } from '../adapters/memory/index.js'
import { enqueueDueReminders } from '../modules/reminders/service.js'
import { loginWithIdentity } from '../modules/auth/service.js'
import { deliverOutbox } from '../modules/notifications/worker.js'

const url = process.env.FLOW_TEST_DATABASE_URL
const testHosts = ['127.0.0.1', 'localhost', '[::1]']
if (process.env.GITLAB_CI === 'true' && process.env.FLOW_TEST_DATABASE_HOST === 'postgres') testHosts.push('postgres')
if (!url || !testHosts.includes(new URL(url).hostname)) {
  throw new Error('Set FLOW_TEST_DATABASE_URL to a dedicated local PostgreSQL database')
}

const conn = connectDatabase(url)
const db = conn.db
let now = new Date('2026-12-11T15:55:00Z')
const clock = { now: () => now, todayInTz: (tz: string) => dateInTimeZone(now, tz) }
const prefix = 'test-' + crypto.randomUUID()
const names = { lead: prefix + '-lead', worker: prefix + '-worker', outside: prefix + '-outside' }
const redirectIdentity = memoryIdentity(new Map([['valid', { openId: prefix + '-oauth', name: 'OAuth 用户' }]]))
const config = {
  production: false, allowDevAuth: true, sessionSecret: 'test-only-session-secret-with-32-characters',
  publicUrl: 'http://localhost', adminOpenIds: new Set<string>(), identity: redirectIdentity,
  webRoot: fileURLToPath(new URL('../../../web/dist', import.meta.url)),
}
const app = createApp(db, clock, config)
const key = ('X' + crypto.randomUUID().slice(0, 7)).toUpperCase()

beforeAll(async () => {
  await migrate(db, { migrationsFolder: fileURLToPath(new URL('../../drizzle', import.meta.url)) })
  await db.insert(users).values(Object.values(names).map((openId) => ({ feishuOpenId: openId, name: openId })))
})
afterAll(() => conn.close())

async function call(path: string, method = 'GET', data?: unknown, cookie?: string, status = 200) {
  const response = await app.request(path, {
    method, headers: { ...(data === undefined ? {} : { 'Content-Type': 'application/json' }),
      ...(cookie ? { Cookie: cookie } : {}) },
    body: data === undefined ? undefined : JSON.stringify(data),
  })
  const result = await response.json()
  expect(response.status, JSON.stringify(result)).toBe(status)
  return { data: result.data, error: result.error, headers: response.headers }
}

async function login(openId: string) {
  const login = await call('/api/auth/dev-login', 'POST', { openId })
  const cookie = login.headers.get('set-cookie')?.split(';')[0]
  expect(cookie).toBeTruthy()
  return { ...login.data, cookie }
}

describe('REST + PostgreSQL', () => {
  it('checks health, validates the OAuth state and disables development login in production', async () => {
    expect((await call('/api/health')).data).toEqual({ database: 'connected' })
    expect((await call('/api/v1/me', 'GET', undefined, undefined, 401)).error.code).toBe('UNAUTHORIZED')
    const redirect = await app.request('/api/auth/feishu/login')
    const state = new URL(redirect.headers.get('location') ?? '').searchParams.get('state')
    const cookie = redirect.headers.get('set-cookie')?.split(';')[0] ?? ''
    const denied = await app.request('/api/auth/feishu/callback?code=valid&state=wrong', { headers: { Cookie: cookie } })
    expect(denied.status).toBe(401)
    const callback = await app.request('/api/auth/feishu/callback?code=valid&state=' + state, { headers: { Cookie: cookie } })
    expect(callback.status).toBe(302)
    const session = callback.headers.getSetCookie().find((value) => value.startsWith('flow_session='))?.split(';')[0]
    expect((await call('/api/v1/me', 'GET', undefined, session)).data.feishuOpenId).toBe(prefix + '-oauth')
    const prod = createApp(db, clock, { ...config, production: true })
    expect((await prod.request('/api/auth/dev-login', { method: 'POST' })).status).toBe(404)
    expect((await prod.request('/my')).status).toBe(200)
    expect((await prod.request('/api/unknown')).status).toBe(404)
    expect((await prod.request('/mcp')).status).toBe(405)
  })

  it('defaults new work item priority and stores the planned start separately from execution', async () => {
    const lead = await login(names.lead)
    const projectKey = ('D' + crypto.randomUUID().slice(0, 7)).toUpperCase()
    const projectPath = '/api/v1/projects/' + projectKey
    await call('/api/v1/projects', 'POST', { key: projectKey, name: 'Creation defaults' }, lead.cookie, 201)
    for (const type of ['task', 'story', 'bug']) {
      const { data: item } = await call(projectPath + '/items', 'POST', { type, title: type }, lead.cookie, 201)
      expect(item).toMatchObject({
        priority: 'urgent', plannedStartDate: '2026-12-11', startedAt: null, deadline: null, cycleDays: null,
      })
    }
    const input = { type: 'task', title: '自定义计划', priority: 'low', plannedStartDate: '2026-12-20', estimateDays: 0 }
    const { data: item } = await call(projectPath + '/items', 'POST', input, lead.cookie, 201)
    expect(item).toMatchObject({ priority: 'low', plannedStartDate: '2026-12-20', estimateDays: 0 })
    const url = '/api/v1/items/' + item.itemKey
    await call(url, 'PATCH', { expectedVersion: item.version, plannedStartDate: '2026-12-21' }, lead.cookie)
    const { data: updated } = await call(url, 'GET', undefined, lead.cookie)
    expect(updated).toMatchObject({ plannedStartDate: '2026-12-21', startedAt: null })
    const { data: started } = await call(url + '/start', 'POST', { expectedVersion: updated.version }, lead.cookie)
    expect(started).toMatchObject({ plannedStartDate: '2026-12-21', startedAt: now.toISOString() })
    await call(projectPath + '/items', 'POST', { ...input, plannedStartDate: '2026-02-30' }, lead.cookie, 400)
  })

  it('exercises permissions, story review, zero-day tasks, two-stage review and deduplicated outbox', async () => {
    const lead = await login(names.lead)
    const worker = await login(names.worker)
    const outside = await login(names.outside)
    const projectPath = '/api/v1/projects/' + key
    const project = (await call('/api/v1/projects', 'POST', { key, name: 'Integration' }, lead.cookie, 201)).data
    await call(projectPath + '/items', 'GET', undefined, outside.cookie, 404)
    await call(projectPath + '/members', 'POST', { userId: worker.id }, lead.cookie)
    await call(projectPath + '/iterations', 'POST', {
      name: '逆序', startDate: '2026-12-29', endDate: '2026-12-28',
    }, lead.cookie, 400)
    const iteration = (await call(projectPath + '/iterations', 'POST', { name: '迭代 1' }, lead.cookie, 201)).data

    const story = (await call(projectPath + '/items', 'POST', { type: 'story',
      title: '需求', iterationId: iteration.id }, lead.cookie, 201)).data
    const storyUrl = '/api/v1/items/' + story.itemKey + '/story-review'
    await call(storyUrl + '/submit', 'POST', { reviewerId: lead.id, expectedVersion: story.version }, lead.cookie)
    await call(storyUrl + '/decide', 'POST', { decision: 'clarify', expectedVersion: story.version + 1 }, lead.cookie, 400)
    await call(storyUrl + '/decide', 'POST', { decision: 'pass', expectedVersion: story.version + 1 }, lead.cookie)

    const request = { type: 'task', title: '零天任务', estimateDays: 0, assigneeId: worker.id,
      reviewMode: 'two_stage', parentStoryId: story.id, deadline: '2026-12-12' }
    const created = await Promise.all([
      call(projectPath + '/items', 'POST', request, lead.cookie, 201),
      call(projectPath + '/items', 'POST', { ...request, title: '并发任务' }, lead.cookie, 201),
    ])
    expect(created.map((record) => record.data.seq).sort()).toEqual([2, 3])
    const task = created[0]?.data
    const itemUrl = '/api/v1/items/' + task.itemKey
    await call(itemUrl + '/start', 'POST', undefined, worker.cookie)
    const note = await call(itemUrl + '/progress', 'POST', { content: '已完成初步验证' }, worker.cookie, 201)
    expect(note.data.version).toBe(task.version + 1)
    await call(itemUrl + '/completion/submit', 'POST', { completionNote: '', expectedVersion: note.data.version },
      worker.cookie, 400)
    const submitted = (await call(itemUrl + '/completion/submit', 'POST', {
      completionNote: '已验证', expectedVersion: note.data.version,
    }, worker.cookie)).data
    expect(submitted.reviewStage).toBe('assigner')
    await call(itemUrl + '/completion/decide', 'POST', {
      decision: 'pass', comment: '试图自审', expectedVersion: submitted.version,
    }, worker.cookie, 403)
    const dashboard = await call('/api/v1/my/dashboard', 'GET', undefined, lead.cookie)
    expect(dashboard.data.counts.completionReview).toBe(1)
    const firstInput = { decision: 'pass', comment: '初审通过', expectedVersion: submitted.version }
    const first = (await call(itemUrl + '/completion/decide', 'POST', firstInput, lead.cookie)).data
    expect(first.reviewStage).toBe('requester')
    await call(itemUrl + '/completion/decide', 'POST', firstInput, lead.cookie, 409)
    const done = await call(itemUrl + '/completion/decide', 'POST', {
      decision: 'pass', comment: '终审通过', expectedVersion: first.version,
    }, lead.cookie)
    expect(done.data).toMatchObject({ status: 'done', cycleDays: 0 })
    expect((await call(itemUrl, 'GET', undefined, lead.cookie)).data).toMatchObject({
      completionNote: '已验证', completionSubmission: { actorId: worker.id },
    })
    const listed = await call(projectPath + '/items?type=task&q=' + encodeURIComponent('零天'), 'GET', undefined, lead.cookie)
    expect(listed.data.map((item: { itemKey: string }) => item.itemKey)).toEqual([task.itemKey])
    expect(project.id).toBeTruthy()
    const notes = await db.select().from(notificationOutbox).where(and(eq(notificationOutbox.recipientUserId, lead.id),
      eq(notificationOutbox.eventType, '工作进度')))
    expect(notes).toHaveLength(1)

    now = new Date('2026-12-11T16:01:00Z')
    const { notifier, messages } = memoryNotifier()
    await Promise.all([deliverOutbox(db, clock, notifier), deliverOutbox(db, clock, notifier)])
    const matching = [...messages].filter(([, message]) => message.payload.itemKey === task.itemKey)
    expect(matching).toHaveLength(5)
    expect(new Set(matching.map(([idempotencyKey]) => idempotencyKey)).size).toBe(5)
  })

  it('links GitLab events idempotently, routes auto-review, and scopes REST and MCP tokens', async () => {
    const lead = await login(names.lead)
    const worker = await login(names.worker)
    const projectPath = '/api/v1/projects/' + key
    const linked = (await call(projectPath + '/gitlab', 'PUT', {
      gitlabProjectId: 91, gitlabRepoPath: 'group/repo',
    }, lead.cookie)).data
    const task = (await call(projectPath + '/items', 'POST', {
      type: 'bug', title: 'GitLab flow', severity: 'major', assigneeId: worker.id, deadline: '2026-12-12',
    }, lead.cookie, 201)).data
    await Promise.all([enqueueDueReminders(db, clock, config.publicUrl), enqueueDueReminders(db, clock, config.publicUrl)])
    const reminders = await db.select().from(notificationOutbox)
      .where(eq(notificationOutbox.recipientUserId, worker.id))
    expect(reminders.filter((notice) => notice.eventType === 'due_soon' && notice.payload.itemKey === task.itemKey)).toHaveLength(1)
    const repo = { id: 91, path_with_namespace: 'group/repo', web_url: 'https://example.invalid/group/repo' }
    const postHook = (data: object, token: string = linked.webhookSecret) => app.request(linked.webhookPath, {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Gitlab-Token': token },
      body: JSON.stringify({ project: repo, ...data }),
    })
    const push = { object_kind: 'push', ref: 'refs/heads/feature', commits: [
      { id: 'abc123', message: 'Implement #' + task.itemKey, url: repo.web_url + '/-/commit/abc123' },
    ] }
    expect((await postHook(push, 'bad-secret')).status).toBe(401)
    expect((await (await postHook(push)).json()).data.linked).toBe(1)
    expect((await (await postHook(push)).json()).data.linked).toBe(0)
    const pipeline = { object_kind: 'pipeline', object_attributes: {
      id: 12, sha: 'abc123', ref: 'feature', status: 'success', url: repo.web_url + '/-/pipelines/12',
    } }
    expect((await (await postHook(pipeline)).json()).data.linked).toBe(1)
    const merge = { object_kind: 'merge_request', object_attributes: {
      iid: 9, title: task.itemKey + ' merge', state: 'merged', source_branch: 'feature',
      target_branch: 'main', url: repo.web_url + '/-/merge_requests/9',
    } }
    expect((await (await postHook(merge)).json()).data.linked).toBe(1)
    expect((await (await postHook(merge)).json()).data.linked).toBe(0)
    const itemUrl = '/api/v1/items/' + task.itemKey
    const item = (await call(itemUrl, 'GET', undefined, lead.cookie)).data
    expect(item).toMatchObject({ status: 'pending_review', completionSubmission: { actorId: null, source: 'gitlab' } })
    expect(item.gitlabLinks).toHaveLength(3)
    await call(itemUrl + '/completion/decide', 'POST', {
      expectedVersion: item.version, decision: 'pass', comment: '验证通过',
    }, lead.cookie)

    const created = (await call('/api/v1/tokens', 'POST', {
      name: 'Read integration', scopes: ['work_items:read'],
    }, worker.cookie, 201)).data
    const headers = { Authorization: 'Bearer ' + created.token }
    expect((await app.request(itemUrl, { headers })).status).toBe(200)
    expect((await app.request(itemUrl, { method: 'PATCH', headers })).status).toBe(403)
    const mcp = await app.request('/mcp', {
      method: 'POST', headers: { ...headers, Accept: 'application/json, text/event-stream', 'Content-Type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }),
    })
    expect(mcp.status).toBe(200)
    const tools = (await mcp.json()).result.tools
    expect(tools.map((tool: { name: string }) => tool.name)).toEqual([
      'list_my_pending_items', 'get_work_item', 'list_project_items',
    ])
    await call('/api/v1/tokens/' + created.id, 'DELETE', undefined, worker.cookie)
    expect((await app.request(itemUrl, { headers })).status).toBe(401)
  })
  it('protects administrator operations and synchronizes colleagues without granting Workplace roles', async () => {
    await db.update(users).set({ globalRole: 'admin' }).where(eq(users.feishuOpenId, names.lead))
    const admin = await login(names.lead)
    const member = await login(names.worker)
    const adminBase = '/api/v1/admin'
    await call(adminBase + '/users', 'GET', undefined, member.cookie, 403)
    await call(adminBase + '/users/' + admin.id, 'PATCH', { globalRole: 'member' }, admin.cookie, 400)
    const { data: token } = await call('/api/v1/tokens', 'POST', { name: 'admin', scopes: ['work_items:read'] }, admin.cookie, 201)
    const headers = { Authorization: 'Bearer ' + token.token, Cookie: admin.cookie }
    expect((await app.request(adminBase + '/users', { headers })).status).toBe(403)

    const person = {
      name: '预同步同事', openId: prefix + '-workplace', unionId: prefix + '-union',
      active: true, departments: ['研发中心'], avatarUrl: null,
    }
    const directoryApp = createApp(db, clock, {
      ...config, feishuAppId: 'flow-app', directory: memoryDirectory({
        appId: 'workplace-app', people: [person, { ...person, openId: prefix + '-unknown', unionId: null }],
      }),
    })
    for (let attempt = 0; attempt < 2; attempt++) {
      const res = await directoryApp.request(adminBase + '/users/sync-workplace', {
        method: 'POST', headers: { Cookie: admin.cookie },
      })
      expect(res.status).toBe(200)
      expect((await res.json()).data).toEqual({ synced: 1, skippedWithoutUnionId: 1, skippedInactive: 0 })
    }
    const { data: matches } = await call(adminBase + '/users?q=研发&globalRole=member&isActive=true', 'GET', undefined, admin.cookie)
    expect(matches).toMatchObject([{ name: person.name, hasLoggedIn: false, departments: ['研发中心'] }])
    const synced = matches[0]
    const { data: project } = await call('/api/v1/projects', 'POST', {
      key: ('A' + crypto.randomUUID().slice(0, 7)).toUpperCase(), name: 'Administration',
    }, admin.cookie, 201)
    const projectPath = '/api/v1/projects/' + project.key
    await call(projectPath + '/members', 'POST', { userId: synced.id }, admin.cookie)
    const { data: item } = await call(projectPath + '/items', 'POST', {
      type: 'task', title: '首次登录前指派', assigneeId: synced.id,
    }, admin.cookie, 201)
    await db.insert(notificationOutbox).values({
      recipientUserId: synced.id, eventType: 'test-assignment', idempotencyKey: prefix + '-directory-assignment',
      payload: { itemKey: item.itemKey, title: item.title, body: '', url: 'https://example.invalid' },
      nextRetryAt: clock.now(),
    }).onConflictDoNothing()
    const { notifier, messages } = memoryNotifier()
    await deliverOutbox(db, clock, notifier)
    const notices = await db.select().from(notificationOutbox).where(eq(notificationOutbox.recipientUserId, synced.id))
    expect(notices.length).toBeGreaterThan(0)
    expect(notices.every((notice) => notice.status === 'needs_review')).toBe(true)
    expect([...messages.values()].some((message) => message.openId === person.openId)).toBe(false)
    const flowOpenId = prefix + '-flow'
    const signedIn = await loginWithIdentity(db, { name: person.name, openId: flowOpenId, unionId: person.unionId },
      new Set(), clock.now())
    expect(signedIn).toMatchObject({ id: synced.id, feishuOpenId: flowOpenId })
    const withoutUnion = await loginWithIdentity(db, { name: person.name, openId: flowOpenId, unionId: '' },
      new Set(), clock.now())
    expect(withoutUnion.feishuUnionId).toBe(person.unionId)
    const { data: active } = await call(adminBase + '/users?q=研发', 'GET', undefined, admin.cookie)
    expect(active).toMatchObject([{ id: synced.id, hasLoggedIn: true }])
    const { data: overview } = await call(adminBase + '/projects', 'GET', undefined, admin.cookie)
    expect(overview).toContainEqual(expect.objectContaining({
      id: project.id, owner: { id: admin.id, name: admin.name }, memberCount: 2, gitlabConnected: false,
    }))

    const { data: memberToken } = await call('/api/v1/tokens', 'POST',
      { name: 'member', scopes: ['work_items:read'] }, member.cookie, 201)
    await call(adminBase + '/users/' + member.id, 'PATCH', { isActive: false }, admin.cookie)
    await call(adminBase + '/users/' + member.id, 'PATCH', { isActive: true }, admin.cookie)
    await call('/api/v1/me', 'GET', undefined, member.cookie, 401)
    expect((await app.request('/api/v1/me', { headers: { Authorization: 'Bearer ' + memberToken.token } })).status).toBe(401)

    await call(adminBase + '/users/' + member.id, 'PATCH', { globalRole: 'admin' }, admin.cookie)
    const secondAdmin = await login(names.worker)
    const demotions = await Promise.all([
      app.request(adminBase + '/users/' + admin.id, {
        method: 'PATCH', headers: { Cookie: admin.cookie, 'Content-Type': 'application/json' },
        body: JSON.stringify({ globalRole: 'member' }),
      }),
      app.request(adminBase + '/users/' + secondAdmin.id, {
        method: 'PATCH', headers: { Cookie: secondAdmin.cookie, 'Content-Type': 'application/json' },
        body: JSON.stringify({ isActive: false }),
      }),
    ])
    expect(demotions.map((response) => response.status).sort()).toEqual([200, 400])
  })

})
