import type { ItemStatus, ItemType, ReviewMode } from '@maxout/shared'
import type {
  AdminProjectSummary, AdminUser, ApiTokenItem, CreatedApiToken, DashboardData,
  GitlabBindingResult, GlobalRole, Iteration, IterationStatus, Priority, Project,
  ProjectMember, ProjectRole, PublicUser, Severity, SyncWorkplaceResult, WorkItemDetail,
  WorkItemSummary,
} from './types'

export class ApiClientError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly fieldErrors?: Record<string, string>,
  ) {
    super(message)
  }
}

interface Envelope<T> {
  ok: boolean
  data?: T
  error?: { code?: string; message?: string; fieldErrors?: Record<string, string> }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const headers = new Headers(init?.headers)
  if (init?.body !== undefined && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json')
  }
  const response = await fetch(path, { credentials: 'same-origin', ...init, headers })
  const payload = await response.json().catch(() => null) as Envelope<T> | null
  if (!response.ok || !payload?.ok || payload.data === undefined) {
    throw new ApiClientError(
      response.status,
      payload?.error?.code ?? 'INTERNAL_ERROR',
      payload?.error?.message ?? `请求失败 (${response.status})`,
      payload?.error?.fieldErrors,
    )
  }
  return payload.data
}

function qs(params: Record<string, string | boolean | undefined>): string {
  const sp = new URLSearchParams()
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== '') sp.set(k, String(v))
  }
  const raw = sp.toString()
  return raw ? `?${raw}` : ''
}

export const getMe = () => request<PublicUser>('/api/v1/me')
export const devLogin = (input: { email: string } | { openId: string }) =>
  request<PublicUser>('/api/auth/dev-login', { method: 'POST', body: JSON.stringify(input) })
export const logout = () => request<{ loggedOut: boolean }>('/api/auth/logout', { method: 'POST' })

export const getDashboard = () => request<DashboardData>('/api/v1/my/dashboard')

export const listProjects = () => request<Project[]>('/api/v1/projects')
export const createProject = (input: { key: string; name: string; description?: string }) =>
  request<Project>('/api/v1/projects', { method: 'POST', body: JSON.stringify(input) })
export const patchProject = (key: string, input: { name?: string; description?: string }) =>
  request<Project>(`/api/v1/projects/${encodeURIComponent(key)}`, {
    method: 'PATCH',
    body: JSON.stringify(input),
  })

export const listMembers = (key: string) =>
  request<ProjectMember[]>(`/api/v1/projects/${encodeURIComponent(key)}/members`)
export const upsertMember = (key: string, input: { userId: string; role: ProjectRole }) =>
  request<{ projectId: string; userId: string; role: ProjectRole; joinedAt: string }>(
    `/api/v1/projects/${encodeURIComponent(key)}/members`,
    { method: 'POST', body: JSON.stringify(input) },
  )
export const removeMember = (key: string, userId: string) =>
  request<{ userId: string }>(
    `/api/v1/projects/${encodeURIComponent(key)}/members/${encodeURIComponent(userId)}`,
    { method: 'DELETE' },
  )

export const bindGitlab = (
  key: string,
  input: {
    gitlabProjectId?: number | null
    gitlabRepoPath?: string | null
    gitlabDefaultBranch?: string
    autoReviewOnMrMerge?: boolean
  },
) =>
  request<GitlabBindingResult>(`/api/v1/projects/${encodeURIComponent(key)}/gitlab`, {
    method: 'PUT',
    body: JSON.stringify(input),
  })

export const listIterations = (key: string) =>
  request<Iteration[]>(`/api/v1/projects/${encodeURIComponent(key)}/iterations`)
export const createIteration = (
  key: string,
  input: { name: string; goal?: string; status?: IterationStatus; startDate?: string | null; endDate?: string | null },
) =>
  request<Iteration>(`/api/v1/projects/${encodeURIComponent(key)}/iterations`, {
    method: 'POST',
    body: JSON.stringify(input),
  })
export const patchIteration = (
  id: string,
  input: { name?: string; goal?: string; status?: IterationStatus; startDate?: string | null; endDate?: string | null },
) =>
  request<Iteration>(`/api/v1/iterations/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: JSON.stringify(input),
  })

export const listProjectItems = (
  key: string,
  filters?: { type?: ItemType; status?: ItemStatus; iterationId?: string; assigneeId?: string; q?: string },
) =>
  request<WorkItemSummary[]>(
    `/api/v1/projects/${encodeURIComponent(key)}/items${qs({
      type: filters?.type,
      status: filters?.status,
      iterationId: filters?.iterationId,
      assigneeId: filters?.assigneeId,
      q: filters?.q,
    })}`,
  )

export interface CreateItemPayload {
  type: ItemType
  title: string
  description?: string
  priority?: Priority
  iterationId?: string | null
  parentStoryId?: string | null
  assigneeId?: string | null
  reviewerId?: string | null
  reviewMode?: ReviewMode
  estimateDays?: number
  plannedStartDate?: string
  deadline?: string | null
  severity?: Severity | null
  environment?: string | null
}

export const createWorkItem = (projectKey: string, input: CreateItemPayload) =>
  request<WorkItemSummary>(`/api/v1/projects/${encodeURIComponent(projectKey)}/items`, {
    method: 'POST',
    body: JSON.stringify(input),
  })

export const getWorkItem = (itemKey: string) =>
  request<WorkItemDetail>(`/api/v1/items/${encodeURIComponent(itemKey)}`)

export const patchWorkItem = (
  itemKey: string,
  input: Partial<Omit<CreateItemPayload, 'type' | 'plannedStartDate'>> & {
    plannedStartDate?: string | null
    expectedVersion: number
  },
) =>
  request<WorkItemSummary>(`/api/v1/items/${encodeURIComponent(itemKey)}`, {
    method: 'PATCH',
    body: JSON.stringify(input),
  })

export const startWorkItem = (itemKey: string, expectedVersion?: number) =>
  request<WorkItemSummary>(`/api/v1/items/${encodeURIComponent(itemKey)}/start`, {
    method: 'POST',
    body: JSON.stringify(expectedVersion !== undefined ? { expectedVersion } : {}),
  })

export const transitionWorkItem = (itemKey: string, status: ItemStatus, expectedVersion: number) =>
  request<WorkItemSummary>(`/api/v1/items/${encodeURIComponent(itemKey)}/transition`, {
    method: 'POST',
    body: JSON.stringify({ status, expectedVersion }),
  })

export const recordProgress = (itemKey: string, content: string) =>
  request<{ itemKey: string; version: number }>(`/api/v1/items/${encodeURIComponent(itemKey)}/progress`, {
    method: 'POST',
    body: JSON.stringify({ content }),
  })

export const submitStoryReview = (itemKey: string, input: { reviewerId?: string; expectedVersion: number }) =>
  request<WorkItemSummary>(`/api/v1/items/${encodeURIComponent(itemKey)}/story-review/submit`, {
    method: 'POST',
    body: JSON.stringify(input),
  })

export const decideStoryReview = (
  itemKey: string,
  input: { decision: 'pass' | 'reject' | 'clarify'; comment?: string; expectedVersion: number },
) =>
  request<WorkItemSummary>(`/api/v1/items/${encodeURIComponent(itemKey)}/story-review/decide`, {
    method: 'POST',
    body: JSON.stringify(input),
  })

export const submitCompletion = (itemKey: string, input: { completionNote: string; expectedVersion: number }) =>
  request<WorkItemSummary>(`/api/v1/items/${encodeURIComponent(itemKey)}/completion/submit`, {
    method: 'POST',
    body: JSON.stringify(input),
  })

export const decideCompletion = (
  itemKey: string,
  input: { decision: 'pass' | 'reject'; comment: string; expectedVersion: number },
) =>
  request<WorkItemSummary>(`/api/v1/items/${encodeURIComponent(itemKey)}/completion/decide`, {
    method: 'POST',
    body: JSON.stringify(input),
  })

export const listTokens = () => request<ApiTokenItem[]>('/api/v1/tokens')
export const createToken = (input: { name: string; scopes: Array<'work_items:read' | 'work_items:write'>; expiresAt?: string | null }) =>
  request<CreatedApiToken>('/api/v1/tokens', { method: 'POST', body: JSON.stringify(input) })
export const revokeToken = (id: string) =>
  request<ApiTokenItem>(`/api/v1/tokens/${encodeURIComponent(id)}`, { method: 'DELETE' })

/* Issue #2 Admin APIs */
export const listAdminUsers = (filters?: { q?: string; globalRole?: GlobalRole; isActive?: boolean }) =>
  request<AdminUser[]>(
    `/api/v1/admin/users${qs({
      q: filters?.q,
      globalRole: filters?.globalRole,
      isActive: filters?.isActive,
    })}`,
  )

export const patchAdminUser = (id: string, input: { globalRole?: GlobalRole; isActive?: boolean }) =>
  request<AdminUser>(`/api/v1/admin/users/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: JSON.stringify(input),
  })

export const syncWorkplaceUsers = () =>
  request<SyncWorkplaceResult>('/api/v1/admin/users/sync-workplace', { method: 'POST', body: '{}' })

export const listAdminProjects = () => request<AdminProjectSummary[]>('/api/v1/admin/projects')
