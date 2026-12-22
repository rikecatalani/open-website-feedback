import type { Anchor, Author, CommentsAdapter, ImageInput, KeyValueStorage } from "open-website-feedback-core"
import type { Thread } from "open-website-feedback-core"
import { createContext, useContext, type RefObject } from "react"
import type { ThreadsState } from "./useThreads.js"

/** A short message near the toolbar, optionally with one action (e.g. Undo). */
export interface Notice {
  message: string
  tone?: "info" | "error"
  action?: { label: string; run: () => void }
}

export interface ReviewActions {
  /** Saves the display name the first time someone writes. */
  saveName: (name: string) => Author
  /** `images`: pictures already uploaded with the adapter's `uploadImage`. */
  createThread: (anchor: Anchor, body: string, author: Author, images?: ImageInput[]) => Promise<Thread>
  reply: (threadId: string, body: string, author: Author, images?: ImageInput[]) => Promise<void>
  /** Resolves (with an Undo notice) or reopens a thread. */
  setResolved: (threadId: string, resolved: boolean) => Promise<void>
  move: (threadId: string, anchor: Anchor) => Promise<void>
  /** Keyboard-friendly move: the next click or Enter re-places the thread's pin. */
  startMove: (threadId: string) => void
  notify: (notice: Notice | null) => void
  /** Moves focus to the toolbar when the focused control has gone away. */
  focusToolbar: () => void
}

/** The overlay's look: Rike Design System (the default), the quiet neutral one, or "auto", which matches the page. */
export type ReviewTheme = "rike" | "neutral" | "auto"

export interface ReviewContextValue extends ThreadsState, ReviewActions {
  adapter: CommentsAdapter
  theme: ReviewTheme
  pageKey: string
  storage: KeyValueStorage | undefined
  /** Null until the person gives a name. */
  author: Author | null
  /** Each thread's place in creation order (1, 2, 3…), for Tab order only. Never shown: pins show initials. */
  order: Map<string, number>
  /** Threads that arrived from others since the page loaded: their pins pulse once. */
  freshIds: Set<string>
  /** The thread whose popover is open. */
  openId: string | null
  setOpenId: (id: string | null) => void
  /** Whether pins are shown on the page. */
  pinsVisible: boolean
  /** The thread whose pin is being carried to a new spot after a click on Move: its own pin hides meanwhile. */
  carriedId: string | null
  /** The layer pins are drawn in; its document offset is subtracted from pin positions. */
  layerRef: RefObject<HTMLDivElement | null>
  /** The last element of the overlay: popovers render here, so they paint above everything else. */
  popoverSlot: HTMLDivElement | null
}

export const ReviewContext = createContext<ReviewContextValue | null>(null)

export function useReview(): ReviewContextValue {
  const value = useContext(ReviewContext)
  if (!value) throw new Error("useReview must be used inside <ReviewComments>")
  return value
}

/**
 * Finds an element of the overlay, which may live in the page or, for the
 * script-tag build, inside a shadow root on a `[data-rc-host]` element.
 */
export function overlayQuery<T extends Element = HTMLElement>(selector: string): T | null {
  const inPage = document.querySelector<T>(`[data-rc-root] ${selector}`)
  if (inPage) return inPage
  for (const host of document.querySelectorAll("[data-rc-host]")) {
    const found = host.shadowRoot?.querySelector<T>(selector)
    if (found) return found
  }
  return null
}

/** Focus the comments-list button in the toolbar (a stable place to land). */
export function focusToolbar() {
  overlayQuery(".rc-count-button")?.focus()
}

/** The focused element, looking inside shadow roots. */
export function deepActiveElement(): Element | null {
  let el = document.activeElement
  while (el?.shadowRoot?.activeElement) el = el.shadowRoot.activeElement
  return el
}

/** True when the person asked for less motion. */
export function prefersReducedMotion(): boolean {
  return typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches
}

/** The document position of the pin layer, to turn page coordinates into layer coordinates. */
export function layerOrigin(layer: HTMLElement | null): { x: number; y: number } {
  if (!layer) return { x: 0, y: 0 }
  const r = layer.getBoundingClientRect()
  return { x: r.left + window.scrollX, y: r.top + window.scrollY }
}
