import type { ItemStatus, ItemType, ReviewMode, priorities, severities } from '@maxout/shared'

export type GlobalRole = 'admin' | 'member' | 'viewer'
export type ProjectRole = 'maintainer' | 'member' | 'viewer'
export type Priority = typeof priorities[number]
export type Severity = typeof severities[number]
export type DueStatus = 'none' | 'overdue' | 'due_soon'
export type IterationStatus = 'planned' | 'active' | 'closed'

export interface PublicUser {
  id: string
  feishuOpenId: string | null
  name: string
  email: string | null
  avatarUrl: string | null
  globalRole: GlobalRole
  isActive: boolean
}

export interface UserBrief {
  id: string
  name: string
  avatarUrl: string | null
}

export interface Project {
  id: string
  key: string
  name: string
  description: string
  ownerId: string
  archivedAt: string | null
  createdAt: string
  updatedAt: string
  gitlabProjectId: number | null
  gitlabRepoPath: string | null
  gitlabDefaultBranch: string
  autoReviewOnMrMerge: boolean
}

export interface GitlabBindingResult extends Project {
  webhookSecret: string
  webhookPath: string
}

export interface ProjectMember {
  userId: string
  name: string
  email: string | null
  avatarUrl: string | null
  role: ProjectRole
  joinedAt: string
}

export interface Iteration {
  id: string
  projectId: string
  name: string
  goal: string
  status: IterationStatus
  startDate: string | null
  endDate: string | null
  createdAt: string
  updatedAt: string
}

export interface GitlabLink {
  id: string
  workItemId: string
  projectId: string
  linkType: 'mr' | 'commit' | 'pipeline'
  externalId: string
  title: string
  url: string
  status: string
  sourceBranch: string | null
  targetBranch: string | null
  authorName: string | null
  updatedAt: string
}

export interface WorkItemSummary {
  id: string
  projectId: string
  seq: number
  type: ItemType
  title: string
  priority: Priority
  status: ItemStatus
  iterationId: string | null
  parentStoryId: string | null
  creatorId: string
  assigneeId: string | null
  reviewerId: string | null
  reviewMode: ReviewMode
  reviewStage: 'assigner' | 'requester' | null
  assignerId: string | null
  estimateDays: number
  plannedStartDate: string | null
  deadline: string | null
  startedAt: string | null
  completedAt: string | null
  severity: Severity | null
  environment: string | null
  version: number
  createdAt: string
  updatedAt: string
  projectKey: string
  itemKey: string
  parentStoryKey: string | null
  creator: UserBrief | null
  assignee: UserBrief | null
  reviewer: UserBrief | null
  cycleDays: number | null
  dueStatus: DueStatus
  gitlabSummary: {
    commitCount: number
    latestMr: GitlabLink | null
    latestPipeline: GitlabLink | null
  }
}

export interface WorkItemReview {
  id: string
  workItemId: string
  kind: 'story_review' | 'completion_review'
  stage: 'story' | 'assigner' | 'requester'
  actorId: string
  decision: 'submitted' | 'pass' | 'reject' | 'clarify'
  comment: string
  workItemVersion: number
  createdAt: string
  actor: UserBrief
}

export interface WorkItemActivity {
  id: string
  workItemId: string
  actorId: string | null
  kind: 'progress_note' | 'status_change' | 'comment' | 'gitlab_commit' | 'gitlab_mr' | 'gitlab_pipeline' | 'review'
  content: string
  meta: Record<string, unknown>
  createdAt: string
  actor: UserBrief | null
}

export interface CompletionSubmission {
  createdAt: string
  submittedById: string
  workItemVersion: number
  source: 'manual' | 'gitlab'
}

export interface WorkItemDetail extends WorkItemSummary {
  description: string
  completionNote: string
  completionSubmission: CompletionSubmission | null
  parentStory: { id: string; itemKey: string; title: string } | null
  childItems: Array<{
    id: string
    seq: number
    type: ItemType
    title: string
    status: ItemStatus
    itemKey: string
  }>
  reviews: WorkItemReview[]
  activities: WorkItemActivity[]
  gitlabLinks: GitlabLink[]
  availableActions: string[]
}

export interface DashboardNotification {
  id: string
  payload: {
    itemKey: string
    title: string
    body: string
    url: string
  }
  createdAt: string
}

export interface DashboardData {
  todayDate: string
  counts: {
    todo: number
    storyReview: number
    completionReview: number
    dueWarning: number
  }
  todoItems: WorkItemSummary[]
  storyReviewItems: WorkItemSummary[]
  completionReviewItems: WorkItemSummary[]
  dueWarningItems: WorkItemSummary[]
  recentNotifications: DashboardNotification[]
}

export interface ApiTokenItem {
  id: string
  name: string
  scopes: string[]
  createdAt: string
  lastUsedAt: string | null
  expiresAt: string | null
  revokedAt: string | null
}

export interface CreatedApiToken extends ApiTokenItem {
  token: string
}

export interface AdminUser {
  id: string
  name: string
  email: string | null
  avatarUrl: string | null
  departments: string[]
  globalRole: GlobalRole
  isActive: boolean
  hasLoggedIn: boolean
  workplaceSyncedAt: string | null
}

export interface AdminProjectSummary {
  id: string
  key: string
  name: string
  owner: { id: string; name: string }
  memberCount: number
  gitlabRepoPath: string | null
  gitlabConnected: boolean
  archivedAt: string | null
}

export interface SyncWorkplaceResult {
  synced: number
  skippedWithoutUnionId: number
  skippedInactive: number
}
