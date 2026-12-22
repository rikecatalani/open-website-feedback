import {
  CommentsError,
  createPollingTransport,
  DEFAULT_POLL_MS,
  type CommentsAdapter,
  type Thread,
  type UpdatesTransport,
} from "open-website-feedback-core"
import { useCallback, useEffect, useRef, useState } from "react"

export type ThreadsStatus =
  /** First load in progress. */
  | "loading"
  /** Up to date as of the last check. */
  | "ready"
  /** The first load failed: nothing to show. */
  | "error"
  /** A later check failed: showing what was loaded before. */
  | "stale"

export interface ThreadsState {
  threads: Thread[]
  status: ThreadsStatus
  /** When the threads were last loaded. */
  loadedAt: Date | null
  /** Why the last load failed (e.g. "passcode_required"), or null. */
  errorCode: CommentsError["code"] | null
  /** Load again now (after a write, or from a Retry button). */
  refresh: () => Promise<void>
}

/**
 * Polling for the browser: every `intervalMs` while the tab is visible, and
 * when it regains focus or becomes visible again.
 */
export function createBrowserPollingTransport(intervalMs = DEFAULT_POLL_MS): UpdatesTransport {
  return createPollingTransport({
    intervalMs,
    isActive: () => document.visibilityState === "visible",
    onWake(wake) {
      window.addEventListener("focus", wake)
      document.addEventListener("visibilitychange", wake)
      return () => {
        window.removeEventListener("focus", wake)
        document.removeEventListener("visibilitychange", wake)
      }
    },
  })
}

/**
 * The page's threads, listed on load and whenever the transport signals a
 * change.
 */
export function useThreads(adapter: CommentsAdapter, pageKey: string, transport: UpdatesTransport): ThreadsState {
  const [threads, setThreads] = useState<Thread[]>([])
  const [status, setStatus] = useState<ThreadsStatus>("loading")
  const [loadedAt, setLoadedAt] = useState<Date | null>(null)
  const [errorCode, setErrorCode] = useState<CommentsError["code"] | null>(null)
  const hasLoaded = useRef(false)
  // Ignore answers from an older request (page changed or a newer refresh).
  const requestId = useRef(0)

  const refresh = useCallback(async () => {
    const id = ++requestId.current
    try {
      const next = await adapter.listThreads({ pageKey })
      if (id !== requestId.current) return
      hasLoaded.current = true
      setThreads(next)
      setStatus("ready")
      setErrorCode(null)
      setLoadedAt(new Date())
    } catch (err) {
      if (id !== requestId.current) return
      const code = err instanceof CommentsError ? err.code : "unavailable"
      setErrorCode(code)
      // Locked out (passcode needed): what was shown before isn't shown any more.
      if (code === "passcode_required" || code === "forbidden") {
        hasLoaded.current = false
        setThreads([])
      }
      setStatus(hasLoaded.current ? "stale" : "error")
    }
  }, [adapter, pageKey])

  useEffect(() => {
    hasLoaded.current = false
    setThreads([])
    setStatus("loading")
    void refresh()
    const stop = transport.watch(pageKey, () => {
      void refresh()
    })
    return () => {
      requestId.current++
      stop()
    }
  }, [pageKey, transport, refresh])

  return { threads, status, loadedAt, errorCode, refresh }
}
