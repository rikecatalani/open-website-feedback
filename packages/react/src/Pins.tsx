import { initials, pinColor, type Thread } from "open-website-feedback-core"
import { createPortal } from "react-dom"
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
  type RefObject,
} from "react"
import { anchorAt, pageElementAt, resolveAnchor, type ResolvedPosition } from "./anchor/dom.js"
import { focusToolbar, layerOrigin, prefersReducedMotion, useReview } from "./context.js"
import { LeavingPin, useLeaving } from "./farewell.js"
import { ThreadView } from "./ThreadView.js"
import { usePopoverPosition } from "./usePopoverPosition.js"

/** Pointer travel (px) before a press on a pin counts as a drag, not a click. */
const DRAG_THRESHOLD = 4
/** How long the pin takes to glide to the pointer when a drag starts. */
export const GLIDE_MS = 200
/** Swing while dragging: degrees of tilt per px/ms of pointer speed, and the most it tilts. */
const SWING_PER_SPEED = 30
const SWING_MAX = 22
/** Width a pin needs to its right (its size plus a little). */
export const PIN_ROOM = 40
/** Re-check pin positions this often, for layout changes no event reports. */
const RELAYOUT_MS = 1500

/**
 * Bumps a counter whenever the page layout may have moved the pins: resize,
 * body size changes, any scroll (scrolling containers, sticky headers) at
 * most once a frame, and a slow timer for changes no event reports.
 */
function useLayoutTick(): number {
  const [tick, setTick] = useState(0)
  useEffect(() => {
    let frame = 0
    const bump = () => {
      if (frame) return
      frame = requestAnimationFrame(() => {
        frame = 0
        setTick((t) => t + 1)
      })
    }
    window.addEventListener("resize", bump)
    // Capture: scroll events don't bubble, so this hears scrolling containers too.
    document.addEventListener("scroll", bump, { capture: true, passive: true })
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(bump) : null
    ro?.observe(document.body)
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") bump()
    }, RELAYOUT_MS)
    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener("resize", bump)
      document.removeEventListener("scroll", bump, { capture: true })
      ro?.disconnect()
      window.clearInterval(timer)
    }
  }, [])
  return tick
}

function samePositions(a: Map<string, ResolvedPosition>, b: Map<string, ResolvedPosition>) {
  if (a.size !== b.size) return false
  for (const [id, p] of a) {
    const q = b.get(id)
    if (!q || Math.abs(q.x - p.x) > 0.5 || Math.abs(q.y - p.y) > 0.5 || q.detached !== p.detached || q.clipped !== p.clipped)
      return false
  }
  return true
}

/** All pins on the page. Resolved threads are hidden unless open; one resolved just now takes its leave first. */
export function Pins() {
  const { threads, openId, pinsVisible, order, layerRef, carriedId } = useReview()
  const tick = useLayoutTick()
  const [positions, setPositions] = useState<Map<string, ResolvedPosition>>(new Map())
  const { leaving, gone } = useLeaving(threads, openId, pinsVisible)

  // Oldest first, so Tab moves through pins in the order they were placed.
  const shown = threads
    .filter((t) => t.id === openId || (pinsVisible && !t.resolved))
    .sort((a, b) => (order.get(a.id) ?? 0) - (order.get(b.id) ?? 0))

  // Re-measure when threads, visibility or the layout (tick) change.
  useLayoutEffect(() => {
    const next = new Map<string, ResolvedPosition>()
    // The layer's own document offset (a positioned or margined <body> moves it).
    const { x: ox, y: oy } = layerOrigin(layerRef.current)
    for (const t of threads) {
      if (t.id === openId || leaving.has(t.id) || (pinsVisible && !t.resolved)) {
        const p = resolveAnchor(t.anchor)
        let x = p.x - ox
        // A detached pin keeps its old page position, which may be past the edge of a
        // narrower window now: keep it inside the layer so it can still be reached.
        // The pin stands centred over its point: keep half a pin of room on each side.
        if (p.detached) x = Math.min(Math.max(PIN_ROOM / 2, x), Math.max(PIN_ROOM / 2, (layerRef.current?.clientWidth ?? x) - PIN_ROOM / 2))
        next.set(t.id, { ...p, x, y: p.y - oy })
      }
    }
    setPositions((prev) => (samePositions(prev, next) ? prev : next))
  }, [threads, openId, pinsVisible, leaving, tick, layerRef])

  return (
    <>
      {threads.map((t) => {
        const pos = positions.get(t.id)
        if (!leaving.has(t.id) || !pos || pos.clipped) return null
        return (
          <LeavingPin
            key={t.id}
            thread={t}
            x={pos.x}
            y={pos.y}
            onGone={() => {
              gone(t.id)
            }}
          />
        )
      })}
      {shown.map((t) => {
        const pos = positions.get(t.id)
        // Scrolled out of its container: hidden, unless its thread is open.
        if (!pos || (pos.clipped && t.id !== openId)) return null
        // Being carried to a new spot: the pin under the pointer stands in for it (Placement).
        if (t.id === carriedId) return null
        return <Pin key={t.id} thread={t} position={pos} />
      })}
    </>
  )
}

/** A pin at a document position, with a popover beside it. Shared by threads and the new-comment draft. */
export function PinFrame({
  x,
  y,
  open,
  detached,
  pin,
  children,
  onClose,
  dragging,
  color,
}: {
  x: number
  y: number
  open: boolean
  detached?: boolean
  /** The pin is being dragged: the popover hides (but stays mounted, so the drag goes on) until it's dropped. */
  dragging?: boolean
  pin: ReactNode
  children?: ReactNode
  onClose?: () => void
  /** The person's pin colour, 1 to 8 (see `pinColor`). Paints the pin, its stem and its point. */
  color?: number
}) {
  const { popoverSlot } = useReview()
  const ref = useRef<HTMLDivElement>(null)
  const popoverRef = useRef<HTMLDivElement>(null)
  const pinSize = useRef(32)
  useLayoutEffect(() => {
    // The pin's size comes from the --rc-pin-size variable; read it once rendered.
    const pinEl = ref.current?.firstElementChild
    if (pinEl instanceof HTMLElement && pinEl.offsetHeight) pinSize.current = pinEl.offsetHeight
  })
  const pos = usePopoverPosition(ref, popoverRef, open, pinSize.current)

  function onKeyDown(e: KeyboardEvent) {
    if (e.key === "Escape" && onClose) {
      e.preventDefault()
      onClose()
    }
  }

  return (
    <div
      ref={ref}
      className="rc-pin-frame"
      data-detached={detached || undefined}
      // left/top, not transform: a transform would trap the fixed popover inside the frame.
      style={{
        left: Math.round(x),
        top: Math.round(y),
        ...(color ? ({ "--rc-pin-color": `var(--rc-pin-${String(color)})` } as CSSProperties) : {}),
      }}
    >
      {pin}
      {/* The exact spot the pin marks. The pin stands above it on a short stem. */}
      <span className="rc-pin-point" aria-hidden="true" />
      {open && popoverSlot
        ? createPortal(
            // The dialog role and label come from the React Aria Dialog inside.
            <div
              ref={popoverRef}
              className="rc-popover"
              data-dragging={dragging || undefined}
              // Transparent (not hidden) until measured, so it never flashes in the wrong
              // place and autoFocus inside it still works.
              style={pos ? { left: pos.left, top: pos.top } : { opacity: 0, pointerEvents: "none" }}
              onKeyDown={onKeyDown}
            >
              {children}
            </div>,
            popoverSlot
          )
        : null}
    </div>
  )
}

/**
 * The swing: a pin hangs on to its point like a map pin. Moving right, its
 * head lags behind and tilts left, then springs back upright when the
 * pointer slows or stops. A damped spring toward a tilt set by the pointer's
 * speed, drawn each frame through the --rc-swing variable (no re-render).
 * Used while dragging a pin and while carrying one to a new spot.
 */
export function useSwing(pinRef: RefObject<HTMLElement | null>) {
  const swing = useRef({ angle: 0, vel: 0, speed: 0, lastX: 0, lastT: 0, frame: 0, active: false })
  const run = useCallback(() => {
    const s = swing.current
    if (s.frame) return
    const step = () => {
      s.speed *= 0.85 // the push fades when the pointer stops
      const target = Math.max(-SWING_MAX, Math.min(SWING_MAX, -s.speed * SWING_PER_SPEED))
      s.vel = (s.vel + (target - s.angle) * 0.14) * 0.78
      s.angle += s.vel
      const settled = !s.active && Math.abs(s.angle) < 0.1 && Math.abs(s.vel) < 0.1
      if (settled) s.angle = 0
      pinRef.current?.style.setProperty("--rc-swing", `${s.angle.toFixed(2)}deg`)
      s.frame = settled ? 0 : requestAnimationFrame(step)
    }
    s.frame = requestAnimationFrame(step)
  }, [pinRef])
  useEffect(
    () => () => {
      cancelAnimationFrame(swing.current.frame)
    },
    []
  )
  return {
    start() {
      swing.current.active = true
    },
    /** The pointer moved: push the swing by its speed. */
    push(clientX: number) {
      if (prefersReducedMotion()) return
      const s = swing.current
      const now = performance.now()
      if (s.lastT) {
        const dt = Math.max(1, now - s.lastT)
        s.speed = s.speed * 0.6 + ((clientX - s.lastX) / dt) * 0.4
      }
      s.lastX = clientX
      s.lastT = now
      run()
    },
    /** Let the pin settle upright. */
    end() {
      swing.current.active = false
      swing.current.lastT = 0
    },
  }
}

/** Pointer handlers that drag a thread's pin; spread them on any element that grabs it. */
export interface PinDragHandlers {
  onPointerDown: (e: PointerEvent<HTMLElement>) => void
  onPointerMove: (e: PointerEvent<HTMLElement>) => void
  onPointerUp: (e: PointerEvent<HTMLElement>) => void
  onPointerCancel: () => void
}

/**
 * Dragging a pin, from the pin itself or from the Move handle in its thread.
 * The pin follows the pointer and is re-anchored where it's dropped. A press
 * that travels less than DRAG_THRESHOLD is a click: `consumeClick()` tells
 * the click handler whether a drag just ended, so it can ignore that click.
 */
function usePinDrag(threadId: string, from: { x: number; y: number }, pinRef: RefObject<HTMLElement | null>) {
  const { move, layerRef } = useReview()
  const drag = useRef<{ startX: number; startY: number; dragging: boolean } | null>(null)
  const justDragged = useRef(false)
  const [dragAt, setDragAt] = useState<{ x: number; y: number } | null>(null)
  // The glide at the start of a drag: drawn frame by frame toward wherever the pointer is now.
  // (A CSS transition restarts on every pointer move, so the pin stalled and then snapped.)
  const pointer = useRef({ x: 0, y: 0 })
  const glide = useRef<{ x: number; y: number; t0: number; frame: number } | null>(null)
  const stopGlide = useCallback(() => {
    if (glide.current) cancelAnimationFrame(glide.current.frame)
    glide.current = null
  }, [])
  useEffect(() => stopGlide, [stopGlide])

  const swing = useSwing(pinRef)

  function startGlide() {
    if (prefersReducedMotion()) return
    const g = { x: from.x, y: from.y, t0: performance.now(), frame: 0 }
    glide.current = g
    const step = (now: number) => {
      if (glide.current !== g) return
      const t = Math.min(1, (now - g.t0) / GLIDE_MS)
      const k = 1 - (1 - t) ** 3 // ease-out
      setDragAt({ x: g.x + (pointer.current.x - g.x) * k, y: g.y + (pointer.current.y - g.y) * k })
      if (t < 1) g.frame = requestAnimationFrame(step)
      else glide.current = null
    }
    g.frame = requestAnimationFrame(step)
  }

  const handlers: PinDragHandlers = {
    onPointerDown(e) {
      if (e.button !== 0) return
      drag.current = { startX: e.clientX, startY: e.clientY, dragging: false }
      // Optional: test DOMs (jsdom) have no pointer capture.
      e.currentTarget.setPointerCapture?.(e.pointerId)
    },
    onPointerMove(e) {
      const d = drag.current
      if (!d) return
      if (!d.dragging && Math.hypot(e.clientX - d.startX, e.clientY - d.startY) < DRAG_THRESHOLD) return
      const o = layerOrigin(layerRef.current)
      pointer.current = { x: e.pageX - o.x, y: e.pageY - o.y }
      if (!d.dragging) {
        d.dragging = true
        swing.start()
        startGlide()
      }
      swing.push(e.clientX)
      if (!glide.current) setDragAt(pointer.current)
    },
    onPointerUp(e) {
      const d = drag.current
      drag.current = null
      stopGlide()
      swing.end()
      if (e.currentTarget.hasPointerCapture?.(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId)
      if (!d?.dragging) return
      justDragged.current = true
      const el = pageElementAt(document, e.clientX, e.clientY)
      if (!el) {
        setDragAt(null)
        return
      }
      move(threadId, anchorAt(el, e.clientX, e.clientY))
        .catch(() => {
          // move() shows the error near the toolbar.
        })
        .finally(() => {
          setDragAt(null)
        })
    },
    onPointerCancel() {
      drag.current = null
      stopGlide()
      swing.end()
      setDragAt(null)
    },
  }

  function consumeClick(): boolean {
    const was = justDragged.current
    justDragged.current = false
    return was
  }

  return { dragAt, handlers, consumeClick }
}

function Pin({ thread, position }: { thread: Thread; position: ResolvedPosition }) {
  const { openId, setOpenId, freshIds } = useReview()
  const open = openId === thread.id
  const buttonRef = useRef<HTMLButtonElement>(null)
  const { dragAt, handlers, consumeClick } = usePinDrag(thread.id, position, buttonRef)

  const close = useCallback(() => {
    setOpenId(null)
    buttonRef.current?.focus()
    // A resolved thread's pin disappears on close: keep focus in the tool, on the comments list button.
    requestAnimationFrame(() => {
      if (!buttonRef.current?.isConnected) focusToolbar()
    })
  }, [setOpenId])

  const x = dragAt?.x ?? position.x
  const y = dragAt?.y ?? position.y
  const author = thread.comments[0]?.author.name ?? "Someone"
  // A short snippet tells apart one person's pins now that pins carry no number.
  const first = (thread.comments[0]?.body || (thread.comments[0]?.images?.length ? "Picture" : "")).replace(/\s+/g, " ").trim()
  const snippet = first.length > 40 ? `${first.slice(0, 40).trimEnd()}…` : first
  const replies = thread.comments.length - 1

  return (
    <PinFrame
      x={x}
      y={y}
      open={open}
      detached={position.detached}
      onClose={close}
      dragging={dragAt !== null}
      color={pinColor(thread.comments[0]?.author.id ?? "")}
      pin={
        <button
          ref={buttonRef}
          type="button"
          className="rc-pin"
          data-dragging={dragAt ? true : undefined}
          data-resolved={thread.resolved || undefined}
          data-fresh={freshIds.has(thread.id) || undefined}
          aria-expanded={open}
          aria-label={`Comment by ${author}${snippet ? `: ${snippet}` : ""}${replies > 0 ? `, ${String(replies)} ${replies === 1 ? "reply" : "replies"}` : ""}${thread.resolved ? ", resolved" : ""}`}
          title={`${author}. Open the comment. Drag to move the pin.`}
          {...handlers}
          onClick={() => {
            if (consumeClick()) return
            setOpenId(open ? null : thread.id)
          }}
        >
          <span aria-hidden="true">{initials(author)}</span>
          {/* How many comments the thread has, once someone has replied. The label above says it in words. */}
          {thread.comments.length > 1 ? (
            <span className="rc-pin-count" aria-hidden="true">
              {thread.comments.length > 99 ? "99+" : thread.comments.length}
            </span>
          ) : null}
        </button>
      }
    >
      <ThreadView
        thread={thread}
        detached={position.detached}
        autoFocusReply
        onClose={close}
        moveHandle={{ ...handlers, consumeClick }}
      />
    </PinFrame>
  )
}
