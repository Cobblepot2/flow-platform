import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useMemo, useState } from 'react'
import { AppShell } from './components/AppShell'
import type { WorkspaceFilters } from './components/AppShell'
import { ToastProvider, useToast } from './components/Toast'
import { AdminPage } from './features/admin/AdminPage'
import { LoginPage } from './features/auth/LoginPage'
import { BoardPage } from './features/board/BoardPage'
import { CommandPalette } from './features/command/CommandPalette'
import { CreateProjectModal } from './features/settings/CreateProjectModal'
import { ProjectSettingsPage } from './features/settings/ProjectSettingsPage'
import { TokensPage } from './features/settings/TokensPage'
import { StoriesPage } from './features/stories/StoriesPage'
import { CreateItemModal } from './features/work-items/CreateItemModal'
import { DetailDrawer } from './features/work-items/DetailDrawer'
import { ReviewModal } from './features/work-items/ReviewModal'
import type { ReviewTarget } from './features/work-items/ReviewModal'
import { SubmitCompletionModal } from './features/work-items/SubmitCompletionModal'
import { FocusPage } from './features/workspace/FocusPage'
import { ApiClientError, getDashboard, getMe, listProjectItems, listProjects, logout } from './lib/api'
import { RouterProvider, useRouter } from './lib/router'
import type { PublicUser, WorkItemSummary } from './lib/types'

function WorkspaceApp() {
  const queryClient = useQueryClient()
  const { route, navigate } = useRouter()
  const { showToast } = useToast()

  const [selectedProjectKey, setSelectedProjectKey] = useState<string>('')
  const [filters, setFilters] = useState<WorkspaceFilters>({ type: 'all', onlyMine: false })
  const [detailKey, setDetailKey] = useState<string | null>(null)
  const [createItemOpen, setCreateItemOpen] = useState(false)
  const [createProjectOpen, setCreateProjectOpen] = useState(false)
  const [completionTarget, setCompletionTarget] = useState<WorkItemSummary | null>(null)
  const [reviewTarget, setReviewTarget] = useState<ReviewTarget | null>(null)
  const [cmdOpen, setCmdOpen] = useState(false)

  const meQuery = useQuery({
    queryKey: ['me'],
    queryFn: getMe,
  })

  const user = meQuery.data ?? null
  const isAuthError = meQuery.error instanceof ApiClientError && meQuery.error.status === 401

  useEffect(() => {
    if (isAuthError && route.page !== 'login') {
      navigate('/login', { replace: true })
    } else if (user && route.page === 'login') {
      navigate('/my', { replace: true })
    }
  }, [isAuthError, user, route.page, navigate])

  useEffect(() => {
    if ('itemKey' in route && route.itemKey) {
      setDetailKey(route.itemKey)
    }
  }, [route])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setCmdOpen((prev) => !prev)
      }
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [])

  const projectsQuery = useQuery({
    queryKey: ['projects'],
    queryFn: listProjects,
    enabled: Boolean(user),
  })

  const projects = useMemo(
    () => (projectsQuery.data ?? []).filter((p) => !p.archivedAt),
    [projectsQuery.data],
  )

  const routeProjectKey = 'projectKey' in route ? route.projectKey : undefined
  const activeProject = useMemo(() => {
    if (routeProjectKey) {
      return projects.find((p) => p.key === routeProjectKey) ?? projects[0] ?? null
    }
    if (selectedProjectKey) {
      return projects.find((p) => p.key === selectedProjectKey) ?? projects[0] ?? null
    }
    return projects[0] ?? null
  }, [projects, routeProjectKey, selectedProjectKey])

  useEffect(() => {
    if (routeProjectKey) setSelectedProjectKey(routeProjectKey)
  }, [routeProjectKey])

  const dashboardQuery = useQuery({
    queryKey: ['dashboard'],
    queryFn: getDashboard,
    enabled: Boolean(user),
  })

  const projectItemsQuery = useQuery({
    queryKey: ['project-items', activeProject?.key],
    queryFn: () => listProjectItems(activeProject!.key),
    enabled: Boolean(user && activeProject?.key),
  })

  const searchableItems = useMemo(() => {
    const list = projectItemsQuery.data ?? []
    if (list.length > 0) return list
    const dash = dashboardQuery.data
    if (!dash) return []
    const seen = new Set<string>()
    return [...dash.todoItems, ...dash.storyReviewItems, ...dash.completionReviewItems].filter((i) => {
      if (seen.has(i.id)) return false
      seen.add(i.id)
      return true
    })
  }, [projectItemsQuery.data, dashboardQuery.data])

  const currentTitle = useMemo(() => {
    if (route.page === 'login') return '登录'
    if (route.page === 'board' || route.page === 'project_list') return '协作看板'
    if (route.page === 'stories') return '需求与验收'
    if (route.page === 'project_settings') return '项目设置'
    if (route.page === 'tokens') return '令牌与 MCP'
    if (route.page === 'admin') return '管理'
    return '我的聚焦'
  }, [route.page])

  useEffect(() => {
    document.title = `${currentTitle} | Maxout Flow`
  }, [currentTitle])

  const handleLoggedIn = (loggedInUser: PublicUser) => {
    queryClient.setQueryData(['me'], loggedInUser)
    navigate('/my', { replace: true })
  }

  const handleLogout = async () => {
    try {
      await logout()
    } finally {
      queryClient.clear()
      navigate('/login', { replace: true })
    }
  }

  const handleSelectProject = (key: string) => {
    setSelectedProjectKey(key)
    if (route.page === 'board' || route.page === 'project_list') navigate(`/p/${key}/board`)
    else if (route.page === 'stories') navigate(`/p/${key}/stories`)
    else if (route.page === 'project_settings') navigate(`/p/${key}/settings`)
  }

  const closeDetail = () => {
    setDetailKey(null)
    if (route.page === 'project_list' && route.itemKey) {
      navigate(`/p/${route.projectKey}/board`, { replace: true })
    }
  }

  if (route.page === 'login' || isAuthError) {
    return <LoginPage onLoggedIn={handleLoggedIn} />
  }

  if (meQuery.isLoading || !user) {
    return (
      <div className="min-h-screen flex items-center justify-center text-sm text-[var(--muted-foreground)]">
        加载中…
      </div>
    )
  }

  const dashCounts = dashboardQuery.data?.counts
  const activeCount = dashCounts
    ? dashCounts.todo + dashCounts.storyReview + dashCounts.completionReview
    : 0

  return (
    <AppShell
      user={user}
      projects={projects}
      activeProject={activeProject}
      activeCount={activeCount}
      currentTitle={currentTitle}
      filters={filters}
      onChangeFilters={setFilters}
      onSelectProject={handleSelectProject}
      onOpenSearch={() => setCmdOpen(true)}
      onOpenCreateItem={() => setCreateItemOpen(true)}
      onOpenCreateProject={() => setCreateProjectOpen(true)}
      onLogout={handleLogout}
    >
      {route.page === 'my' && (
        <FocusPage
          user={user}
          projects={projects}
          filters={filters}
          onOpenDetail={setDetailKey}
          onOpenReview={(itemKey, kind) => setReviewTarget({ itemKey, kind })}
          onOpenCreateProject={() => setCreateProjectOpen(true)}
        />
      )}

      {(route.page === 'board' || route.page === 'project_list') && activeProject && (
        <BoardPage
          user={user}
          projectKey={activeProject.key}
          filters={filters}
          onOpenDetail={setDetailKey}
          onOpenSubmitCompletion={setCompletionTarget}
          onOpenReview={(itemKey, kind) => setReviewTarget({ itemKey, kind })}
        />
      )}

      {route.page === 'stories' && activeProject && (
        <StoriesPage
          user={user}
          projectKey={activeProject.key}
          filters={filters}
          onOpenDetail={setDetailKey}
          onOpenReview={(itemKey, kind) => setReviewTarget({ itemKey, kind })}
        />
      )}

      {route.page === 'project_settings' && activeProject && (
        <ProjectSettingsPage user={user} project={activeProject} />
      )}

      {route.page === 'tokens' && <TokensPage user={user} />}

      {route.page === 'admin' && <AdminPage user={user} />}

      {(route.page === 'board' || route.page === 'project_list' || route.page === 'stories' || route.page === 'project_settings') &&
        !activeProject &&
        !projectsQuery.isLoading && (
          <div className="rounded-xl border hairline bg-[var(--card)] p-8 text-center space-y-3">
            <div className="text-sm text-[var(--muted-foreground)]">当前还没有可访问的项目</div>
            {user.globalRole !== 'viewer' && (
              <button
                type="button"
                onClick={() => setCreateProjectOpen(true)}
                className="px-4 py-2 rounded-lg bg-[var(--primary)] text-[var(--primary-foreground)] text-xs font-semibold cursor-pointer"
              >
                新建项目
              </button>
            )}
          </div>
        )}

      <DetailDrawer
        itemKey={detailKey}
        onClose={closeDetail}
        onOpenDetail={setDetailKey}
        onOpenSubmitCompletion={(item) => {
          setDetailKey(null)
          setCompletionTarget(item)
        }}
        onOpenReview={(itemKey, kind) => {
          setDetailKey(null)
          setReviewTarget({ itemKey, kind })
        }}
      />

      <CreateItemModal
        open={createItemOpen}
        projectKey={activeProject?.key ?? null}
        onClose={() => setCreateItemOpen(false)}
      />

      <CreateProjectModal
        open={createProjectOpen}
        onClose={() => setCreateProjectOpen(false)}
        onCreated={(proj) => {
          setSelectedProjectKey(proj.key)
          navigate(`/p/${proj.key}/board`)
        }}
      />

      <SubmitCompletionModal
        target={completionTarget}
        onClose={() => setCompletionTarget(null)}
      />

      <ReviewModal
        target={reviewTarget}
        onClose={() => setReviewTarget(null)}
      />

      <CommandPalette
        open={cmdOpen}
        user={user}
        activeProject={activeProject}
        items={searchableItems}
        onClose={() => setCmdOpen(false)}
        onNavigate={(path) => navigate(path, { transition: true })}
        onOpenDetail={(key) => {
          if (!key) return
          setDetailKey(key)
          showToast(`已打开 ${key}`)
        }}
      />
    </AppShell>
  )
}

export function App() {
  return (
    <RouterProvider>
      <ToastProvider>
        <WorkspaceApp />
      </ToastProvider>
    </RouterProvider>
  )
}
