import { Hono } from 'hono'
import { projectKey, uuid } from '@maxout/shared'
import type { Database } from '../../db/client.js'
import type { ApiEnv } from '../../http.js'
import { body, ok, parse } from '../../http.js'
import type { Clock } from '../../ports/clock.js'
import {
  changeMember, createIteration, createProject, iterationInput, iterationPatch, listIterations, listMembers,
  listProjects, memberInput, patchIteration, patchProject, projectInput, projectPatch,
} from './service.js'

export function projectRoutes(db: Database, clock: Clock) {
  const app = new Hono<ApiEnv>()
  app.get('/projects', async (c) => ok(c, await listProjects(db, c.get('actor'))))
  app.post('/projects', async (c) => ok(c, await createProject(db, c.get('actor'), await body(c, projectInput)), 201))
  app.patch('/projects/:key', async (c) => ok(c, await patchProject(db, c.get('actor'),
    parse(projectKey, c.req.param('key')), await body(c, projectPatch), clock.now())))
  app.get('/projects/:key/members', async (c) => ok(c, await listMembers(db, c.get('actor'), parse(projectKey, c.req.param('key')))))
  app.post('/projects/:key/members', async (c) => {
    const input = await body(c, memberInput)
    return ok(c, await changeMember(db, c.get('actor'), parse(projectKey, c.req.param('key')), input.userId, input.role))
  })
  app.delete('/projects/:key/members/:userId', async (c) => ok(c, await changeMember(db, c.get('actor'),
    parse(projectKey, c.req.param('key')), parse(uuid, c.req.param('userId')))))
  app.get('/projects/:key/iterations', async (c) => ok(c, await listIterations(db, c.get('actor'), parse(projectKey, c.req.param('key')))))
  app.post('/projects/:key/iterations', async (c) => ok(c, await createIteration(db, c.get('actor'),
    parse(projectKey, c.req.param('key')), await body(c, iterationInput)), 201))
  app.patch('/iterations/:id', async (c) => ok(c, await patchIteration(db, c.get('actor'),
    parse(uuid, c.req.param('id')), await body(c, iterationPatch), clock.now())))
  return app
}
