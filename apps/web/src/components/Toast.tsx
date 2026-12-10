import { createContext, useCallback, useContext, useRef, useState } from 'react'
import type { ReactNode } from 'react'

type ToastTone = 'success' | 'error'

interface ToastContextValue {
  showToast: (message: string, tone?: ToastTone) => void
}

const ToastContext = createContext<ToastContextValue | null>(null)

export function ToastProvider({ children }: { children: ReactNode }) {
  const [text, setText] = useState('')
  const [tone, setTone] = useState<ToastTone>('success')
  const [liveText, setLiveText] = useState('')
  const popRef = useRef<HTMLDivElement>(null)
  const timerRef = useRef<number | undefined>(undefined)

  const hidePopover = useCallback(() => {
    const pop = popRef.current
    if (!pop) return
    try {
      if (typeof pop.hidePopover === 'function' && pop.matches(':popover-open')) pop.hidePopover()
    } catch {
      // ignore
    }
    pop.removeAttribute('open')
  }, [])

  const showToast = useCallback((message: string, nextTone: ToastTone = 'success') => {
    setLiveText('')
    requestAnimationFrame(() => setLiveText(message))

    if (document.querySelector('dialog:modal')) return

    setText(message)
    setTone(nextTone)
    const pop = popRef.current
    if (!pop) return
    window.clearTimeout(timerRef.current)
    try {
      if (typeof pop.showPopover === 'function') pop.showPopover()
      else pop.setAttribute('open', '')
    } catch {
      pop.setAttribute('open', '')
    }
    timerRef.current = window.setTimeout(() => {
      if (pop.contains(document.activeElement)) return
      hidePopover()
    }, nextTone === 'error' ? 4500 : 3200)
  }, [hidePopover])

  return (
    <ToastContext.Provider value={{ showToast }}>
      {children}
      <div role="region" aria-label="系统通知">
        <div ref={popRef} id="toast-popover" popover="manual" className="toast-card">
          <span
            aria-hidden="true"
            className={`font-bold ${tone === 'error' ? 'text-[var(--error)]' : 'text-[var(--success)]'}`}
          >
            {tone === 'error' ? '!' : '✓'}
          </span>
          <span className="text-xs font-medium flex-1">{text}</span>
          <button
            type="button"
            popovertarget="toast-popover"
            popovertargetaction="hide"
            onClick={hidePopover}
            className="px-1.5 py-0.5 rounded text-xs text-[var(--muted-foreground)] hover:text-[var(--foreground)]"
            aria-label="关闭通知"
          >
            ✕
          </button>
        </div>
      </div>
      <div aria-live="polite" className="visually-hidden">
        {liveText}
      </div>
    </ToastContext.Provider>
  )
}

export function useToast() {
  const ctx = useContext(ToastContext)
  if (!ctx) throw new Error('useToast must be used inside ToastProvider')
  return ctx
}
