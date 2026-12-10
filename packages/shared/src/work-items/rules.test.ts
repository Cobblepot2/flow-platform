import { describe, expect, it } from 'vitest'
import { canTransition } from './registry.js'
import { computeNaturalCycleDays, dueStatus, fridayOnOrAfter } from './rules.js'
import { completionInput, createWorkItem, progressInput } from './schema.js'
import { resolveInitialReviewStage, decideCompletionReview } from '../reviews/rules.js'

describe('work item rules', () => {
  it('finds this Friday on weekdays and next Friday on weekends', () => {
    for (const input of ['2026-12-28', '2026-12-31', '2027-01-01']) {
      expect(fridayOnOrAfter(input)).toBe('2027-01-01')
    }
    for (const input of ['2027-01-02', '2027-01-03']) {
      expect(fridayOnOrAfter(input)).toBe('2027-01-08')
    }
    expect(fridayOnOrAfter('2024-02-29')).toBe('2024-03-01')
    expect(fridayOnOrAfter('2026-02-30')).toBeNull()
    expect(fridayOnOrAfter('')).toBeNull()
  })

  it('uses Shanghai calendar boundaries including weekends', () => {
    const start = new Date('2026-12-11T15:59:00Z')
    expect(computeNaturalCycleDays(start, new Date('2026-12-11T16:01:00Z'))).toBe(1)
    expect(computeNaturalCycleDays(start, start)).toBe(0)
    expect(computeNaturalCycleDays(start, new Date('2026-12-13T16:01:00Z'))).toBe(3)
    expect(dueStatus('2026-12-12', '2026-12-11', 'todo')).toBe('due_soon')
    expect(dueStatus('2026-12-10', '2026-12-11', 'done')).toBe('none')
  })

  it('rejects mixed fields, fractional estimates, and blank notes', () => {
    expect(createWorkItem.safeParse({ type: 'task', title: 'T', estimateDays: 0 }).success).toBe(true)
    expect(createWorkItem.safeParse({ type: 'task', title: 'T', estimateDays: 1.5 }).success).toBe(false)
    expect(createWorkItem.safeParse({ type: 'story', title: 'T', severity: 'major' }).success).toBe(false)
    expect(progressInput.safeParse({ content: '<p>&nbsp;</p>' }).success).toBe(false)
    expect(completionInput.safeParse({ completionNote: ' ', expectedVersion: 1 }).success).toBe(false)
    expect(canTransition('story', 'draft', 'done')).toBe(false)
  })

  it('routes self-assignment and preserves two explicit approvals for the same reviewer', () => {
    const route = {
      mode: 'two_stage' as const, submitterId: 'worker', reviewerId: null,
      assignerId: 'lead', requesterId: 'lead',
    }
    expect(resolveInitialReviewStage(route)).toEqual({ stage: 'assigner', reviewerId: 'lead' })
    expect(resolveInitialReviewStage({ ...route, assignerId: 'worker' })).toEqual({ stage: 'requester', reviewerId: 'lead' })
    expect(resolveInitialReviewStage({ ...route, mode: 'single', reviewerId: 'worker', requesterId: null })).toBeNull()
    expect(decideCompletionReview(route, 'assigner', 'pass').stage).toBe('requester')
    expect(decideCompletionReview(route, 'requester', 'reject').stage).toBe('assigner')
    expect(decideCompletionReview(route, 'requester', 'pass').status).toBe('done')
  })
})
