import { initials, pinColor, type Anchor } from "open-website-feedback-core"
import { useEffect, useId, useRef, useState, type RefObject } from "react"
import { Dialog, Heading } from "react-aria-components"
import { anchorAt, isOverlayElement, resolveAnchor } from "./anchor/dom.js"
import { Composer } from "./Composer.js"
import { deepActiveElement, layerOrigin, overlayQuery, prefersReducedMotion, useReview } from "./context.js"
import { GLIDE_MS, PinFrame, useSwing } from "./Pins.js"

/** Where the mouse last was (viewport px), so a carried pin can appear under it straight away. */
const lastPointer: { x: number; y: number; known: boolean } = { x: 0, y: 0, known: false }

export type PlacementState =
  | { mode: "idle" }
  /** Waiting for the person to pick a spot. */
  | { mode: "placing" }
  /** Spot picked; writing the first comment. */
  | { mode: "draft"; anchor: Anchor }
  /** Waiting for the new spot of an existing thread's pin (keyboard-friendly move). */
  | { mode: "moving"; threadId: string }
  /** Spot picked for a moved pin: it waits there (layer px) while the move is saved. */
  | { mode: "landing"; threadId: string; x: number; y: number }

/**
 * Placing mode, replacing the overlay's NewThread: the next click on the
 * page (or Enter on a focused page element) picks the spot, then a composer
 * opens there. Clicks are captured so links and buttons on the page don't
 * fire while placing. Esc or a right-click cancels.
 *
 * While placing or moving, the mouse carries a pin: the person's own new pin,
 * or the moved thread's pin, standing on its point exactly where the click
 * will put it, and swinging as it goes, as when a pin is dragged.
 */
export function Placement({
  state,
  onChange,
}: {
  state: PlacementState
  onChange: (next: PlacementState) => void
}) {
  const { createThread, setOpenId, move, layerRef, theme, author, threads } = useReview()
  const titleId = useId()

  // Always listening (cheap, passive): a carried pin starts under the mouse, not where it next moves.
  useEffect(() => {
    function onMove(e: PointerEvent) {
      if (e.pointerType === "touch") return
      lastPointer.x = e.clientX
      lastPointer.y = e.clientY
      lastPointer.known = true
    }
    document.addEventListener("pointermove", onMove, { capture: true, passive: true })
    return () => {
      document.removeEventListener("pointermove", onMove, { capture: true })
    }
  }, [])

  const placing = state.mode === "placing" || state.mode === "moving"
  const movingId = state.mode === "moving" ? state.threadId : null

  useEffect(() => {
    if (!placing) return
    /** A spot was picked: start a draft, or move the pin and reopen its thread. */
    function pick(anchor: Anchor) {
      if (!movingId) {
        onChange({ mode: "draft", anchor })
        return
      }
      // The pin waits on its new spot while the move is saved, then its thread reopens there.
      const o = layerOrigin(layerRef.current)
      onChange({ mode: "landing", threadId: movingId, x: anchor.pageX - o.x, y: anchor.pageY - o.y })
      move(movingId, anchor)
        .then(() => {
          onChange({ mode: "idle" })
          setOpenId(movingId)
        })
        .catch(() => {
          // move() has already shown the error notice; the pin goes back where it was.
          onChange({ mode: "idle" })
        })
    }
    const root = document.documentElement
    // The value picks the cursor for the theme (overlay.css).
    root.setAttribute("data-rc-placing", theme === "rike" ? "rike" : "neutral")

    function onClick(e: MouseEvent) {
      const target = e.target instanceof Element ? e.target : null
      if (!target || isOverlayElement(target)) return
      e.preventDefault()
      e.stopPropagation()
      pick(anchorAt(target, e.clientX, e.clientY))
    }
    // Swallow the press too, so page widgets that act on pointerdown don't react.
    function onPointerDown(e: PointerEvent) {
      const target = e.target instanceof Element ? e.target : null
      if (!target || isOverlayElement(target) || e.button !== 0) return
      e.preventDefault()
    }
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        e.preventDefault()
        onChange({ mode: "idle" })
        if (movingId) setOpenId(movingId)
        else overlayQuery(".rc-add-button")?.focus()
        return
      }
      const el = deepActiveElement()
      if (!el || el === document.body || isOverlayElement(el)) return
      // Space is typing in text fields; only Enter places there.
      const editable = el instanceof HTMLElement && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName))
      if (e.key !== "Enter" && (e.key !== " " || editable)) return
      e.preventDefault()
      e.stopPropagation()
      const r = el.getBoundingClientRect()
      pick(anchorAt(el, r.left + r.width / 2, r.top + r.height / 2))
    }
    function onContextMenu(e: MouseEvent) {
      e.preventDefault()
      onChange({ mode: "idle" })
    }

    document.addEventListener("click", onClick, true)
    document.addEventListener("pointerdown", onPointerDown, true)
    document.addEventListener("keydown", onKeyDown, true)
    document.addEventListener("contextmenu", onContextMenu, true)
    return () => {
      root.removeAttribute("data-rc-placing")
      document.removeEventListener("click", onClick, true)
      document.removeEventListener("pointerdown", onPointerDown, true)
      document.removeEventListener("keydown", onKeyDown, true)
      document.removeEventListener("contextmenu", onContextMenu, true)
    }
  }, [placing, movingId, onChange, move, setOpenId, theme, layerRef])

  const myColor = author ? pinColor(author.id) : undefined
  const myInitials = author ? initials(author.name) : ""

  if (state.mode === "placing") return <CarriedPin label={myInitials} color={myColor} />
  if (state.mode === "moving" || state.mode === "landing") {
    const thread = threads.find((t) => t.id === state.threadId)
    if (!thread) return null
    const first = thread.comments[0]
    const look = {
      label: initials(first?.author.name ?? "Someone"),
      color: pinColor(first?.author.id ?? ""),
      count: thread.comments.length,
    }
    if (state.mode === "landing") {
      return <PinFrame x={state.x} y={state.y} open={false} color={look.color} pin={<StillPin {...look} />} />
    }
    // It starts on its own spot and glides to the mouse, as at the start of a drag.
    const p = resolveAnchor(thread.anchor)
    const o = layerOrigin(layerRef.current)
    return <CarriedPin {...look} from={{ x: p.x - o.x, y: p.y - o.y }} />
  }
  if (state.mode !== "draft") return null
  const { anchor } = state
  const origin = layerOrigin(layerRef.current)
  // Back to where it started: the Add comment button.
  const cancel = () => {
    onChange({ mode: "idle" })
    requestAnimationFrame(() => {
      ;(overlayQuery(".rc-add-button") ?? overlayQuery(".rc-count-button"))?.focus()
    })
  }

  return (
    <PinFrame
      x={anchor.pageX - origin.x}
      y={anchor.pageY - origin.y}
      open
      onClose={cancel}
      color={myColor}
      pin={<StillPin label={myInitials} />}
    >
      <Dialog className="rc-thread" aria-labelledby={titleId}>
        <Heading id={titleId} level={2} className="rc-thread-title">
          New comment
        </Heading>
        {anchor.label ? <p className="rc-hint rc-truncate">On “{anchor.label}”</p> : null}
        <Composer
          kind="comment"
          autoFocus
          onCancel={cancel}
          onSubmit={async (body, author, images) => {
            const thread = await createThread(anchor, body, author, images)
            onChange({ mode: "idle" })
            setOpenId(thread.id)
          }}
        />
      </Dialog>
    </PinFrame>
  )
}

/** A pin that only shows where something is: the draft's, a carried one, a landing one. */
function StillPin({
  label,
  count = 1,
  pinRef,
}: {
  label: string
  count?: number
  pinRef?: RefObject<HTMLSpanElement | null>
}) {
  return (
    <span ref={pinRef} className="rc-pin rc-pin-draft" aria-hidden="true">
      <span>{label}</span>
      {count > 1 ? <span className="rc-pin-count">{count > 99 ? "99+" : count}</span> : null}
    </span>
  )
}

/**
 * The pin under the mouse while placing or moving: its point is where the
 * click will put it. The page cursor hides while it shows. Hidden over the
 * overlay itself (toolbar, lists) and for touch, which has no hover.
 */
function CarriedPin({
  label,
  color,
  count,
  from,
}: {
  label: string
  color?: number | undefined
  count?: number
  /** Where the pin stands now (layer px): it glides from there to the mouse. */
  from?: { x: number; y: number }
}) {
  const { layerRef } = useReview()
  const pinRef = useRef<HTMLSpanElement>(null)
  const swing = useSwing(pinRef)
  const [at, setAt] = useState<{ x: number; y: number } | null>(from ?? null)
  const [overPage, setOverPage] = useState(true)
  // Only the first value counts: where the pin stood when the carry began.
  const start = useRef(from)

  useEffect(() => {
    const root = document.documentElement
    let glide = 0
    let gliding = false
    /** The mouse in layer px (page position less the layer's offset). */
    function target() {
      const o = layerOrigin(layerRef.current)
      return { x: lastPointer.x + window.scrollX - o.x, y: lastPointer.y + window.scrollY - o.y }
    }
    function glideFrom(p: { x: number; y: number }) {
      if (prefersReducedMotion()) {
        setAt(target())
        return
      }
      gliding = true
      const t0 = performance.now()
      const step = (now: number) => {
        const t = Math.min(1, (now - t0) / GLIDE_MS)
        const k = 1 - (1 - t) ** 3 // ease-out, as the drag's glide
        const to = target()
        setAt({ x: p.x + (to.x - p.x) * k, y: p.y + (to.y - p.y) * k })
        if (t < 1) glide = requestAnimationFrame(step)
        else gliding = false
      }
      glide = requestAnimationFrame(step)
    }

    let started = lastPointer.known
    swing.start()
    if (lastPointer.known) {
      if (start.current) glideFrom(start.current)
      else setAt(target())
      root.setAttribute("data-rc-carrying", "")
    }

    function onMove(e: PointerEvent) {
      if (e.pointerType === "touch") return
      const onOverlay = e.target instanceof Element && isOverlayElement(e.target)
      setOverPage(!onOverlay)
      if (onOverlay) root.removeAttribute("data-rc-carrying")
      else root.setAttribute("data-rc-carrying", "")
      // The first move after a keyboard start: glide from the pin's own spot, as a drag does.
      if (!started && start.current) glideFrom(start.current)
      started = true
      swing.push(e.clientX)
      if (!gliding) setAt(target())
    }
    function onScroll() {
      if (!gliding && lastPointer.known) setAt(target())
    }
    function onOut(e: MouseEvent) {
      // Left the window.
      if (!e.relatedTarget) {
        setOverPage(false)
        root.removeAttribute("data-rc-carrying")
      }
    }
    // After the tracker above, so lastPointer is already up to date.
    document.addEventListener("pointermove", onMove, { passive: true })
    document.addEventListener("scroll", onScroll, { capture: true, passive: true })
    document.addEventListener("mouseout", onOut)
    return () => {
      cancelAnimationFrame(glide)
      swing.end()
      root.removeAttribute("data-rc-carrying")
      document.removeEventListener("pointermove", onMove)
      document.removeEventListener("scroll", onScroll, { capture: true })
      document.removeEventListener("mouseout", onOut)
    }
    // Runs once per carry. swing is a fresh object each render, but its parts only touch refs.
  }, [layerRef])

  if (!at || !overPage) return null
  return (
    <PinFrame
      x={at.x}
      y={at.y}
      open={false}
      color={color}
      pin={<StillPin label={label} count={count ?? 1} pinRef={pinRef} />}
    />
  )
}
