import { useState } from 'react'
import { BrandLogo } from '../../components/BrandLogo'
import { ApiClientError, devLogin } from '../../lib/api'
import type { PublicUser } from '../../lib/types'

interface LoginPageProps {
  onLoggedIn: (user: PublicUser) => void
}

export function LoginPage({ onLoggedIn }: LoginPageProps) {
  const [account, setAccount] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')

  const onDevLogin = async (e: React.FormEvent) => {
    e.preventDefault()
    const value = account.trim()
    if (!value) return
    setSubmitting(true)
    setError('')
    try {
      const payload = value.includes('@') ? { email: value } : { openId: value }
      const user = await devLogin(payload)
      onLoggedIn(user)
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : '开发登录不可用')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="min-h-screen flex items-center justify-center p-4 bg-[var(--background)]">
      <div className="w-full max-w-sm rounded-2xl border hairline bg-[var(--card)] p-6 sm:p-7 space-y-6 shadow-sm">
        <div className="flex items-center gap-3">
          <BrandLogo size={36} />
          <div>
            <h1 id="main-heading" className="text-lg font-semibold tracking-tight">
              Maxout Flow
            </h1>
          </div>
        </div>

        <a
          href="/api/auth/feishu/login"
          className="w-full h-10 inline-flex items-center justify-center rounded-lg bg-[var(--primary)] text-[var(--primary-foreground)] text-sm font-semibold hover:opacity-95 transition-opacity"
        >
          使用飞书账号登录
        </a>

        <details className="border-t hairline pt-4 text-xs">
          <summary className="cursor-pointer text-[var(--muted-foreground)] hover:text-[var(--foreground)] select-none">
            本地开发登录
          </summary>
          <form onSubmit={onDevLogin} className="mt-3 space-y-2.5">
            <div>
              <label htmlFor="dev-login-input" className="visually-hidden">
                邮箱或飞书 OpenID
              </label>
              <input
                id="dev-login-input"
                type="text"
                value={account}
                onChange={(e) => setAccount(e.target.value)}
                placeholder="邮箱或飞书 OpenID"
                required
                className="w-full px-3 py-2 rounded-lg border hairline bg-[var(--background)] text-xs"
              />
            </div>
            {error && (
              <p role="alert" className="text-xs text-[var(--error)]">
                {error}
              </p>
            )}
            <button
              type="submit"
              disabled={submitting}
              className="w-full h-8 rounded-lg border hairline text-xs font-medium hover:border-[var(--primary)] disabled:opacity-50 cursor-pointer"
            >
              {submitting ? '登录中…' : '开发登录'}
            </button>
          </form>
        </details>
      </div>
    </div>
  )
}
