import type { CommentsAdapter, UpdatesTransport } from "open-website-feedback-core"
import { enableShadowDOM } from "@react-stately/flags"
import { createRoot } from "react-dom/client"
import type { ReviewTheme } from "./context.js"
import { ReviewComments } from "./ReviewComments.js"

/*
 * Mounts the overlay into a shadow root, for the script-tag build
 * (docs/design.md, section 10): page CSS can't reach the overlay, and the
 * overlay's CSS can't leak into the page. Theme it with `theme`, or by
 * setting --rc-* variables on `[data-rc-host]` (rules on the host beat
 * :host defaults).
 */

export interface MountOptions {
  adapter: CommentsAdapter
  transport?: UpdatesTransport
  pageKey?: string
  /** The package's overlay.css as text (the script-tag build inlines it). */
  css: string
  /** "rike" (default), "neutral" or "auto"; see ReviewComments. */
  theme?: ReviewTheme
  /**
   * Where the bundled Outfit files are served, ending in "/". A shadow root
   * can't load fonts, so @font-face goes into the page, under a family name
   * of its own ("rc-outfit"). Only the default theme uses it.
   */
  fontBaseUrl?: string
}

/** Inside the shadow root: reset what the host would otherwise pass down by inheritance. */
const SHADOW_RESET = `
.rc-root { all: initial; display: block; font-family: var(--rc-font); font-size: var(--rc-font-size);
  line-height: var(--rc-line-height); color: var(--rc-fg); }
`

/** In the page: only the cursor while placing or carrying a pin, which has to style the page itself (copied from overlay.css; a test keeps them equal). */
export const PAGE_CSS = `
html[data-rc-placing],
html[data-rc-placing] * {
  cursor:
    url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='32' height='32'%3E%3Cpath d='M8 1H24V17H8Z' fill='%23da0097' stroke='white' stroke-width='2'/%3E%3Cpath d='M13 24H19V30H13Z' fill='%23da0097' stroke='white' stroke-width='2'/%3E%3Cpath d='M15 16H17V25H15Z' fill='%23da0097'/%3E%3C/svg%3E")
      16 27,
    crosshair !important;
}

html[data-rc-placing="neutral"],
html[data-rc-placing="neutral"] * {
  cursor:
    url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='32' height='32'%3E%3Ccircle cx='16' cy='9' r='8' fill='%230b57d0' stroke='white' stroke-width='2'/%3E%3Ccircle cx='16' cy='27' r='3' fill='%230b57d0' stroke='white' stroke-width='2'/%3E%3Cpath d='M15 16H17V25H15Z' fill='%230b57d0'/%3E%3C/svg%3E")
      16 27,
    crosshair !important;
}

html[data-rc-carrying],
html[data-rc-carrying] * {
  cursor: none !important;
}
`

/** The same faces as fonts.css, with absolute URLs. */
function fontCss(base: string): string {
  const face = (file: string, range: string) =>
    `@font-face{font-family:"rc-outfit";font-style:normal;font-display:swap;font-weight:100 900;` +
    `src:url("${base}${file}") format("woff2");unicode-range:${range}}`
  return (
    face(
      "outfit-latin-wght-normal.woff2",
      "U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD"
    ) +
    face(
      "outfit-latin-ext-wght-normal.woff2",
      "U+0100-02BA,U+02BD-02C5,U+02C7-02CC,U+02CE-02D7,U+02DD-02FF,U+0304,U+0308,U+0329,U+1D00-1DBF,U+1E00-1E9F,U+1EF2-1EFF,U+2020,U+20A0-20AB,U+20AD-20C0,U+2113,U+2C60-2C7F,U+A720-A7FF"
    )
  )
}

export function mountReviewComments({ adapter, transport, pageKey, css, theme = "rike", fontBaseUrl }: MountOptions): () => void {
  // React Aria's press, focus and outside-click handling, made shadow-root aware.
  enableShadowDOM()
  const host = document.createElement("div")
  host.setAttribute("data-rc-host", "")
  host.setAttribute("data-rc-theme", theme)
  // Inline !important beats any page rule: nothing may turn the host into a containing
  // block for the overlay's fixed parts (transform, filter, contain) or hide it.
  for (const [prop, value] of [
    ["display", "block"],
    ["position", "static"],
    ["transform", "none"],
    ["filter", "none"],
    ["backdrop-filter", "none"],
    ["perspective", "none"],
    ["contain", "none"],
    ["container-type", "normal"],
    ["will-change", "auto"],
    ["content-visibility", "visible"],
    ["visibility", "visible"],
    ["opacity", "1"],
    ["width", "0"],
    ["height", "0"],
    ["margin", "0"],
    ["padding", "0"],
  ] as const)
    host.style.setProperty(prop, value, "important")
  document.body.appendChild(host)
  const shadow = host.attachShadow({ mode: "open" })
  const style = document.createElement("style")
  style.textContent = css + SHADOW_RESET
  shadow.appendChild(style)
  const container = document.createElement("div")
  shadow.appendChild(container)

  const pageStyle = document.createElement("style")
  pageStyle.setAttribute("data-rc-page-style", "")
  pageStyle.textContent = PAGE_CSS + (theme === "rike" && fontBaseUrl ? fontCss(fontBaseUrl) : "")
  document.head.appendChild(pageStyle)

  const root = createRoot(container)
  root.render(<ReviewComments adapter={adapter} transport={transport} pageKey={pageKey} container={container} theme={theme} />)
  return () => {
    root.unmount()
    host.remove()
    pageStyle.remove()
  }
}
