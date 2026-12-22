/*
 * How the browser learns that a page's comments may have changed. Kept
 * apart from the adapter (where comments are stored) so either can change
 * on its own: polling now, WebSockets in Vercel Functions as a later option
 * (docs/design.md, section 5). A transport only signals; the UI then lists
 * again through the adapter.
 */

export interface UpdatesTransport {
  /** Calls `onChange` whenever the page may have changed. Returns a stop function. */
  watch(pageKey: string, onChange: () => void): () => void
}

/** Timer and wake-up hooks, injected so core needs no DOM. */
export interface PollingTransportOptions {
  /** Default 20 000 ms (between 15 and 30 s keeps requests low and comments fresh). */
  intervalMs?: number
  /** Skip ticks while this returns false (e.g. the tab is hidden). */
  isActive?: () => boolean
  /** Subscribe to "check now" moments (e.g. the tab regains focus). Returns an unsubscribe function. */
  onWake?: (wake: () => void) => () => void
  setInterval?: (fn: () => void, ms: number) => unknown
  clearInterval?: (id: unknown) => void
}

export const DEFAULT_POLL_MS = 20_000

interface TimerGlobals {
  setInterval(fn: () => void, ms: number): unknown
  clearInterval(id: unknown): void
}

/** Polls on an interval while active, and once on every wake-up. */
export function createPollingTransport(options: PollingTransportOptions = {}): UpdatesTransport {
  const g = globalThis as unknown as TimerGlobals
  const every = options.setInterval ?? ((fn, ms) => g.setInterval(fn, ms))
  const stop = options.clearInterval ?? ((id) => {
    g.clearInterval(id)
  })
  const active = options.isActive ?? (() => true)
  return {
    watch(_pageKey, onChange) {
      const timer = every(() => {
        if (active()) onChange()
      }, options.intervalMs ?? DEFAULT_POLL_MS)
      const offWake = options.onWake?.(() => {
        if (active()) onChange()
      })
      return () => {
        stop(timer)
        offWake?.()
      }
    },
  }
}

/** Combines transports, e.g. polling as a safety net under a live one. */
export function combineTransports(...transports: UpdatesTransport[]): UpdatesTransport {
  return {
    watch(pageKey, onChange) {
      const stops = transports.map((t) => t.watch(pageKey, onChange))
      return () => {
        stops.forEach((s) => {
          s()
        })
      }
    },
  }
}
