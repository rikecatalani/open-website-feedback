import { createBrowserPollingTransport, createHttpAdapter, mountReviewComments } from "open-website-feedback"
// overlay.css, not styles.css: fonts go into the page instead (embed.tsx).
import css from "open-website-feedback/overlay.css?inline"

/*
 * The script-tag build (docs/design.md, section 10):
 *   <script src=".../open-website-feedback.js" data-project-key="pk_…" data-api="https://…/api/v1"></script>
 * Bundled as one IIFE file by `pnpm build:embed`; the host test pages load
 * this entry directly through Vite in development.
 */
const script =
  (document.currentScript as HTMLScriptElement | null) ??
  document.querySelector<HTMLScriptElement>("script[data-project-key]")

const projectKey = script?.dataset.projectKey
const api = script?.dataset.api ?? new URL("/api/v1", script?.src ?? window.location.href).href
const pollSetting = Number(script?.dataset.pollMs)
// Anything missing, not a number or under a second falls back to 20 s.
const pollMs = Number.isFinite(pollSetting) && pollSetting >= 1000 ? pollSetting : 20_000
// data-theme="auto" matches the page, "neutral" is the quiet look; anything else is Rike Design System.
const asked = script?.dataset.theme
const theme = asked === "auto" || asked === "neutral" ? asked : "rike"
// The Outfit files sit next to the script (fonts/), unless data-font-base says where.
const fontBase = script?.dataset.fontBase ?? new URL("fonts/", script?.src || window.location.href).href
const fontBaseUrl = fontBase.endsWith("/") ? fontBase : `${fontBase}/`

function start() {
  if (!projectKey) {
    console.warn("Review comments: add data-project-key to the script tag.")
    return
  }
  // ?comments=off hides the tool, for clean screenshots.
  if (new URLSearchParams(window.location.search).get("comments") === "off") return
  mountReviewComments({
    adapter: createHttpAdapter({ baseUrl: api, projectKey, storage: safeStorage() }),
    transport: createBrowserPollingTransport(pollMs),
    // Tests keep their comments apart with ?rc-page=; otherwise the URL path.
    pageKey: new URLSearchParams(window.location.search).get("rc-page") ?? undefined,
    css,
    theme,
    fontBaseUrl,
  })
}

function safeStorage() {
  try {
    return window.localStorage
  } catch {
    return undefined
  }
}

if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start)
else start()
