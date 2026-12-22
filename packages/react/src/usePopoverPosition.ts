import { useCallback, useLayoutEffect, useState, type RefObject } from "react"

const GAP = 8
/** The pin stands this far above its point (overlay.css, .rc-pin bottom). */
const PIN_LIFT = 12
const MARGIN = 8
/** Room kept free at the bottom for the toolbar (36 px buttons + padding + 16 px offset). */
const TOOLBAR_SPACE = 68

/**
 * Viewport position for a popover beside a pin: to the right of the pin,
 * or to its left when there's no room, always kept inside the viewport so
 * it never widens the page on small screens. Re-measured on scroll and resize.
 */
export function usePopoverPosition(
  pointRef: RefObject<HTMLElement | null>,
  popoverRef: RefObject<HTMLElement | null>,
  open: boolean,
  pinSize: number
): { left: number; top: number } | null {
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null)

  const update = useCallback(() => {
    const point = pointRef.current
    const pop = popoverRef.current
    if (!point || !pop) return
    const p = point.getBoundingClientRect()
    const w = pop.offsetWidth
    const h = pop.offsetHeight
    const vw = document.documentElement.clientWidth
    const vh = window.innerHeight
    // The pin is centred over its point, so half of it is on each side.
    let left = p.left + pinSize / 2 + GAP
    if (left + w > vw - MARGIN) left = p.left - pinSize / 2 - w - GAP
    left = Math.min(Math.max(MARGIN, left), Math.max(MARGIN, vw - w - MARGIN))
    let top = p.top - pinSize - PIN_LIFT
    // Keep clear of the toolbar when the popover would sit over it (always true on phones).
    const overToolbar = left + w > vw - 200
    const bottom = overToolbar ? TOOLBAR_SPACE : MARGIN
    top = Math.min(Math.max(MARGIN, top), Math.max(MARGIN, vh - h - bottom))
    setPos((prev) => (prev && prev.left === left && prev.top === top ? prev : { left, top }))
  }, [pointRef, popoverRef, pinSize])

  useLayoutEffect(() => {
    if (!open) {
      setPos(null)
      return
    }
    update()
    const ro = typeof ResizeObserver !== "undefined" && popoverRef.current ? new ResizeObserver(update) : null
    if (ro && popoverRef.current) ro.observe(popoverRef.current)
    window.addEventListener("scroll", update, { passive: true, capture: true })
    window.addEventListener("resize", update)
    return () => {
      ro?.disconnect()
      window.removeEventListener("scroll", update, { capture: true })
      window.removeEventListener("resize", update)
    }
  }, [open, update, popoverRef])

  // Pins move with layout changes: follow them.
  useLayoutEffect(() => {
    if (open) update()
  })

  return pos
}
