import { sql } from 'drizzle-orm'
import {
  pgTable, pgEnum, uuid, text, timestamp, date, integer, boolean, jsonb,
  primaryKey, unique, index, check,
} from 'drizzle-orm/pg-core'
import type { AnyPgColumn } from 'drizzle-orm/pg-core'
import { defaultWorkItemPriority, itemTypes, itemStatuses, priorities, reviewModes, severities } from '@maxout/shared'
import type { NoticeMessage } from '../ports/notifier.js'

const instant = (name: string) => timestamp(name, { withTimezone: true })
const createdAt = () => instant('created_at').notNull().defaultNow()
const updatedAt = () => instant('updated_at').notNull().defaultNow()

export const globalRole = pgEnum('global_role', ['admin', 'member', 'viewer'])
export const projectRole = pgEnum('project_role', ['maintainer', 'member', 'viewer'])
export const iterationStatus = pgEnum('iteration_status', ['planned', 'active', 'closed'])
export const itemType = pgEnum('item_type', itemTypes)
export const itemStatus = pgEnum('item_status', itemStatuses)
export const priority = pgEnum('priority', priorities)
export const reviewMode = pgEnum('review_mode', reviewModes)
export const reviewStage = pgEnum('review_stage', ['assigner', 'requester'])
export const severity = pgEnum('severity', severities)
export const reviewKind = pgEnum('review_kind', ['story_review', 'completion_review'])
export const reviewRecordStage = pgEnum('review_record_stage', ['story', 'assigner', 'requester'])
export const reviewDecision = pgEnum('review_decision', ['submitted', 'pass', 'reject', 'clarify'])
export const activityKind = pgEnum('activity_kind', [
  'progress_note', 'status_change', 'comment', 'gitlab_commit', 'gitlab_mr', 'gitlab_pipeline', 'review',
])
export const gitlabLinkType = pgEnum('gitlab_link_type', ['mr', 'commit', 'pipeline'])
export const outboxStatus = pgEnum('outbox_status', ['pending', 'sent', 'failed', 'needs_review'])

export const users = pgTable('users', {
  id: uuid('id').primaryKey().defaultRandom(),
  feishuOpenId: text('feishu_open_id').unique(),
  feishuUnionId: text('feishu_union_id').unique(),
  firstLoginAt: instant('first_login_at'),
  departments: jsonb('departments').$type<string[]>().notNull().default([]),
  workplaceSyncedAt: instant('workplace_synced_at'),
  name: text('name').notNull(),
  email: text('email'),
  avatarUrl: text('avatar_url'),
  globalRole: globalRole('global_role').notNull().default('member'),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
})

export const sessions = pgTable('sessions', {
  id: text('id').primaryKey(),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  expiresAt: instant('expires_at').notNull(),
  createdAt: createdAt(),
}, (t) => [index('sessions_expires_idx').on(t.expiresAt)])

export const apiTokens = pgTable('api_tokens', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  tokenHash: text('token_hash').notNull().unique(),
  scopes: jsonb('scopes').$type<string[]>().notNull(),
  lastUsedAt: instant('last_used_at'),
  revokedAt: instant('revoked_at'),
  expiresAt: instant('expires_at'),
  createdAt: createdAt(),
})

export const projects = pgTable('projects', {
  id: uuid('id').primaryKey().defaultRandom(),
  key: text('key').notNull().unique(),
  name: text('name').notNull(),
  description: text('description').notNull().default(''),
  ownerId: uuid('owner_id').notNull().references(() => users.id),
  nextSeq: integer('next_seq').notNull().default(1),
  gitlabProjectId: integer('gitlab_project_id'),
  gitlabRepoPath: text('gitlab_repo_path'),
  gitlabDefaultBranch: text('gitlab_default_branch').notNull().default('main'),
  gitlabWebhookSecretHash: text('gitlab_webhook_secret_hash'),
  autoReviewOnMrMerge: boolean('auto_review_on_mr_merge').notNull().default(true),
  archivedAt: instant('archived_at'),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
}, (t) => [check('projects_valid_key', sql.raw("key ~ '^[A-Z][A-Z0-9]{1,7}$'")), check('projects_positive_seq', sql`${t.nextSeq} > 0`)])

export const projectMembers = pgTable('project_members', {
  projectId: uuid('project_id').notNull().references(() => projects.id, { onDelete: 'cascade' }),
  userId: uuid('user_id').notNull().references(() => users.id),
  role: projectRole('role').notNull().default('member'),
  joinedAt: instant('joined_at').notNull().defaultNow(),
}, (t) => [primaryKey({ columns: [t.projectId, t.userId] }), index('project_member_user_idx').on(t.userId)])

export const iterations = pgTable('iterations', {
  id: uuid('id').primaryKey().defaultRandom(),
  projectId: uuid('project_id').notNull().references(() => projects.id),
  name: text('name').notNull(),
  goal: text('goal').notNull().default(''),
  status: iterationStatus('status').notNull().default('planned'),
  startDate: date('start_date'),
  endDate: date('end_date'),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
}, (t) => [index('iteration_project_idx').on(t.projectId), check('iteration_date_order', sql`${t.startDate} <= ${t.endDate}`)])

export const workItems = pgTable('work_items', {
  id: uuid('id').primaryKey().defaultRandom(),
  projectId: uuid('project_id').notNull().references(() => projects.id),
  seq: integer('seq').notNull(),
  type: itemType('type').notNull(),
  title: text('title').notNull(),
  description: text('description').notNull().default(''),
  priority: priority('priority').notNull().default(defaultWorkItemPriority),
  status: itemStatus('status').notNull(),
  iterationId: uuid('iteration_id').references(() => iterations.id),
  parentStoryId: uuid('parent_story_id').references((): AnyPgColumn => workItems.id),
  creatorId: uuid('creator_id').notNull().references(() => users.id),
  assigneeId: uuid('assignee_id').references(() => users.id),
  reviewerId: uuid('reviewer_id').references(() => users.id),
  reviewMode: reviewMode('review_mode').notNull().default('single'),
  reviewStage: reviewStage('review_stage'),
  assignerId: uuid('assigner_id').references(() => users.id),
  estimateDays: integer('estimate_days').notNull().default(0),
  plannedStartDate: date('planned_start_date'),
  deadline: date('deadline'),
  startedAt: instant('started_at'),
  completedAt: instant('completed_at'),
  completionNote: text('completion_note').notNull().default(''),
  severity: severity('severity'),
  environment: text('environment'),
  version: integer('version').notNull().default(1),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
}, (t) => [
  unique('work_item_project_seq').on(t.projectId, t.seq),
  index('work_item_project_status_idx').on(t.projectId, t.status),
  index('work_item_parent_idx').on(t.parentStoryId),
  index('work_item_assignee_idx').on(t.assigneeId),
  check('work_item_nonnegative_estimate', sql`${t.estimateDays} >= 0`),
  check('work_item_positive_seq_ver', sql`${t.seq} > 0 and ${t.version} > 0`),
  check('work_item_story_has_no_parent', sql`${t.type} <> 'story' or ${t.parentStoryId} is null`),
  check('work_item_bug_fields', sql`${t.type} = 'bug' or (${t.severity} is null and ${t.environment} is null)`),
  check('work_item_review_stage', sql`(${t.status} = 'pending_review') = (${t.reviewStage} is not null)`),
])

export const workItemReviews = pgTable('work_item_reviews', {
  id: uuid('id').primaryKey().defaultRandom(),
  workItemId: uuid('work_item_id').notNull().references(() => workItems.id),
  kind: reviewKind('kind').notNull(),
  stage: reviewRecordStage('stage').notNull(),
  actorId: uuid('actor_id').notNull().references(() => users.id),
  decision: reviewDecision('decision').notNull(),
  comment: text('comment').notNull().default(''),
  workItemVersion: integer('work_item_version').notNull(),
  createdAt: createdAt(),
}, (t) => [unique('work_item_review_version').on(t.workItemId, t.workItemVersion)])

export const workItemActivities = pgTable('work_item_activities', {
  id: uuid('id').primaryKey().defaultRandom(),
  workItemId: uuid('work_item_id').notNull().references(() => workItems.id),
  actorId: uuid('actor_id').references(() => users.id),
  kind: activityKind('kind').notNull(),
  content: text('content').notNull(),
  meta: jsonb('meta').$type<Record<string, unknown>>().notNull().default({}),
  createdAt: createdAt(),
}, (t) => [index('work_item_activity_time_idx').on(t.workItemId, t.createdAt)])

export const gitlabLinks = pgTable('gitlab_links', {
  id: uuid('id').primaryKey().defaultRandom(),
  workItemId: uuid('work_item_id').notNull().references(() => workItems.id),
  projectId: uuid('project_id').notNull().references(() => projects.id),
  linkType: gitlabLinkType('link_type').notNull(),
  externalId: text('external_id').notNull(),
  title: text('title').notNull(),
  url: text('url').notNull(),
  status: text('status').notNull(),
  sourceBranch: text('source_branch'),
  targetBranch: text('target_branch'),
  authorName: text('author_name'),
  updatedAt: updatedAt(),
}, (t) => [unique('gitlab_link_external').on(t.workItemId, t.linkType, t.externalId)])

export const notificationOutbox = pgTable('notification_outbox', {
  id: uuid('id').primaryKey().defaultRandom(),
  recipientUserId: uuid('recipient_user_id').notNull().references(() => users.id),
  eventType: text('event_type').notNull(),
  idempotencyKey: text('idempotency_key').notNull().unique(),
  payload: jsonb('payload').$type<NoticeMessage>().notNull(),
  status: outboxStatus('status').notNull().default('pending'),
  attempts: integer('attempts').notNull().default(0),
  nextRetryAt: instant('next_retry_at').notNull(),
  firstAttemptAt: instant('first_attempt_at'),
  lastError: text('last_error'),
  feishuMessageId: text('feishu_message_id'),
  sentAt: instant('sent_at'),
  createdAt: createdAt(),
}, (t) => [
  index('outbox_ready_idx').on(t.status, t.nextRetryAt),
  index('outbox_user_time_idx').on(t.recipientUserId, t.createdAt),
])
