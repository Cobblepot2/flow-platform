import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { toneStyle } from '../../components/Badges'
import { CopyButton } from '../../components/CopyButton'
import { useToast } from '../../components/Toast'
import {
  ApiClientError, bindGitlab, createIteration, listAdminUsers, listIterations,
  listMembers, patchIteration, patchProject, removeMember, upsertMember,
} from '../../lib/api'
import { ITERATION_STATUS_LABEL, PROJECT_ROLE_LABEL } from '../../lib/format'
import type { IterationStatus, Project, ProjectRole, PublicUser } from '../../lib/types'

interface ProjectSettingsPageProps {
  user: PublicUser
  project: Project
}

export function ProjectSettingsPage({ user, project }: ProjectSettingsPageProps) {
  const queryClient = useQueryClient()
  const { showToast } = useToast()

  const [name, setName] = useState(project.name)
  const [description, setDescription] = useState(project.description)

  const [newUserId, setNewUserId] = useState('')
  const [newMemberRole, setNewMemberRole] = useState<ProjectRole>('member')

  const [iterName, setIterName] = useState('')
  const [iterStart, setIterStart] = useState('')
  const [iterEnd, setIterEnd] = useState('')

  const [gitlabProjectId, setGitlabProjectId] = useState(project.gitlabProjectId ? String(project.gitlabProjectId) : '')
  const [gitlabRepoPath, setGitlabRepoPath] = useState(project.gitlabRepoPath ?? '')
  const [gitlabDefaultBranch, setGitlabDefaultBranch] = useState(project.gitlabDefaultBranch || 'main')
  const [autoReviewOnMrMerge, setAutoReviewOnMrMerge] = useState(project.autoReviewOnMrMerge)
  const [webhookSecret, setWebhookSecret] = useState<string | null>(null)

  useEffect(() => {
    setName(project.name)
    setDescription(project.description)
    setGitlabProjectId(project.gitlabProjectId ? String(project.gitlabProjectId) : '')
    setGitlabRepoPath(project.gitlabRepoPath ?? '')
    setGitlabDefaultBranch(project.gitlabDefaultBranch || 'main')
    setAutoReviewOnMrMerge(project.autoReviewOnMrMerge)
    setWebhookSecret(null)
  }, [project])

  const { data: members = [] } = useQuery({
    queryKey: ['project-members', project.key],
    queryFn: () => listMembers(project.key),
  })

  const { data: iterations = [] } = useQuery({
    queryKey: ['project-iterations', project.key],
    queryFn: () => listIterations(project.key),
  })

  const { data: directoryUsers = [] } = useQuery({
    queryKey: ['admin-users-for-picker'],
    queryFn: () => listAdminUsers({ isActive: true }),
    enabled: user.globalRole === 'admin',
    retry: false,
  })

  const myMember = members.find((m) => m.userId === user.id)
  const canManage = user.globalRole === 'admin' || (user.globalRole !== 'viewer' && myMember?.role === 'maintainer')

  const memberIds = new Set(members.map((m) => m.userId))
  const availableUsers = directoryUsers.filter((u) => !memberIds.has(u.id))

  const saveProjectMut = useMutation({
    mutationFn: () => patchProject(project.key, { name: name.trim(), description }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['projects'] })
      showToast('项目信息已保存')
    },
    onError: (err) => showToast(err instanceof ApiClientError ? err.message : '保存失败', 'error'),
  })

  const addMemberMut = useMutation({
    mutationFn: () => upsertMember(project.key, { userId: newUserId.trim(), role: newMemberRole }),
    onSuccess: () => {
      setNewUserId('')
      queryClient.invalidateQueries({ queryKey: ['project-members', project.key] })
      showToast('成员权限已更新')
    },
    onError: (err) => showToast(err instanceof ApiClientError ? err.message : '操作失败', 'error'),
  })

  const removeMemberMut = useMutation({
    mutationFn: (userId: string) => removeMember(project.key, userId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['project-members', project.key] })
      showToast('已移除成员')
    },
    onError: (err) => showToast(err instanceof ApiClientError ? err.message : '移除失败', 'error'),
  })

  const createIterMut = useMutation({
    mutationFn: () => createIteration(project.key, {
      name: iterName.trim(),
      startDate: iterStart || null,
      endDate: iterEnd || null,
    }),
    onSuccess: () => {
      setIterName('')
      setIterStart('')
      setIterEnd('')
      queryClient.invalidateQueries({ queryKey: ['project-iterations', project.key] })
      showToast('迭代已创建')
    },
    onError: (err) => showToast(err instanceof ApiClientError ? err.message : '创建失败', 'error'),
  })

  const iterStatusMut = useMutation({
    mutationFn: ({ id, status }: { id: string; status: IterationStatus }) => patchIteration(id, { status }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['project-iterations', project.key] })
      showToast('迭代状态已更新')
    },
    onError: (err) => showToast(err instanceof ApiClientError ? err.message : '更新失败', 'error'),
  })

  const bindGitlabMut = useMutation({
    mutationFn: () => bindGitlab(project.key, {
      gitlabProjectId: gitlabProjectId.trim() ? Number(gitlabProjectId.trim()) : null,
      gitlabRepoPath: gitlabRepoPath.trim() || null,
      gitlabDefaultBranch: gitlabDefaultBranch.trim() || 'main',
      autoReviewOnMrMerge,
    }),
    onSuccess: (res) => {
      setWebhookSecret(res.webhookSecret)
      queryClient.invalidateQueries({ queryKey: ['projects'] })
      showToast('GitLab 绑定已保存，请复制新密钥')
    },
    onError: (err) => showToast(err instanceof ApiClientError ? err.message : '绑定失败', 'error'),
  })

  const webhookUrl = `${window.location.origin}/api/webhooks/gitlab/${project.key}`

  return (
    <section aria-labelledby="main-heading" className="space-y-6">
      <div>
        <h1 id="main-heading" tabIndex={-1} className="text-xl font-semibold tracking-tight outline-none">
          项目设置 · {project.key}
        </h1>
      </div>

      {/* General Info */}
      <form
        onSubmit={(e) => {
          e.preventDefault()
          saveProjectMut.mutate()
        }}
        className="rounded-xl border hairline bg-[var(--card)] p-4 sm:p-5 space-y-4"
      >
        <h2 className="text-sm font-semibold">基本信息</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          <div className="space-y-1.5">
            <label htmlFor="settings-name" className="block font-medium">项目名称</label>
            <input
              id="settings-name"
              type="text"
              required
              disabled={!canManage}
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border hairline bg-[var(--background)]"
            />
          </div>
          <div className="space-y-1.5">
            <label htmlFor="settings-desc" className="block font-medium">简介</label>
            <input
              id="settings-desc"
              type="text"
              disabled={!canManage}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border hairline bg-[var(--background)]"
            />
          </div>
        </div>
        {canManage && (
          <div className="flex justify-end">
            <button
              type="submit"
              disabled={saveProjectMut.isPending}
              className="px-3.5 py-2 rounded-lg bg-[var(--primary)] text-[var(--primary-foreground)] text-xs font-semibold cursor-pointer"
            >
              保存基本信息
            </button>
          </div>
        )}
      </form>

      {/* Project Members */}
      <div className="rounded-xl border hairline bg-[var(--card)] p-4 sm:p-5 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold">项目成员 ({members.length})</h2>
        </div>

        {canManage && (
          <form
            onSubmit={(e) => {
              e.preventDefault()
              if (newUserId.trim()) addMemberMut.mutate()
            }}
            className="flex flex-wrap items-center gap-2 text-xs"
          >
            {availableUsers.length > 0 ? (
              <select
                aria-label="选择同事"
                value={newUserId}
                onChange={(e) => setNewUserId(e.target.value)}
                className="flex-1 min-w-48 px-2.5 py-2 rounded-lg border hairline bg-[var(--background)]"
              >
                <option value="">选择要加入项目的同事</option>
                {availableUsers.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name}{u.departments.length ? ` (${u.departments.join('/')})` : ''}
                  </option>
                ))}
              </select>
            ) : (
              <input
                aria-label="成员用户 ID"
                type="text"
                value={newUserId}
                onChange={(e) => setNewUserId(e.target.value)}
                placeholder="输入用户 UUID"
                className="flex-1 min-w-48 px-3 py-2 rounded-lg border hairline bg-[var(--background)] font-mono"
              />
            )}
            <select
              aria-label="成员项目角色"
              value={newMemberRole}
              onChange={(e) => setNewMemberRole(e.target.value as ProjectRole)}
              className="px-2.5 py-2 rounded-lg border hairline bg-[var(--background)]"
            >
              <option value="maintainer">维护者</option>
              <option value="member">成员</option>
              <option value="viewer">只读</option>
            </select>
            <button
              type="submit"
              disabled={addMemberMut.isPending || !newUserId.trim()}
              className="px-3.5 py-2 rounded-lg bg-[var(--primary)] text-[var(--primary-foreground)] font-semibold disabled:opacity-45 cursor-pointer"
            >
              添加成员
            </button>
          </form>
        )}

        <div className="divide-y divide-[color-mix(in_oklab,var(--border)_70%,transparent)]">
          {members.map((m) => (
            <div key={m.userId} className="py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="font-medium truncate">{m.name}</span>
                {m.userId === project.ownerId && (
                  <span className="px-2 py-0.5 rounded-full" style={toneStyle('primary')}>负责人</span>
                )}
                <span className="px-2 py-0.5 rounded-full" style={toneStyle('muted')}>{PROJECT_ROLE_LABEL[m.role]}</span>
              </div>
              {canManage && m.userId !== project.ownerId && (
                <button
                  type="button"
                  disabled={removeMemberMut.isPending}
                  onClick={() => removeMemberMut.mutate(m.userId)}
                  className="text-xs text-[var(--error)] hover:underline cursor-pointer"
                >
                  移除
                </button>
              )}
            </div>
          ))}
        </div>
      </div>

      {/* Iterations */}
      <div className="rounded-xl border hairline bg-[var(--card)] p-4 sm:p-5 space-y-4">
        <h2 className="text-sm font-semibold">迭代管理 ({iterations.length})</h2>
        {canManage && (
          <form
            onSubmit={(e) => {
              e.preventDefault()
              if (iterName.trim()) createIterMut.mutate()
            }}
            className="grid grid-cols-1 sm:grid-cols-4 gap-2 text-xs"
          >
            <input
              aria-label="迭代名称"
              type="text"
              required
              value={iterName}
              onChange={(e) => setIterName(e.target.value)}
              placeholder="Sprint 名称"
              className="px-3 py-2 rounded-lg border hairline bg-[var(--background)]"
            />
            <input
              aria-label="开始日期"
              type="date"
              value={iterStart}
              onChange={(e) => setIterStart(e.target.value)}
              className="px-2.5 py-2 rounded-lg border hairline bg-[var(--background)] tabular-nums"
            />
            <input
              aria-label="结束日期"
              type="date"
              value={iterEnd}
              onChange={(e) => setIterEnd(e.target.value)}
              className="px-2.5 py-2 rounded-lg border hairline bg-[var(--background)] tabular-nums"
            />
            <button
              type="submit"
              disabled={createIterMut.isPending}
              className="px-3.5 py-2 rounded-lg border hairline font-medium hover:border-[var(--primary)] cursor-pointer"
            >
              新建迭代
            </button>
          </form>
        )}

        <div className="divide-y divide-[color-mix(in_oklab,var(--border)_70%,transparent)]">
          {iterations.map((it) => (
            <div key={it.id} className="py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div>
                <span className="font-medium">{it.name}</span>
                {(it.startDate || it.endDate) && (
                  <span className="ml-2 text-[var(--muted-foreground)] tabular-nums">
                    {it.startDate ?? '—'} ~ {it.endDate ?? '—'}
                  </span>
                )}
              </div>
              {canManage ? (
                <select
                  aria-label={`${it.name} 状态`}
                  value={it.status}
                  onChange={(e) => iterStatusMut.mutate({ id: it.id, status: e.target.value as IterationStatus })}
                  className="px-2 py-1 rounded-md border hairline bg-[var(--background)] text-xs"
                >
                  {(['planned', 'active', 'closed'] as const).map((st) => (
                    <option key={st} value={st}>{ITERATION_STATUS_LABEL[st]}</option>
                  ))}
                </select>
              ) : (
                <span className="text-[var(--muted-foreground)]">{ITERATION_STATUS_LABEL[it.status]}</span>
              )}
            </div>
          ))}
        </div>
      </div>

      {/* GitLab Binding */}
      <form
        onSubmit={(e) => {
          e.preventDefault()
          bindGitlabMut.mutate()
        }}
        className="rounded-xl border hairline bg-[var(--card)] p-4 sm:p-5 space-y-4"
      >
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-semibold">GitLab 双向联动</h2>
          <CopyButton value={webhookUrl} label="复制 Webhook 地址" />
        </div>

        <div className="rounded-lg border hairline surface-subtle px-3 py-2 text-xs font-mono truncate">
          {webhookUrl}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
          <div className="space-y-1.5">
            <label htmlFor="gl-repo" className="block font-medium">仓库路径</label>
            <input
              id="gl-repo"
              type="text"
              disabled={!canManage}
              value={gitlabRepoPath}
              onChange={(e) => setGitlabRepoPath(e.target.value)}
              placeholder="MaxoutModels2/workplace-app/repo"
              className="w-full px-3 py-2 rounded-lg border hairline bg-[var(--background)] font-mono"
            />
          </div>
          <div className="space-y-1.5">
            <label htmlFor="gl-id" className="block font-medium">GitLab Project ID</label>
            <input
              id="gl-id"
              type="number"
              min={1}
              disabled={!canManage}
              value={gitlabProjectId}
              onChange={(e) => setGitlabProjectId(e.target.value)}
              placeholder="可选"
              className="w-full px-3 py-2 rounded-lg border hairline bg-[var(--background)] tabular-nums"
            />
          </div>
          <div className="space-y-1.5">
            <label htmlFor="gl-branch" className="block font-medium">默认分支</label>
            <input
              id="gl-branch"
              type="text"
              disabled={!canManage}
              value={gitlabDefaultBranch}
              onChange={(e) => setGitlabDefaultBranch(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border hairline bg-[var(--background)] font-mono"
            />
          </div>
        </div>

        <label className="flex items-center gap-2 text-xs cursor-pointer">
          <input
            type="checkbox"
            disabled={!canManage}
            checked={autoReviewOnMrMerge}
            onChange={(e) => setAutoReviewOnMrMerge(e.target.checked)}
            className="rounded"
          />
          <span>MR 合入默认分支后自动推进工作项至待验收</span>
        </label>

        {webhookSecret && (
          <div className="rounded-lg border hairline p-3 space-y-2 text-xs" style={toneStyle('success')}>
            <div className="font-semibold">新生成的 Webhook Secret（仅展示一次）：</div>
            <div className="flex items-center justify-between gap-2">
              <code className="font-mono truncate">{webhookSecret}</code>
              <CopyButton value={webhookSecret} label="复制 Secret" />
            </div>
          </div>
        )}

        {canManage && (
          <div className="flex justify-end">
            <button
              type="submit"
              disabled={bindGitlabMut.isPending}
              className="px-3.5 py-2 rounded-lg bg-[var(--primary)] text-[var(--primary-foreground)] text-xs font-semibold cursor-pointer"
            >
              {bindGitlabMut.isPending ? '保存中…' : '保存联动并轮换 Secret'}
            </button>
          </div>
        )}
      </form>
    </section>
  )
}
