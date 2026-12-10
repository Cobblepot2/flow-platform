import { z } from 'zod'
import type { WebhookParser } from '../../ports/code-host.js'

const linkUrl = z.url({ protocol: /^https?$/ })
const project = z.object({
  id: z.int().positive(), path_with_namespace: z.string().optional(), web_url: linkUrl,
})
const person = z.object({ name: z.string().optional() }).optional()
const identity = z.union([z.string().min(1).max(200), z.int().positive()]).transform(String)

const eventSchema = z.discriminatedUnion('object_kind', [
  z.object({
    object_kind: z.literal('push'), project, ref: z.string(), user_name: z.string().optional(),
    commits: z.array(z.object({ id: identity, message: z.string(), title: z.string().optional(),
      url: linkUrl, author: person })).max(100),
  }),
  z.object({
    object_kind: z.literal('merge_request'), project, user: person,
    object_attributes: z.object({
      iid: z.int().positive(), title: z.string(), description: z.string().nullable().optional(),
      state: z.enum(['opened', 'merged', 'closed']), source_branch: z.string(), target_branch: z.string(),
      url: linkUrl, updated_at: z.string().optional(),
    }),
  }),
  z.object({
    object_kind: z.literal('pipeline'), project, user: person,
    merge_request: z.object({ iid: z.int().positive() }).nullish(),
    object_attributes: z.object({
      id: identity, sha: z.string(), ref: z.string(), status: z.string().min(1).max(40),
      url: linkUrl, updated_at: z.string().optional(),
    }),
  }),
])
export type GitlabEvent = z.infer<typeof eventSchema>

export const gitlabWebhookParser: WebhookParser<GitlabEvent> = {
  parse(payload) {
    const result = eventSchema.safeParse(payload)
    return result.success ? result.data : null
  },
}
