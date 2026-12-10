import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { RefreshCw, X } from 'lucide-react'
import { useMemo, useRef, useState } from 'react'
import { RolePill, toneStyle } from '../../components/Badges'
import { Dialog } from '../../components/Dialog'
import { useToast } from '../../components/Toast'
import { ApiClientError, listAdminProjects, listAdminUsers, patchAdminUser, syncWorkplaceUsers } from '../../lib/api'
import { formatDateTimeCN } from '../../lib/format'
import type { AdminUser, GlobalRole, PublicUser } from '../../lib/types'

type AdminTab = 'people' | 'projects'

export function AdminPage({ user }: { user: PublicUser }) {
  const queryClient = useQueryClient()
  const { showToast } = useToast()

  const [tab, setTab] = useState<AdminTab>('people')
  const [query, setQuery] = useState('')
  const [roleFilter, setRoleFilter] = useState<GlobalRole | 'all'>('all')
  const [editing, setEditing] = useState<AdminUser | null>(null)
  const [editRole, setEditRole] = useState<GlobalRole>('member')
  const [editActive, setEditActive] = useState(true)
  const tabRefs = useRef<Record<AdminTab, HTMLButtonElement | null>>({ people: null, projects: null })

  const { data: people = [], isLoading: peopleLoading, error: peopleError } = useQuery({
    queryKey: ['admin-users'],
    queryFn: () => listAdminUsers(),
    enabled: user.globalRole === 'admin',
    retry: false,
  })

  const { data: projects = [], isLoading: projectsLoading, error: projectsError } = useQuery({
    queryKey: ['admin-projects'],
    queryFn: listAdminProjects,
    enabled: user.globalRole === 'admin' && tab === 'projects',
    retry: false,
  })

  const syncMut = useMutation({
    mutationFn: syncWorkplaceUsers,
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ['admin-users'] })
      const extra = res.skippedWithoutUnionId > 0 ? `（跳过 ${res.skippedWithoutUnionId} 位缺少 unionId）` : ''
      showToast(`已从飞书中台同步 ${res.synced} 位同事${extra}`)
    },
    onError: (err) => showToast(err instanceof ApiClientError ? err.message : '同步失败', 'error'),
  })

  const patchMut = useMutation({
    mutationFn: () => patchAdminUser(editing!.id, { globalRole: editRole, isActive: editActive }),
    onSuccess: (updated) => {
      queryClient.invalidateQueries({ queryKey: ['admin-users'] })
      if (updated.id === user.id) queryClient.invalidateQueries({ queryKey: ['me'] })
      setEditing(null)
      showToast(`已更新 ${updated.name} 的权限`)
    },
    onError: (err) => showToast(err instanceof ApiClientError ? err.message : '保存失败', 'error'),
  })

  const filteredPeople = useMemo(() => {
    const q = query.trim().toLowerCase()
    return people.filter((p) => {
      if (roleFilter !== 'all' && p.globalRole !== roleFilter) return false
      if (!q) return true
      return p.name.toLowerCase().includes(q) ||
        (p.email ?? '').toLowerCase().includes(q) ||
        p.departments.some((d) => d.toLowerCase().includes(q))
    })
  }, [people, query, roleFilter])

  if (user.globalRole !== 'admin') {
    return (
      <section aria-labelledby="main-heading" className="rounded-xl border hairline bg-[var(--card)] p-8 text-center">
        <h1 id="main-heading" className="text-base font-semibold">无管理权限</h1>
      </section>
    )
  }

  const activeAdminCount = people.filter((p) => p.globalRole === 'admin' && p.isActive).length
  const isEditingLastAdmin = Boolean(editing && editing.globalRole === 'admin' && editing.isActive && activeAdminCount <= 1)

  const openEdit = (person: AdminUser) => {
    setEditing(person)
    setEditRole(person.globalRole)
    setEditActive(person.isActive)
  }

  const onTabKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight' || e.key === 'Home' || e.key === 'End') {
      e.preventDefault()
      const next: AdminTab = e.key === 'Home' ? 'people' : e.key === 'End' ? 'projects' : tab === 'people' ? 'projects' : 'people'
      setTab(next)
      tabRefs.current[next]?.focus()
    }
  }

  const isEndpointMissing = (err: unknown) => err instanceof ApiClientError && err.status === 404

  return (
    <section aria-labelledby="main-heading" className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 id="main-heading" tabIndex={-1} className="text-xl sm:text-2xl font-semibold tracking-tight outline-none">
          管理
        </h1>
        <button
          type="button"
          disabled={syncMut.isPending}
          onClick={() => syncMut.mutate()}
          className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg border hairline bg-[var(--card)] text-xs font-medium hover:border-[var(--primary)] cursor-pointer"
        >
          <RefreshCw size={13} aria-hidden="true" className={syncMut.isPending ? 'animate-spin' : ''} />
          <span>从中台同步同事</span>
        </button>
      </div>

      <div className="border-b hairline">
        <div role="tablist" aria-label="管理分类" className="view-tabs" onKeyDown={onTabKeyDown}>
          <button
            ref={(el) => { tabRefs.current.people = el }}
            type="button"
            role="tab"
            aria-selected={tab === 'people'}
            tabIndex={tab === 'people' ? 0 : -1}
            onClick={() => setTab('people')}
            className="view-tab cursor-pointer"
          >
            人员与权限 ({people.length})
          </button>
          <button
            ref={(el) => { tabRefs.current.projects = el }}
            type="button"
            role="tab"
            aria-selected={tab === 'projects'}
            tabIndex={tab === 'projects' ? 0 : -1}
            onClick={() => setTab('projects')}
            className="view-tab cursor-pointer"
          >
            项目概览 ({projects.length})
          </button>
        </div>
      </div>

      {tab === 'people' ? (
        isEndpointMissing(peopleError) ? (
          <div className="rounded-xl border hairline bg-[var(--card)] p-8 text-center text-sm text-[var(--muted-foreground)]">
            后端管理接口待 Issue #2 合入后启用
          </div>
        ) : peopleError ? (
          <div role="alert" className="rounded-xl border hairline bg-[var(--card)] p-6 text-sm text-[var(--error)]">
            {peopleError instanceof Error ? peopleError.message : '加载人员失败'}
          </div>
        ) : (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <label htmlFor="admin-people-search" className="visually-hidden">筛选成员</label>
                <input
                  id="admin-people-search"
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="筛选姓名或部门"
                  className="h-8 w-52 px-3 rounded-lg border hairline bg-[var(--card)] text-xs"
                />
                <div role="group" aria-label="按角色筛选" className="inline-flex items-center gap-1">
                  {(['all', 'admin', 'member', 'viewer'] as const).map((rf) => {
                    const active = roleFilter === rf
                    return (
                      <button
                        key={rf}
                        type="button"
                        aria-pressed={active}
                        onClick={() => setRoleFilter(rf)}
                        className="px-2.5 py-1 rounded-md border hairline text-xs cursor-pointer"
                        style={
                          active
                            ? {
                                borderColor: 'var(--primary)',
                                color: 'var(--primary)',
                                background: 'color-mix(in oklab, var(--primary) 10%, transparent)',
                              }
                            : { color: 'var(--muted-foreground)' }
                        }
                      >
                        {rf === 'all' ? '全部' : rf === 'admin' ? '管理员' : rf === 'member' ? '普通成员' : '只读访客'}
                      </button>
                    )
                  })}
                </div>
              </div>
              <span className="text-xs text-[var(--muted-foreground)] tabular-nums">{filteredPeople.length} 人</span>
            </div>

            <div tabIndex={0} role="region" aria-labelledby="admin-people-caption" className="admin-table-wrap scroller">
              <table className="admin-table">
                <caption id="admin-people-caption" className="visually-hidden">人员与权限列表</caption>
                <thead>
                  <tr>
                    <th scope="col">同事</th>
                    <th scope="col">中台部门</th>
                    <th scope="col">Flow 角色</th>
                    <th scope="col">状态</th>
                    <th scope="col">上次同步</th>
                    <th scope="col">操作</th>
                  </tr>
                </thead>
                <tbody>
                  {peopleLoading ? (
                    <tr><td colSpan={6} className="text-center text-xs text-[var(--muted-foreground)] py-8">加载中…</td></tr>
                  ) : filteredPeople.length === 0 ? (
                    <tr><td colSpan={6} className="text-center text-xs text-[var(--muted-foreground)] py-8">没有匹配的同事</td></tr>
                  ) : (
                    filteredPeople.map((p) => {
                      const statusLabel = !p.isActive ? '已停用' : !p.hasLoggedIn ? '待首次登录' : '已启用'
                      const statusTone = !p.isActive ? 'error' : !p.hasLoggedIn ? 'warning' : 'success'
                      return (
                        <tr key={p.id}>
                          <th scope="row">
                            <div className="flex items-center gap-2.5 min-w-0">
                              <span
                                className="w-7 h-7 rounded-full inline-flex items-center justify-center text-xs font-semibold shrink-0"
                                style={{ background: 'color-mix(in oklab, var(--primary) 14%, transparent)', color: 'var(--primary)' }}
                                aria-hidden="true"
                              >
                                {Array.from(p.name)[0] ?? '?'}
                              </span>
                              <div className="min-w-0">
                                <div className="font-medium truncate">
                                  {p.name}
                                  {p.id === user.id && <span className="text-xs font-normal text-[var(--muted-foreground)]"> · 当前</span>}
                                </div>
                              </div>
                            </div>
                          </th>
                          <td data-label="中台部门">
                            <div className="flex flex-wrap gap-1">
                              {p.departments.length > 0 ? (
                                p.departments.map((d) => (
                                  <span key={d} className="px-2 py-0.5 rounded-md border hairline text-xs text-[var(--muted-foreground)]">
                                    {d}
                                  </span>
                                ))
                              ) : (
                                <span className="text-xs text-[var(--muted-foreground)]">未分配</span>
                              )}
                            </div>
                          </td>
                          <td data-label="Flow 角色">
                            <RolePill role={p.globalRole} />
                          </td>
                          <td data-label="状态">
                            <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs whitespace-nowrap" style={toneStyle(statusTone)}>
                              {statusLabel}
                            </span>
                          </td>
                          <td data-label="上次同步" className="text-xs text-[var(--muted-foreground)] tabular-nums">
                            {formatDateTimeCN(p.workplaceSyncedAt)}
                          </td>
                          <td data-label="操作">
                            <button
                              type="button"
                              onClick={() => openEdit(p)}
                              className="px-2.5 py-1 rounded-md border hairline text-xs font-medium hover:border-[var(--primary)] cursor-pointer"
                            >
                              编辑
                            </button>
                          </td>
                        </tr>
                      )
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )
      ) : isEndpointMissing(projectsError) ? (
        <div className="rounded-xl border hairline bg-[var(--card)] p-8 text-center text-sm text-[var(--muted-foreground)]">
          后端管理接口待 Issue #2 合入后启用
        </div>
      ) : (
        <div tabIndex={0} role="region" aria-labelledby="admin-projects-caption" className="admin-table-wrap scroller">
          <table className="admin-table">
            <caption id="admin-projects-caption" className="visually-hidden">项目概览列表</caption>
            <thead>
              <tr>
                <th scope="col">项目</th>
                <th scope="col">标识</th>
                <th scope="col">负责人</th>
                <th scope="col">成员数</th>
                <th scope="col">GitLab 绑定</th>
              </tr>
            </thead>
            <tbody>
              {projectsLoading ? (
                <tr><td colSpan={5} className="text-center text-xs text-[var(--muted-foreground)] py-8">加载中…</td></tr>
              ) : projects.length === 0 ? (
                <tr><td colSpan={5} className="text-center text-xs text-[var(--muted-foreground)] py-8">暂无项目</td></tr>
              ) : (
                projects.map((proj) => (
                  <tr key={proj.id}>
                    <th scope="row">{proj.name}</th>
                    <td data-label="标识"><span className="font-mono text-xs text-[var(--muted-foreground)]">{proj.key}</span></td>
                    <td data-label="负责人">{proj.owner.name}</td>
                    <td data-label="成员数" className="tabular-nums">{proj.memberCount}</td>
                    <td data-label="GitLab 绑定">
                      <span className="inline-flex items-center gap-1.5 text-xs">
                        <span className="px-2 py-0.5 rounded-full" style={toneStyle(proj.gitlabConnected ? 'success' : 'muted')}>
                          {proj.gitlabConnected ? '已连接' : '未绑定'}
                        </span>
                        {proj.gitlabRepoPath && (
                          <span className="font-mono text-[var(--muted-foreground)] hidden sm:inline">{proj.gitlabRepoPath}</span>
                        )}
                      </span>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      <Dialog open={Boolean(editing)} onClose={() => setEditing(null)} variant="modal-card" labelledBy="member-edit-title">
        {editing && (
          <form
            onSubmit={(e) => {
              e.preventDefault()
              patchMut.mutate()
            }}
            className="p-5 sm:p-6 space-y-4"
          >
            <div className="flex items-center justify-between gap-3">
              <h1 id="member-edit-title" className="text-base font-semibold">编辑成员权限</h1>
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="w-8 h-8 inline-flex items-center justify-center rounded-lg border hairline cursor-pointer"
                aria-label="关闭权限弹窗"
              >
                <X size={15} aria-hidden="true" />
              </button>
            </div>

            <div className="rounded-xl border hairline surface-subtle p-3 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <span
                  className="w-8 h-8 rounded-full inline-flex items-center justify-center text-xs font-semibold shrink-0"
                  style={{ background: 'color-mix(in oklab, var(--primary) 14%, transparent)', color: 'var(--primary)' }}
                  aria-hidden="true"
                >
                  {Array.from(editing.name)[0] ?? '?'}
                </span>
                <div className="min-w-0">
                  <div className="text-xs font-semibold truncate">{editing.name}</div>
                  <div className="text-xs text-[var(--muted-foreground)] truncate">
                    {editing.departments.length ? editing.departments.join(' · ') : '未分配部门'}
                  </div>
                </div>
              </div>
              <span className="text-xs text-[var(--muted-foreground)]">
                {editing.hasLoggedIn ? '已登录' : '待首次登录'}
              </span>
            </div>

            <fieldset className="space-y-2 border-0 p-0 m-0">
              <legend className="text-xs font-medium text-[var(--muted-foreground)] mb-1.5">Flow 全局角色</legend>
              <div className="grid grid-cols-3 gap-2">
                {(['admin', 'member', 'viewer'] as const).map((r) => (
                  <label key={r} className="choice-card p-2.5 flex items-center gap-2 text-xs font-medium">
                    <input
                      type="radio"
                      name="globalRole"
                      value={r}
                      checked={editRole === r}
                      disabled={isEditingLastAdmin && r !== 'admin'}
                      onChange={() => setEditRole(r)}
                      className="accent-[var(--primary)]"
                    />
                    <span>{r === 'admin' ? '管理员' : r === 'member' ? '普通成员' : '只读访客'}</span>
                  </label>
                ))}
              </div>
            </fieldset>

            <div className="space-y-1.5">
              <label className="flex items-center gap-2 text-xs font-medium cursor-pointer">
                <input
                  type="checkbox"
                  checked={editActive}
                  disabled={isEditingLastAdmin}
                  onChange={(e) => setEditActive(e.target.checked)}
                  className="rounded"
                />
                <span>允许登录与协作</span>
              </label>
              {isEditingLastAdmin && (
                <p className="text-xs text-[var(--warning)]">需至少保留一名启用中的管理员</p>
              )}
            </div>

            <div className="pt-2 border-t hairline flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="px-3.5 py-2 rounded-lg border hairline text-xs font-medium cursor-pointer"
              >
                取消
              </button>
              <button
                type="submit"
                disabled={patchMut.isPending}
                className="px-4 py-2 rounded-lg bg-[var(--primary)] text-[var(--primary-foreground)] text-xs font-semibold cursor-pointer"
              >
                {patchMut.isPending ? '保存中…' : '保存'}
              </button>
            </div>
          </form>
        )}
      </Dialog>
    </section>
  )
}
