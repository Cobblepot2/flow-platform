import { Check, Copy } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'

function copyViaExecCommand(text: string, container: HTMLElement | null): boolean {
  const host = container ?? document.body
  const prevFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null
  const ta = document.createElement('textarea')
  ta.value = text
  ta.setAttribute('readonly', '')
  ta.style.cssText = 'position:fixed;opacity:0;pointer-events:none;left:-9999px;'
  host.appendChild(ta)
  ta.select()
  let ok = false
  try {
    ok = document.execCommand('copy')
  } catch {
    ok = false
  }
  ta.remove()
  prevFocus?.focus({ preventScroll: true })
  return ok
}

export function CopyButton({ value, label = '复制', ariaLabel }: { value: string; label?: string; ariaLabel?: string }) {
  const [status, setStatus] = useState<'idle' | 'copied' | 'failed'>('idle')
  const btnRef = useRef<HTMLButtonElement>(null)
  const timerRef = useRef<number | undefined>(undefined)

  useEffect(() => () => window.clearTimeout(timerRef.current), [])

  const onCopy = async () => {
    if (!value) return
    let ok = false
    try {
      await navigator.clipboard.writeText(value)
      ok = true
    } catch {
      ok = copyViaExecCommand(value, btnRef.current?.closest('dialog') ?? null)
    }
    window.clearTimeout(timerRef.current)
    setStatus(ok ? 'copied' : 'failed')
    timerRef.current = window.setTimeout(() => setStatus('idle'), 2000)
  }

  return (
    <span className="inline-flex items-center gap-1.5">
      <button
        ref={btnRef}
        type="button"
        onClick={onCopy}
        aria-label={ariaLabel ?? label}
        className="inline-flex items-center justify-center gap-1.5 min-w-7 min-h-7 px-2 rounded-lg border hairline bg-[var(--card)] text-xs hover:border-[var(--primary)] cursor-pointer"
        style={
          status === 'copied'
            ? { color: 'var(--success)', borderColor: 'color-mix(in oklab, var(--success) 55%, transparent)' }
            : status === 'failed'
              ? { color: 'var(--error)', borderColor: 'color-mix(in oklab, var(--error) 55%, transparent)' }
              : { color: 'var(--muted-foreground)' }
        }
      >
        {status === 'copied' ? <Check size={13} aria-hidden="true" /> : <Copy size={13} aria-hidden="true" />}
        <span>{label}</span>
      </button>
      {status !== 'idle' && (
        <span role="status" className={`text-xs ${status === 'copied' ? 'text-[var(--success)]' : 'text-[var(--error)]'}`}>
          {status === 'copied' ? '已复制' : '复制失败'}
        </span>
      )}
    </span>
  )
}
