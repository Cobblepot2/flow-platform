import { z } from 'zod'
import { itemStatuses, itemTypes } from './registry.js'

export const projectKey = z.string().trim().toUpperCase().regex(/^[A-Z][A-Z0-9]{1,7}$/)
export const itemKey = z.string().trim().toUpperCase().regex(/^[A-Z][A-Z0-9]{1,7}-[1-9][0-9]{0,9}$/)
export const uuid = z.uuid()
export const calendarDate = z.iso.date()
export const estimateDays = z.int().min(0).max(2147483647)
export const version = z.int().min(1).max(2147483647)
export const priorities = ['urgent', 'high', 'medium', 'low'] as const
export const defaultWorkItemPriority = 'urgent'
export const reviewModes = ['single', 'two_stage'] as const
export const severities = ['blocker', 'major', 'minor', 'trivial'] as const
export const visibleNote = z.string().trim().max(10000).refine(
  (value) => value.replace(/<[^>]*>|&(?:nbsp|#160|#x0*a0|#32|#x0*20);/gi, '').replace(/[\s\u200B-\u200D\uFEFF]/gu, '').length > 0,
  '请输入有效内容',
)

const editable = z.object({
  title: z.string().trim().min(1).max(200),
  description: z.string().max(30000),
  priority: z.enum(priorities),
  iterationId: uuid.nullable(),
  parentStoryId: uuid.nullable(),
  assigneeId: uuid.nullable(),
  reviewerId: uuid.nullable(),
  reviewMode: z.enum(reviewModes),
  estimateDays,
  plannedStartDate: calendarDate.nullable(),
  deadline: calendarDate.nullable(),
  severity: z.enum(severities).nullable(),
  environment: z.string().trim().max(500).nullable(),
})

const creationFields = editable.omit({
  parentStoryId: true, severity: true, environment: true, plannedStartDate: true,
}).partial({ description: true, priority: true, iterationId: true, assigneeId: true,
  reviewerId: true, reviewMode: true, estimateDays: true, deadline: true })
  .extend({ plannedStartDate: calendarDate.optional() })

export const createWorkItem = z.discriminatedUnion('type', [
  creationFields.extend({ type: z.literal('story'), reviewMode: z.literal('single').optional() }).strict(),
  creationFields.extend({ type: z.literal('task'), parentStoryId: uuid.nullable().optional() }).strict(),
  creationFields.extend({
    type: z.literal('bug'), parentStoryId: uuid.nullable().optional(),
    severity: editable.shape.severity.optional(), environment: editable.shape.environment.optional(),
  }).strict(),
])
export type NewWorkItem = z.infer<typeof createWorkItem>
export const patchWorkItem = editable.partial().extend({ expectedVersion: version }).strict()
export const itemFilters = z.object({
  type: z.enum(itemTypes).optional(), status: z.enum(itemStatuses).optional(),
  iterationId: uuid.optional(), assigneeId: uuid.optional(),
  q: z.string().trim().max(200).optional(),
})
export const progressInput = z.strictObject({ content: visibleNote })
export const completionInput = z.strictObject({ completionNote: visibleNote, expectedVersion: version })
export const storySubmitInput = z.strictObject({ reviewerId: uuid.optional(), expectedVersion: version })
export const startInput = z.strictObject({ expectedVersion: version.optional() })
export const transitionInput = z.strictObject({
  status: z.enum(['in_progress', 'paused', 'done', 'closed', 'canceled', 'draft', 'todo']),
  expectedVersion: version,
})
export const storyDecisionInput = z.discriminatedUnion('decision', [
  z.strictObject({ decision: z.literal('pass'), comment: z.string().trim().max(10000).optional(), expectedVersion: version }),
  z.strictObject({ decision: z.enum(['reject', 'clarify']), comment: visibleNote, expectedVersion: version }),
])
export const completionDecisionInput = z.strictObject({
  decision: z.enum(['pass', 'reject']), comment: visibleNote, expectedVersion: version,
})
