import { initials, pinColor, type Thread } from "open-website-feedback-core"
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react"
import { overlayQuery, prefersReducedMotion } from "./context.js"

/*
 * What happens on the page when a comment is resolved: its thread tucks into
 * the pin, a check draws in place of the initials, and the pin sinks into its
 * spot. All of it is a picture of what was there: the real thread and pin
 * are already gone, so focus, Undo and screen readers never wait for it.
 * With reduced motion there is none of it.
 */

/** How long a resolved pin takes to leave: the length of rc-done in overlay.css. */
const LEAVE_MS = 1150
const TUCK_MS = 190

/** The open thread shrinks into its pin. Call it just before the thread closes. */
export function tuckThreadIntoPin() {
  const thread = overlayQuery(".rc-popover")
  const pin = overlayQuery('.rc-pin[aria-expanded="true"]')
  if (!thread?.parentElement || !pin || typeof thread.animate !== "function" || prefersReducedMotion()) return
  const from = thread.getBoundingClientRect()
  const to = pin.getBoundingClientRect()
  const picture = thread.cloneNode(true) as HTMLElement
  picture.setAttribute("aria-hidden", "true")
  picture.inert = true
  picture.querySelectorAll("[id]").forEach((el) => {
    el.removeAttribute("id")
  })
  picture.style.animation = "none"
  picture.style.pointerEvents = "none"
  picture.style.transformOrigin = `${String(to.left + to.width / 2 - from.left)}px ${String(to.top + to.height / 2 - from.top)}px`
  thread.parentElement.append(picture)
  picture.scrollTop = thread.scrollTop
  const tuck = picture.animate([{ transform: "none" }, { transform: "scale(0.01)" }], {
    duration: TUCK_MS,
    easing: "cubic-bezier(0.5, 0, 0.8, 0.4)",
    fill: "forwards",
  })
  const remove = () => {
    picture.remove()
  }
  tuck.finished.then(remove, remove)
}

/**
 * The threads whose pins are on their way out: resolved just now, by anyone,
 * while their pin was on the page. One that was open leaves once it closes.
 */
export function useLeaving(threads: Thread[], openId: string | null, pinsVisible: boolean) {
  const wasResolved = useRef(new Map<string, boolean>())
  const wasOpen = useRef<string | null>(null)
  const due = useRef(new Set<string>())
  const [leaving, setLeaving] = useState<ReadonlySet<string>>(new Set())

  // Before the browser paints, so the pin is never missing for a frame.
  useLayoutEffect(() => {
    const go: string[] = []
    for (const t of threads) {
      const onPage = pinsVisible || t.id === openId || t.id === wasOpen.current
      if (!t.resolved) due.current.delete(t.id)
      else if (wasResolved.current.get(t.id) === false && onPage) due.current.add(t.id)
      if (t.id !== openId && due.current.delete(t.id)) go.push(t.id)
    }
    wasResolved.current = new Map(threads.map((t) => [t.id, t.resolved]))
    wasOpen.current = openId
    setLeaving((now) => {
      // Reopened (Undo), opened from the list, or on another page: its picture goes at once.
      const stay = [...now].filter((id) => id !== openId && wasResolved.current.get(id))
      if (stay.length === now.size && (!go.length || prefersReducedMotion())) return now
      return new Set(prefersReducedMotion() ? stay : [...stay, ...go])
    })
  }, [threads, openId, pinsVisible])

  const gone = (id: string) => {
    setLeaving((now) => new Set([...now].filter((other) => other !== id)))
  }
  return { leaving, gone }
}

/** The pin's last moment, drawn over where it stood. */
export function LeavingPin({ thread, x, y, onGone }: { thread: Thread; x: number; y: number; onGone: () => void }) {
  const done = useRef(onGone)
  done.current = onGone
  useEffect(() => {
    const id = window.setTimeout(() => {
      done.current()
    }, LEAVE_MS)
    return () => {
      window.clearTimeout(id)
    }
  }, [])
  const author = thread.comments[0]?.author
  return (
    <div
      className="rc-pin-frame rc-pin-leaving"
      aria-hidden="true"
      style={{ left: Math.round(x), top: Math.round(y), "--rc-pin-color": `var(--rc-pin-${String(pinColor(author?.id ?? ""))})` } as CSSProperties}
    >
      <span className="rc-pin">
        <span className="rc-pin-initials">{initials(author?.name ?? "Someone")}</span>
        <svg className="rc-pin-check" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.5">
          <path d="M5 12.5 10 17.5 19.5 7" pathLength="1" />
        </svg>
        {thread.comments.length > 1 ? <span className="rc-pin-count">{thread.comments.length > 99 ? "99+" : thread.comments.length}</span> : null}
      </span>
      <span className="rc-pin-point" />
      <span className="rc-sparks">
        {Array.from({ length: 8 }, (_, i) => (
          <i key={i} style={{ rotate: `${String(i * 45 + 22.5)}deg` }} />
        ))}
      </span>
    </div>
  )
}
