import { useEffect, useLayoutEffect, useRef, useState } from 'react'

/**
 * A picker panel portaled to <body> next to the sidebar (which clips its
 * content), closed by Escape or a click outside the trigger and the panel.
 */
export function useFloatingPanel(height = 580) {
  const [open, setOpen] = useState(false)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const panelRef = useRef<HTMLDivElement>(null)
  const [pos, setPos] = useState({ top: 0, left: 0 })

  useLayoutEffect(() => {
    if (!open || !triggerRef.current) return
    const rect = triggerRef.current.getBoundingClientRect()
    // Next to whichever panel holds the trigger (sidebar or weapon panel).
    const host = triggerRef.current.closest('.sidebar, .weapon-panel')?.getBoundingClientRect()
    setPos({
      top: Math.max(16, Math.min(rect.top, window.innerHeight - height)),
      left: (host?.right ?? rect.right) + 12
    })
  }, [open, height])

  useEffect(() => {
    if (!open) return
    const handleClick = (e: MouseEvent): void => {
      const target = e.target as Node
      if (triggerRef.current?.contains(target)) return
      if (panelRef.current?.contains(target)) return
      setOpen(false)
    }
    const handleKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') setOpen(false)
    }
    document.addEventListener('mousedown', handleClick)
    document.addEventListener('keydown', handleKey)
    return () => {
      document.removeEventListener('mousedown', handleClick)
      document.removeEventListener('keydown', handleKey)
    }
  }, [open])

  return { open, setOpen, triggerRef, panelRef, pos }
}
