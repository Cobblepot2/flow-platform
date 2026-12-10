import { useEffect, useRef } from 'react'
import type { ReactNode } from 'react'

interface DialogProps {
  open: boolean
  onClose: () => void
  variant?: 'modal-card' | 'sheet-end' | 'sheet-start'
  closedBy?: 'any' | 'closerequest'
  labelledBy?: string
  ariaLabel?: string
  children: ReactNode
}

function canTransitionDisplay(): boolean {
  if (typeof window === 'undefined' || !window.CSS?.supports?.('transition-behavior', 'allow-discrete') || !document.body) {
    return false
  }
  const probe = document.createElement('div')
  probe.style.cssText = 'transition: display 1s allow-discrete !important; display: block;'
  document.body.appendChild(probe)
  void getComputedStyle(probe).display
  probe.style.display = 'none'
  const ok = getComputedStyle(probe).display === 'block'
  probe.remove()
  return ok
}

let cachedTopLayerExit: boolean | undefined
function supportsTopLayerExit(): boolean {
  if (cachedTopLayerExit !== undefined) return cachedTopLayerExit
  cachedTopLayerExit = Boolean(typeof window !== 'undefined' && window.CSS?.supports?.('overlay', 'auto') && canTransitionDisplay())
  return cachedTopLayerExit
}

export function Dialog({
  open,
  onClose,
  variant = 'modal-card',
  closedBy = 'any',
  labelledBy,
  ariaLabel,
  children,
}: DialogProps) {
  const ref = useRef<HTMLDialogElement>(null)
  const onCloseRef = useRef(onClose)
  onCloseRef.current = onClose

  useEffect(() => {
    const dlg = ref.current
    if (!dlg) return

    let cancelled = false
    if (open) {
      dlg.removeAttribute('data-closing')
      if (!dlg.open) dlg.showModal()
    } else if (dlg.open) {
      if (supportsTopLayerExit()) {
        dlg.close()
      } else {
        dlg.setAttribute('data-closing', '')
        const anims = dlg.getAnimations({ subtree: true })
        Promise.race([
          Promise.allSettled(anims.map((a) => a.finished)),
          new Promise((resolve) => setTimeout(resolve, 260)),
        ]).then(() => {
          if (cancelled || !dlg.isConnected) return
          dlg.removeAttribute('data-closing')
          if (dlg.open) dlg.close()
        })
      }
    }
    return () => {
      cancelled = true
    }
  }, [open])

  useEffect(() => {
    const dlg = ref.current
    if (!dlg) return

    const handleCancel = (e: Event) => {
      e.preventDefault()
      onCloseRef.current()
    }
    const handleClose = () => {
      dlg.returnValue = ''
      onCloseRef.current()
    }
    dlg.addEventListener('cancel', handleCancel)
    dlg.addEventListener('close', handleClose)

    let removeFallback: (() => void) | undefined
    if (closedBy === 'any' && !('closedBy' in HTMLDialogElement.prototype)) {
      let pressedOut = false
      const isOutside = (e: PointerEvent) => {
        const rect = dlg.getBoundingClientRect()
        return e.clientX < rect.left || e.clientX > rect.right || e.clientY < rect.top || e.clientY > rect.bottom
      }
      const onDown = (e: PointerEvent) => { pressedOut = isOutside(e) }
      const onUp = (e: PointerEvent) => {
        if (pressedOut && isOutside(e)) onCloseRef.current()
      }
      dlg.addEventListener('pointerdown', onDown)
      dlg.addEventListener('pointerup', onUp)
      removeFallback = () => {
        dlg.removeEventListener('pointerdown', onDown)
        dlg.removeEventListener('pointerup', onUp)
      }
    }

    return () => {
      dlg.removeEventListener('cancel', handleCancel)
      dlg.removeEventListener('close', handleClose)
      removeFallback?.()
    }
  }, [closedBy])

  return (
    <dialog
      ref={ref}
      closedby={closedBy}
      className={variant}
      aria-labelledby={labelledBy}
      aria-label={ariaLabel}
    >
      {children}
    </dialog>
  )
}
