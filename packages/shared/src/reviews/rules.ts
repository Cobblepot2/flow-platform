export type ReviewMode = 'single' | 'two_stage'
export type ReviewStage = 'assigner' | 'requester'

export interface ReviewRouting {
  mode: ReviewMode
  submitterId: string
  reviewerId: string | null
  assignerId: string | null
  requesterId: string | null
}

export function resolveInitialReviewStage(route: ReviewRouting) {
  if (route.mode === 'single') {
    const reviewer = route.reviewerId ?? route.assignerId
    if (reviewer && reviewer !== route.submitterId) {
      return { stage: 'assigner', reviewerId: reviewer } as const
    }
  } else if (route.assignerId && route.assignerId !== route.submitterId
    && (!route.requesterId || route.requesterId !== route.submitterId)) {
    return { stage: 'assigner', reviewerId: route.assignerId } as const
  }
  if (route.requesterId && route.requesterId !== route.submitterId) {
    return { stage: 'requester', reviewerId: route.requesterId } as const
  }
  return null
}

export function completionReviewRecipient(route: ReviewRouting, stage: ReviewStage) {
  if (stage === 'requester') return route.requesterId
  return route.mode === 'single' ? (route.reviewerId ?? route.assignerId) : route.assignerId
}

export function decideCompletionReview(route: ReviewRouting, stage: ReviewStage, decision: 'pass' | 'reject') {
  if (decision === 'pass') {
    if (stage === 'assigner' && route.mode === 'two_stage' && route.requesterId) {
      return { status: 'pending_review', stage: 'requester', recipient: route.requesterId } as const
    }
    return { status: 'done', stage: null, recipient: null } as const
  }
  if (stage === 'requester' && route.mode === 'two_stage' &&
      resolveInitialReviewStage(route)?.stage === 'assigner') {
    return { status: 'pending_review', stage: 'assigner', recipient: route.assignerId } as const
  }
  return { status: 'in_progress', stage: null, recipient: route.submitterId } as const
}

export const storyDecisionStatus = { pass: 'approved', reject: 'closed', clarify: 'draft' } as const
