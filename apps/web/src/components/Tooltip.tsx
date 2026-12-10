import { useCallback, useEffect, useId, useRef } from 'react'
import type { ReactNode } from 'react'

interface TooltipProps {
  label: string
  placement?: 'end' | 'bottom'
  disabled?: boolean
  className?: string
  children: (props: {
    ref: React.RefObject<HTMLButtonElement | null>
    interestfor: string
    'aria-describedby'?: string
  }) => ReactNode
}

export function Tooltip({ label, placement = 'end', disabled = false, className = '', children }: TooltipProps) {
  const id = useId()
  const triggerRef = useRef<HTMLButtonElement>(null)
  const tipRef = useRef<HTMLDivElement>(null)
  const showTimer = useRef<number | undefined>(undefined)
  const hideTimer = useRef<number | undefined>(undefined)

  const positionTip = useCallback(() => {
    const tr = triggerRef.current
    const tip = tipRef.current
    if (!tr || !tip) return
    if (window.CSS?.supports?.('position-area: inline-end')) return
    const r = tr.getBoundingClientRect()
    const w = tip.offsetWidth || 92
    const h = tip.offsetHeight || 28
    let left = placement === 'bottom' ? r.left + r.width / 2 - w / 2 : r.right + 8
    let top = placement === 'bottom' ? r.bottom + 6 : r.top + r.height / 2 - h / 2
    if (placement === 'bottom' && top + h > window.innerHeight - 8) top = r.top - h - 6
    if (placement === 'end' && left + w > window.innerWidth - 8) left = r.left - w - 8
    left = Math.max(8, Math.min(left, window.innerWidth - w - 8))
    top = Math.max(8, Math.min(top, window.innerHeight - h - 8))
    tip.style.inset = 'auto'
    tip.style.margin = '0'
    tip.style.left = `${left}px`
    tip.style.top = `${top}px`
  }, [placement])

  const show = useCallback(() => {
    if (disabled) return
    const tip = tipRef.current
    if (!tip) return
    try {
      if (typeof tip.showPopover === 'function') tip.showPopover()
      else tip.setAttribute('open', '')
    } catch {
      tip.setAttribute('open', '')
    }
    positionTip()
  }, [disabled, positionTip])

  const hide = useCallback(() => {
    const tip = tipRef.current
    if (!tip) return
    try {
      if (typeof tip.hidePopover === 'function' && tip.matches(':popover-open')) tip.hidePopover()
    } catch {
      // ignore
    }
    tip.removeAttribute('open')
  }, [])

  useEffect(() => {
    if (disabled) hide()
  }, [disabled, hide])

  useEffect(() => {
    const tr = triggerRef.current
    const tip = tipRef.current
    if (!tr || !tip) return
    const nativeInterest = 'interestForElement' in HTMLButtonElement.prototype
    const nativeAnchor = window.CSS?.supports?.('position-area: inline-end')
    if (nativeInterest && nativeAnchor) return

    const onEnter = (e: PointerEvent) => {
      if (e.pointerType === 'touch' || disabled) return
      window.clearTimeout(hideTimer.current)
      window.clearTimeout(showTimer.current)
      showTimer.current = window.setTimeout(show, 180)
    }
    const scheduleHide = () => {
      window.clearTimeout(showTimer.current)
      window.clearTimeout(hideTimer.current)
      hideTimer.current = window.setTimeout(hide, 110)
    }
    const onFocusIn = () => {
      if (tr.matches(':focus-visible')) show()
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') hide()
    }

    tr.addEventListener('pointerenter', onEnter)
    tr.addEventListener('pointerleave', scheduleHide)
    tr.addEventListener('focusin', onFocusIn)
    tr.addEventListener('focusout', scheduleHide)
    tr.addEventListener('click', hide)
    tip.addEventListener('pointerenter', () => window.clearTimeout(hideTimer.current))
    tip.addEventListener('pointerleave', scheduleHide)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      window.clearTimeout(showTimer.current)
      window.clearTimeout(hideTimer.current)
      tr.removeEventListener('pointerenter', onEnter)
      tr.removeEventListener('pointerleave', scheduleHide)
      tr.removeEventListener('focusin', onFocusIn)
      tr.removeEventListener('focusout', scheduleHide)
      tr.removeEventListener('click', hide)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [disabled, hide, show])

  return (
    <>
      {children({ ref: triggerRef, interestfor: id, 'aria-describedby': disabled ? undefined : id })}
      <div
        ref={tipRef}
        id={id}
        role="tooltip"
        popover="hint"
        data-placement={placement}
        className={`ui-tooltip ${className}`}
      >
        {label}
      </div>
    </>
  )
}
