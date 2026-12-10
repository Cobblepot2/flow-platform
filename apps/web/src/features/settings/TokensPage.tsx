import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { toneStyle } from '../../components/Badges'
import { CopyButton } from '../../components/CopyButton'
import { useToast } from '../../components/Toast'
import { ApiClientError, createToken, listTokens, revokeToken } from '../../lib/api'
import { formatDateTimeCN } from '../../lib/format'
import type { PublicUser } from '../../lib/types'

export function TokensPage({ user }: { user: PublicUser }) {
  const queryClient = useQueryClient()
  const { showToast } = useToast()
  const [name, setName] = useState('')
  const [allowWrite, setAllowWrite] = useState(user.globalRole !== 'viewer')
  const [createdSecret, setCreatedSecret] = useState<string | null>(null)

  const { data: tokens = [], isLoading } = useQuery({
    queryKey: ['api-tokens'],
    queryFn: listTokens,
  })

  const createMut = useMutation({
    mutationFn: () => createToken({
      name: name.trim(),
      scopes: allowWrite && user.globalRole !== 'viewer'
        ? ['work_items:read', 'work_items:write']
        : ['work_items:read'],
    }),
    onSuccess: (created) => {
      setName('')
      setCreatedSecret(created.token)
      queryClient.invalidateQueries({ queryKey: ['api-tokens'] })
      showToast('个人访问令牌已生成')
    },
    onError: (err) => showToast(err instanceof ApiClientError ? err.message : '生成失败', 'error'),
  })

  const revokeMut = useMutation({
    mutationFn: revokeToken,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['api-tokens'] })
      showToast('令牌已吊销')
    },
    onError: (err) => showToast(err instanceof ApiClientError ? err.message : '吊销失败', 'error'),
  })

  const mcpSnippet = `POST ${window.location.origin}/mcp\nAuthorization: Bearer flow_pat_xxx\n{"jsonrpc":"2.0","id":1,"method":"tools/list"}`

  return (
    <section aria-labelledby="main-heading" className="space-y-6">
      <div>
        <h1 id="main-heading" tabIndex={-1} className="text-xl font-semibold tracking-tight outline-none">
          个人访问令牌与 MCP
        </h1>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <form
          onSubmit={(e) => {
            e.preventDefault()
            if (name.trim()) createMut.mutate()
          }}
          className="rounded-xl border hairline bg-[var(--card)] p-4 sm:p-5 space-y-4"
        >
          <h2 className="text-sm font-semibold">生成个人令牌</h2>
          <div className="space-y-1.5 text-xs">
            <label htmlFor="token-name" className="block font-medium">令牌名称</label>
            <input
              id="token-name"
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="例如 codex-marius"
              className="w-full px-3 py-2 rounded-lg border hairline bg-[var(--background)]"
            />
          </div>
          {user.globalRole !== 'viewer' && (
            <label className="flex items-center gap-2 text-xs cursor-pointer">
              <input
                type="checkbox"
                checked={allowWrite}
                onChange={(e) => setAllowWrite(e.target.checked)}
                className="rounded"
              />
              <span>允许写入（创建工作项、记录进度、提交验收）</span>
            </label>
          )}
          <button
            type="submit"
            disabled={createMut.isPending}
            className="px-3.5 py-2 rounded-lg bg-[var(--primary)] text-[var(--primary-foreground)] text-xs font-semibold cursor-pointer"
          >
            {createMut.isPending ? '生成中…' : '生成令牌'}
          </button>

          {createdSecret && (
            <div className="rounded-lg border hairline p-3 space-y-2 text-xs" style={toneStyle('success')}>
              <div className="font-semibold">明文令牌（仅展示一次）：</div>
              <div className="flex items-center justify-between gap-2">
                <code className="font-mono truncate">{createdSecret}</code>
                <CopyButton value={createdSecret} label="复制" />
              </div>
            </div>
          )}
        </form>

        <article className="rounded-xl border hairline bg-[var(--card)] p-4 sm:p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold">MCP 端点</h2>
            <CopyButton value={mcpSnippet} label="复制" ariaLabel="复制 MCP 示例" />
          </div>
          <pre className="rounded-lg border hairline surface-subtle p-3 text-xs font-mono overflow-x-auto scroller">
            <code>{mcpSnippet}</code>
          </pre>
        </article>
      </div>

      <div className="rounded-xl border hairline bg-[var(--card)] p-4 sm:p-5 space-y-3">
        <h2 className="text-sm font-semibold">已有令牌</h2>
        {isLoading ? (
          <div className="text-xs text-[var(--muted-foreground)] py-4">加载中…</div>
        ) : tokens.length === 0 ? (
          <div className="text-xs text-[var(--muted-foreground)] py-4">暂无访问令牌</div>
        ) : (
          <div className="divide-y divide-[color-mix(in_oklab,var(--border)_70%,transparent)]">
            {tokens.map((t) => (
              <div key={t.id} className="py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="space-y-0.5">
                  <div className="flex items-center gap-2">
                    <span className="font-medium">{t.name}</span>
                    <span className="font-mono text-[var(--muted-foreground)]">{t.scopes.join(', ')}</span>
                    {t.revokedAt && <span className="px-2 py-0.5 rounded-full" style={toneStyle('error')}>已吊销</span>}
                  </div>
                  <div className="text-[var(--muted-foreground)] tabular-nums">
                    创建于 {formatDateTimeCN(t.createdAt)} · 最近使用 {formatDateTimeCN(t.lastUsedAt)}
                  </div>
                </div>
                {!t.revokedAt && (
                  <button
                    type="button"
                    disabled={revokeMut.isPending}
                    onClick={() => revokeMut.mutate(t.id)}
                    className="text-xs text-[var(--error)] hover:underline cursor-pointer"
                  >
                    吊销
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  )
}
