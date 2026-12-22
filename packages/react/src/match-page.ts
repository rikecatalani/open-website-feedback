import { useEffect, useState } from "react"

/*
 * The "auto" theme: reads the page's own style (background, text, font, main
 * button) and turns it into --rc-* values. It reads computed styles only, so
 * it works the same with a design system, a CSS framework or plain CSS.
 * Every colour that carries text is checked for contrast and corrected.
 * Whatever it can't read stays as in the neutral theme, and your own --rc-*
 * rules still win. See docs/design.md, "Matching the page".
 */

type Rgb = readonly [number, number, number]
interface Rgba {
  rgb: Rgb
  alpha: number
}

const WHITE: Rgb = [255, 255, 255]
const BLACK: Rgb = [0, 0, 0]
const NEAR_BLACK: Rgb = [24, 24, 27]
const OVERLAY = "[data-rc-root], [data-rc-host]"
/** Text elements to read before stopping: enough for a page's main font, cheap on a long one. */
const MAX_TEXT = 400
const MAX_BUTTONS = 300

let canvas: CanvasRenderingContext2D | null | undefined

/** Any computed colour as sRGB. Browsers report oklch(), lab() and color() as they are, so those go through a canvas. */
export function parseColor(value: string): Rgba | null {
  const m = /^rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:\s*[,/]\s*([\d.]+)(%?))?\s*\)$/.exec(value)
  if (m) {
    const alpha = m[4] === undefined ? 1 : Number(m[4]) / (m[5] ? 100 : 1)
    return { rgb: [Number(m[1]), Number(m[2]), Number(m[3])], alpha }
  }
  if (!value || value === "transparent") return null
  if (canvas === undefined) {
    const el = document.createElement("canvas")
    el.width = el.height = 1
    canvas = el.getContext("2d", { willReadFrequently: true })
  }
  if (!canvas) return null
  canvas.clearRect(0, 0, 1, 1)
  canvas.fillStyle = "rgba(0, 0, 0, 0)"
  canvas.fillStyle = value
  canvas.fillRect(0, 0, 1, 1)
  const [r = 0, g = 0, b = 0, a = 0] = canvas.getImageData(0, 0, 1, 1).data
  return { rgb: [r, g, b], alpha: a / 255 }
}

function luminance(rgb: Rgb): number {
  const [r, g, b] = rgb.map((v) => {
    const c = v / 255
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  }) as [number, number, number]
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

export function contrast(a: Rgb, b: Rgb): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number]
  return (hi + 0.05) / (lo + 0.05)
}

/** `amount` of `a` over `b`, 0 to 1. */
function mix(a: Rgb, b: Rgb, amount: number): Rgb {
  return [0, 1, 2].map((i) => Math.round((a[i] ?? 0) * amount + (b[i] ?? 0) * (1 - amount))) as unknown as Rgb
}

/** The faintest mix of the text colour into the background, from `start` up, that reaches `ratio` on it (and on `also`). */
function mixTo(fg: Rgb, bg: Rgb, start: number, ratio: number, also = bg): Rgb {
  for (let amount = start; amount < 1; amount += 0.04) {
    const c = mix(fg, bg, amount)
    if (contrast(c, bg) >= ratio && contrast(c, also) >= ratio) return c
  }
  return fg
}

const readable = (on: Rgb): Rgb => (contrast(WHITE, on) >= contrast(BLACK, on) ? WHITE : BLACK)
const css = (rgb: Rgb) => `rgb(${rgb.join(" ")})`
const chroma = (rgb: Rgb) => (Math.max(...rgb) - Math.min(...rgb)) / 255
const same = (a: Rgb, b: Rgb) => Math.max(...a.map((v, i) => Math.abs(v - (b[i] ?? 0)))) < 12

function opaque(el: Element): Rgb | null {
  const c = parseColor(getComputedStyle(el).backgroundColor)
  return c && c.alpha > 0.95 ? c.rgb : null
}

/** The page's background: the innermost wrapper that covers the whole page, else body, else html. */
function readBackground(): Rgb | null {
  const { body, documentElement: html } = document
  let found = opaque(body) ?? opaque(html)
  const page = body.getBoundingClientRect()
  let level: Element[] = [body]
  for (let depth = 0; depth < 5 && page.height > 0; depth++) {
    const wrapper = level
      .flatMap((el) => [...el.children])
      .filter((el) => {
        if (el.matches(OVERLAY)) return false
        // Closed menus and dialogs often cover the page unseen, and open ones aren't the page.
        const s = getComputedStyle(el)
        if (s.visibility === "hidden" || s.opacity === "0" || s.position === "fixed") return false
        const box = el.getBoundingClientRect()
        return box.width >= window.innerWidth * 0.95 && box.height >= Math.max(page.height * 0.9, window.innerHeight * 0.9)
      })
    if (!wrapper.length) break
    for (const el of wrapper) found = opaque(el) ?? found
    level = wrapper
  }
  return found
}

function heaviest(weights: Map<string, number>): string | undefined {
  return [...weights].sort((a, b) => b[1] - a[1])[0]?.[0]
}

/** The font and colour most of the page's text uses: a wrapper often sets them, not body. */
function readText(): { font?: string; size?: number; colours: string[] } {
  const fonts = new Map<string, number>()
  const sizes = new Map<string, number>()
  const colours = new Map<string, number>()
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
  let read = 0
  while (read < MAX_TEXT && walker.nextNode()) {
    const length = walker.currentNode.nodeValue?.trim().length ?? 0
    const el = walker.currentNode.parentElement
    if (!length || !el || el.closest(`${OVERLAY}, script, style, noscript, template, pre, code, svg, h1, h2, h3`)) continue
    const s = getComputedStyle(el)
    if (s.display === "none" || s.visibility === "hidden") continue
    read++
    for (const [map, key] of [
      [fonts, s.fontFamily],
      [sizes, s.fontSize],
      [colours, s.color],
    ] as const)
      map.set(key, (map.get(key) ?? 0) + length)
  }
  const size = parseFloat(heaviest(sizes) ?? "")
  return {
    font: heaviest(fonts),
    size: Number.isFinite(size) ? size : undefined,
    colours: [...colours].sort((a, b) => b[1] - a[1]).map(([c]) => c),
  }
}

interface ButtonStyle {
  bg: Rgb
  fg: Rgb | null
  radius: number
}

/**
 * The page's main button: among filled, button-sized controls, the look used
 * most, with colourful ones ahead of grey ones. A plain button with only an
 * outline still tells how round corners are.
 */
function readButton(pageBg: Rgb): { main?: ButtonStyle; radius?: number } {
  const looks = new Map<string, { style: ButtonStyle; score: number }>()
  let outlined: number | undefined
  const controls = document.querySelectorAll<HTMLElement>("button, [role='button'], input[type='submit'], a[href]")
  let read = 0
  for (const el of controls) {
    if (read >= MAX_BUTTONS) break
    if (el.closest(OVERLAY) || el.matches(":disabled, [aria-disabled='true']")) continue
    read++
    const box = el.getBoundingClientRect()
    if (box.height < 22 || box.height > 84 || box.width < 44 || box.width > 520) continue
    const s = getComputedStyle(el)
    if (s.visibility === "hidden" || s.opacity === "0") continue
    const radius = Math.min(parseFloat(s.borderTopLeftRadius) || 0, box.height / 2)
    const bg = opaque(el)
    // The browser's own unstyled button says nothing about the page.
    if (s.borderTopStyle === "outset") continue
    if (!bg || contrast(bg, pageBg) < 1.6) {
      if (outlined === undefined && parseFloat(s.borderTopWidth) > 0) outlined = radius
      continue
    }
    const key = css(bg)
    const look = looks.get(key) ?? { style: { bg, fg: parseColor(s.color)?.rgb ?? null, radius }, score: 0 }
    look.score += 1 + chroma(bg) * 3
    looks.set(key, look)
  }
  const main = [...looks.values()].sort((a, b) => b.score - a.score)[0]?.style
  return { main, radius: main?.radius ?? outlined }
}

/** The page's style as --rc-* values. */
export function readPageStyle(): Record<string, string> {
  const text = readText()
  const colours = [...text.colours, getComputedStyle(document.body).color]
    .map((c) => parseColor(c)?.rgb)
    .filter((c): c is Rgb => Boolean(c))
  const textColour = colours[0] ?? BLACK
  // No background colour found (a picture, a gradient, or none set): the text tells whether the page is dark.
  const bg = readBackground() ?? (luminance(textColour) > 0.5 ? NEAR_BLACK : WHITE)
  const fg = colours.find((c) => contrast(c, bg) >= 7) ?? readable(bg)
  const dark = luminance(bg) < luminance(fg)
  const { main, radius } = readButton(bg)

  let accent = main?.bg
  if (!accent) {
    const link = [...document.querySelectorAll("a[href]")].find((el) => !el.closest(OVERLAY))
    const colour = link ? parseColor(getComputedStyle(link).color)?.rgb : undefined
    accent = colour && chroma(colour) > 0.2 ? colour : fg
  }
  // Too faint against the panel to mark a button or a focus ring: use the text colour.
  if (contrast(accent, bg) < 3) accent = fg
  const accentFg = main?.fg && same(accent, main.bg) && contrast(main.fg, accent) >= 4.5 ? main.fg : readable(accent)

  const subtle = mix(fg, bg, 0.06)
  const vars: Record<string, string> = {
    "--rc-bg": css(bg),
    "--rc-bg-subtle": css(subtle),
    "--rc-fg": css(fg),
    "--rc-fg-muted": css(mixTo(fg, bg, 0.6, 4.6, subtle)),
    "--rc-border": css(mix(fg, bg, 0.18)),
    "--rc-border-strong": css(mixTo(fg, bg, 0.4, 3.1)),
    "--rc-edge": css(mix(fg, bg, dark ? 0.28 : 0.18)),
    "--rc-accent": css(accent),
    "--rc-accent-fg": css(accentFg),
    "--rc-link": css(contrast(accent, bg) >= 4.5 ? accent : fg),
    "--rc-focus": css(accent),
    "--rc-danger": contrast([179, 38, 30], bg) >= 4.5 ? "#b3261e" : contrast([255, 180, 171], bg) >= 4.5 ? "#ffb4ab" : css(fg),
  }
  if (text.font) vars["--rc-font"] = text.font
  // In px, from the page's own text: rem would be tiny where html is set to 62.5%.
  if (text.size) vars["--rc-font-size"] = `${String(Math.min(16, Math.max(14, Math.round(text.size * 0.9))))}px`
  if (radius !== undefined) {
    // A pill's radius would swallow a panel's corners.
    vars["--rc-radius"] = `${String(Math.min(14, Math.round(radius)))}px`
    vars["--rc-pin-radius"] = radius < 1 ? "0px" : "50%"
  }
  return vars
}

function toCss(vars: Record<string, string>): string {
  const body = Object.entries(vars)
    .map(([k, v]) => `${k}:${v}`)
    .join(";")
  // No specificity in the page, and :host in the shadow root, so your own --rc-* rules win.
  return `:where(.rc-root[data-rc-theme="auto"]){${body}}:host([data-rc-theme="auto"]){${body}}`
}

/** What wrappers inside <body> use to switch between light and dark. On <html> and <body> any attribute counts. */
const WRAPPER_ATTRIBUTES = ["class", "data-theme", "data-mode", "data-color-mode", "data-color-scheme"]
/** When to read again after the first time, in ms: styles and app content often arrive after the script. */
const SETTLE = [1500, 4000, 10_000]

/** The page's style as CSS, kept up to date when the page switches between light and dark or `path` changes. Null when off. */
export function usePageStyle(on: boolean, path: string): string | null {
  const [style, setStyle] = useState<string | null>(null)
  useEffect(() => {
    if (!on) return
    const observer = new MutationObserver(() => {
      later()
    })
    const read = () => {
      for (const el of document.querySelectorAll("body > *, body > * > *"))
        if (!el.closest(OVERLAY)) observer.observe(el, { attributes: true, attributeFilter: WRAPPER_ATTRIBUTES })
      try {
        setStyle(toCss(readPageStyle()))
      } catch {
        // Never let the look stop the comments: the neutral values stay.
      }
    }
    let timer: number | undefined
    // After any colour transition has finished.
    const later = () => {
      window.clearTimeout(timer)
      timer = window.setTimeout(read, 400)
    }
    read()
    const settle = SETTLE.map((ms) => window.setTimeout(read, ms))
    if (document.readyState !== "complete") window.addEventListener("load", read, { once: true })
    for (const el of [document.documentElement, document.body]) observer.observe(el, { attributes: true })
    // jsdom and very old browsers have no matchMedia.
    const scheme = typeof window.matchMedia === "function" ? window.matchMedia("(prefers-color-scheme: dark)") : undefined
    scheme?.addEventListener("change", later)
    return () => {
      window.clearTimeout(timer)
      settle.forEach((id) => {
        window.clearTimeout(id)
      })
      window.removeEventListener("load", read)
      observer.disconnect()
      scheme?.removeEventListener("change", later)
    }
  }, [on, path])
  return on ? style : null
}
