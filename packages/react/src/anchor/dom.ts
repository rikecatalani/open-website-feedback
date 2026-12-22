/*
 * Pin anchoring in the browser: from a point on the page to an Anchor, and
 * back.
 *
 * Adapted from Liveblocks' examples/nextjs-comments-overlay, lib/coords.ts
 * (https://github.com/liveblocks/liveblocks), Copyright 2021-present
 * Liveblocks, licensed under the Apache License 2.0
 * (https://www.apache.org/licenses/LICENSE-2.0). Changes: strict TypeScript; stable hooks first
 * (data-comment-target, id, data-testid), each selector checked to match
 * exactly one element; a page-position fallback; an element label for
 * exports; overlay elements skipped via data-rc-root.
 */
import type { Anchor } from "open-website-feedback-core"

/** The overlay's root in the page, or the shadow host of the script-tag build. */
const OVERLAY = "[data-rc-root], [data-rc-host]"
const MAX_SELECTORS = 5

/** True when the element is part of the comments overlay itself. */
export function isOverlayElement(el: Element | null): boolean {
  return Boolean(el?.closest(OVERLAY))
}

function cssString(value: string) {
  return `"${value.replace(/["\\]/g, "\\$&")}"`
}

function matchesOnly(selector: string, el: Element): boolean {
  try {
    const found = el.ownerDocument.querySelectorAll(selector)
    return found.length === 1 && found[0] === el
  } catch {
    return false
  }
}

function nthChildStep(el: Element): string {
  const parent = el.parentElement
  const tag = el.tagName.toLowerCase()
  if (!parent) return tag
  const index = Array.prototype.indexOf.call(parent.children, el) + 1
  return `${tag}:nth-child(${String(index)})`
}

/** A selector for `el`'s own stable hook, if it has one that is unique. */
function stableSelector(el: Element): string | null {
  const target = el.getAttribute("data-comment-target")
  if (target) {
    const s = `[data-comment-target=${cssString(target)}]`
    if (matchesOnly(s, el)) return s
  }
  if (el.id) {
    const s = `#${CSS.escape(el.id)}`
    if (matchesOnly(s, el)) return s
  }
  const testId = el.getAttribute("data-testid")
  if (testId) {
    const s = `[data-testid=${cssString(testId)}]`
    if (matchesOnly(s, el)) return s
  }
  return null
}

/**
 * Selectors for `el`, most stable first:
 * its own hook, a path from the nearest ancestor with a hook, and a full
 * nth-child path from <body>. Only selectors that find exactly `el` are kept.
 */
export function selectorsFor(el: Element): { selectors: string[]; stable: boolean } {
  const out: string[] = []
  const own = stableSelector(el)
  if (own) out.push(own)

  const steps: string[] = []
  let current: Element | null = el
  let anchoredPath: string | null = null
  while (current && current.tagName.toLowerCase() !== "body") {
    if (current !== el && !anchoredPath) {
      const hook = stableSelector(current)
      if (hook) anchoredPath = [hook, ...steps.slice().reverse()].join(" > ")
    }
    steps.push(nthChildStep(current))
    current = current.parentElement
  }
  if (anchoredPath) out.push(anchoredPath)
  out.push(["body", ...steps.reverse()].join(" > "))

  const unique = [...new Set(out)].filter((s) => matchesOnly(s, el)).slice(0, MAX_SELECTORS)
  return { selectors: unique, stable: Boolean(own) }
}

/** Short text for exports: aria-label, alt, or the first words. Never inside data-comment-private. */
export function labelFor(el: Element): string | undefined {
  if (el.closest("[data-comment-private]")) return undefined
  const text =
    el.getAttribute("aria-label") ??
    el.getAttribute("alt") ??
    el.getAttribute("title") ??
    (el as HTMLElement).innerText ??
    el.textContent ??
    ""
  const clean = text.replace(/\s+/g, " ").trim()
  return clean ? clean.slice(0, 80) : undefined
}

/** Builds an anchor for a point (client coordinates) on an element. */
export function anchorAt(el: Element, clientX: number, clientY: number): Anchor {
  const win = el.ownerDocument.defaultView ?? window
  const rect = el.getBoundingClientRect()
  const { selectors, stable } = selectorsFor(el)
  const ratio = (offset: number, size: number) => (size > 0 ? Math.min(1, Math.max(0, offset / size)) : 0.5)
  const anchor: Anchor = {
    selectors,
    stable,
    x: ratio(clientX - rect.left, rect.width),
    y: ratio(clientY - rect.top, rect.height),
    pageX: clientX + win.scrollX,
    pageY: clientY + win.scrollY,
    viewportWidth: win.innerWidth,
  }
  const label = labelFor(el)
  if (label) anchor.label = label
  return anchor
}

/** The page element under a point, ignoring the overlay. */
export function pageElementAt(doc: Document, clientX: number, clientY: number): Element | null {
  for (const el of doc.elementsFromPoint(clientX, clientY)) {
    if (!isOverlayElement(el) && el !== doc.documentElement) return el
  }
  return null
}

export interface ResolvedPosition {
  /** Document coordinates (px). */
  x: number
  y: number
  /** True when no selector matched and the stored page position is used. */
  detached: boolean
  /** True when the spot is scrolled out of view inside a scrolling container (the pin hides). */
  clipped?: boolean
}

/** True when a viewport point lies outside an ancestor that clips its content (scroll containers). */
function clippedByAncestor(el: Element, clientX: number, clientY: number): boolean {
  const win = el.ownerDocument.defaultView
  for (let a = el.parentElement; a && a !== el.ownerDocument.body && a !== el.ownerDocument.documentElement; a = a.parentElement) {
    const style = win?.getComputedStyle(a)
    if (!style || (style.overflowX === "visible" && style.overflowY === "visible")) continue
    const r = a.getBoundingClientRect()
    // 1 px of slack for points on the very edge.
    if (clientX < r.left - 1 || clientX > r.right + 1 || clientY < r.top - 1 || clientY > r.bottom + 1) return true
  }
  return false
}

/** Where an anchor sits now: on its element if found and visible, else its stored page position. */
export function resolveAnchor(anchor: Anchor, doc: Document = document): ResolvedPosition {
  const win = doc.defaultView ?? window
  for (const selector of anchor.selectors) {
    let el: Element | null = null
    try {
      el = doc.querySelector(selector)
    } catch {
      continue
    }
    if (el && el.getClientRects().length > 0) {
      const rect = el.getBoundingClientRect()
      const cx = rect.left + rect.width * anchor.x
      const cy = rect.top + rect.height * anchor.y
      return {
        x: cx + win.scrollX,
        y: cy + win.scrollY,
        detached: false,
        clipped: clippedByAncestor(el, cx, cy),
      }
    }
  }
  return { x: anchor.pageX, y: anchor.pageY, detached: true }
}
