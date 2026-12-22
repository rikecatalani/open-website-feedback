import {
  combineTransports,
  createBrowserPollingTransport,
  createHttpAdapter,
  createMemoryAdapter,
  type CommentsAdapter,
  type Thread,
  type UpdatesTransport,
} from "open-website-feedback"

/*
 * Demo storage. With VITE_RC_API (or ?rc-api=) set, the demo talks to the
 * comments API (the local server in apps/api, on the local-file store);
 * ?rc-key= picks the project. Without it, the memory adapter saved to this
 * browser's localStorage.
 */
const KEY = "rc-demo:threads"
const params = new URLSearchParams(window.location.search)
const api = params.get("rc-api") ?? import.meta.env.VITE_RC_API
const projectKey = params.get("rc-key") ?? import.meta.env.VITE_RC_KEY ?? "pk_demo"
const pollMs = Number(params.get("rc-poll") ?? import.meta.env.VITE_RC_POLL_MS ?? 20_000)

function storage() {
  try {
    return window.localStorage
  } catch {
    return undefined
  }
}

function load(): Thread[] {
  try {
    const raw = localStorage.getItem(KEY)
    return raw ? (JSON.parse(raw) as Thread[]) : []
  } catch {
    return []
  }
}

function makeDemo(): { adapter: CommentsAdapter; transport: UpdatesTransport; mode: "api" | "memory" } {
  if (api) {
    return {
      adapter: createHttpAdapter({ baseUrl: api, projectKey, storage: storage() }),
      transport: createBrowserPollingTransport(pollMs),
      mode: "api",
    }
  }
  const memory = createMemoryAdapter({
    initial: load(),
    // A short delay so loading states are visible, as with a real server.
    latencyMs: 150,
    onChange(threads) {
      try {
        localStorage.setItem(KEY, JSON.stringify(threads))
      } catch {
        // Storage full or blocked: comments last until reload.
      }
    },
  })
  // The memory adapter's own change signal, plus the usual polling as a safety net.
  return { adapter: memory, transport: combineTransports(memory.transport, createBrowserPollingTransport(pollMs)), mode: "memory" }
}

export const demo = makeDemo()

export function resetDemo() {
  try {
    localStorage.removeItem(KEY)
  } catch {
    // ignore
  }
  window.location.reload()
}
