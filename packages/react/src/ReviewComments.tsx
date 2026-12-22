import {
  CommentsError,
  getAuthor,
  getGuestId,
  pageKeyFromPath,
  setAuthorName,
  type Author,
  type CommentsAdapter,
  type KeyValueStorage,
  type UpdatesTransport,
} from "open-website-feedback-core"
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react"
import { createPortal } from "react-dom"
import { Button, ToggleButton, Toolbar } from "react-aria-components"
import { focusToolbar, ReviewContext, type Notice, type ReviewContextValue, type ReviewTheme } from "./context.js"
import { AddCommentIcon, CloseIcon, EyeIcon, EyeOffIcon, ListIcon } from "./icons.js"
import { usePageStyle } from "./match-page.js"
import { tuckThreadIntoPin } from "./farewell.js"
import { Pins } from "./Pins.js"
import { Placement, type PlacementState } from "./Placement.js"
import { Sidebar } from "./Sidebar.js"
import { createBrowserPollingTransport, useThreads } from "./useThreads.js"

export interface ReviewCommentsProps {
  /** Where comments are stored: memory, the HTTP service, or your own. */
  adapter: CommentsAdapter
  /**
   * How changes by others reach this page. Defaults to polling every 20 s while
   * the tab is visible and on focus. Combine with a live transport via
   * `combineTransports`.
   */
  transport?: UpdatesTransport
  /** Which page the comments belong to. Defaults to the URL path without a trailing slash. */
  pageKey?: string
  /** Where the guest id, name and show/hide choice are kept. Defaults to localStorage. */
  storage?: KeyValueStorage
  /** Open the comments list on load. */
  defaultSidebarOpen?: boolean
  /**
   * Where the overlay renders. Defaults to document.body. The script-tag
   * build passes an element inside a shadow root.
   */
  container?: Element
  /**
   * The look. "rike" (the default) is Rike Design System: Outfit, black and
   * white, square corners and magenta pins. "neutral" is quieter: system
   * font, rounded corners and a blue accent. "auto" matches the page: its
   * background, text, font, main button and corners, in light and dark.
   * With any of them, --rc-* CSS variables override any part of it.
   */
  theme?: ReviewTheme
}

const VISIBLE_KEY = "rc:pins-visible"

function defaultStorage(): KeyValueStorage | undefined {
  try {
    return window.localStorage
  } catch {
    return undefined
  }
}

/*
 * Client-side navigation (pushState / replaceState / popstate) changes the
 * page key. History methods are wrapped once, while anyone is listening.
 */
const pathListeners = new Set<() => void>()
let restoreHistory: (() => void) | null = null

/**
 * Notifies after the current task. Routers (Next.js among them) call
 * pushState from inside a React insertion effect, where a state update is an
 * error ("useInsertionEffect must not schedule updates"). Found on a Next.js
 * App Router site.
 */
function notifyPath() {
  queueMicrotask(() => {
    pathListeners.forEach((l) => {
      l()
    })
  })
}

function subscribePath(onChange: () => void) {
  pathListeners.add(onChange)
  if (!restoreHistory) {
    const push = history.pushState
    const replace = history.replaceState
    history.pushState = function (this: History, ...args: Parameters<History["pushState"]>) {
      push.apply(this, args)
      notifyPath()
    }
    history.replaceState = function (this: History, ...args: Parameters<History["replaceState"]>) {
      replace.apply(this, args)
      notifyPath()
    }
    window.addEventListener("popstate", notifyPath)
    restoreHistory = () => {
      history.pushState = push
      history.replaceState = replace
      window.removeEventListener("popstate", notifyPath)
    }
  }
  return () => {
    pathListeners.delete(onChange)
    if (pathListeners.size === 0 && restoreHistory) {
      restoreHistory()
      restoreHistory = null
    }
  }
}

function usePathname(): string {
  return useSyncExternalStore(subscribePath, () => window.location.pathname, () => "/")
}

/**
 * Pinned review comments on the current page: a toolbar, pins, threads and
 * a comments list. Render it once, near the root of the app, in the browser.
 */
export function ReviewComments(props: ReviewCommentsProps) {
  // Portals need document.body: render nothing on the server and on the first client pass.
  const [mounted, setMounted] = useState(false)
  useEffect(() => {
    setMounted(true)
  }, [])
  return mounted ? <ReviewCommentsClient {...props} /> : null
}

function ReviewCommentsClient({
  adapter,
  transport: transportProp,
  pageKey: pageKeyProp,
  storage: storageProp,
  defaultSidebarOpen = false,
  container,
  theme = "rike",
}: ReviewCommentsProps) {
  const layerRef = useRef<HTMLDivElement>(null)
  const [popoverSlot, setPopoverSlot] = useState<HTMLDivElement | null>(null)
  const storage = useMemo(() => storageProp ?? defaultStorage(), [storageProp])
  const transport = useMemo(() => transportProp ?? createBrowserPollingTransport(), [transportProp])
  const pathname = usePathname()
  const pageStyle = usePageStyle(theme === "auto", pathname)
  const pageKey = pageKeyProp ?? pageKeyFromPath(pathname)
  const threadsState = useThreads(adapter, pageKey, transport)
  const { threads, refresh } = threadsState

  const [author, setAuthor] = useState<Author | null>(() => getAuthor(storage))
  const [openId, setOpenId] = useState<string | null>(null)
  const [sidebarOpen, setSidebarOpen] = useState(defaultSidebarOpen)
  const [placement, setPlacement] = useState<PlacementState>({ mode: "idle" })
  const [notice, setNotice] = useState<Notice | null>(null)
  const [pinsVisible, setPinsVisible] = useState(() => {
    try {
      return storage?.getItem(VISIBLE_KEY) !== "false"
    } catch {
      return true
    }
  })

  // A new page: close what belonged to the old one.
  useEffect(() => {
    setOpenId(null)
    setPlacement({ mode: "idle" })
    setNotice(null)
  }, [pageKey])

  const order = useMemo(() => {
    const sorted = [...threads].sort((a, b) => a.createdAt.localeCompare(b.createdAt))
    return new Map(sorted.map((t, i) => [t.id, i + 1]))
  }, [threads])

  // Threads that appear after the first load and weren't written here pulse once.
  const seen = useRef<Set<string> | null>(null)
  const ownIds = useRef(new Set<string>())
  const [freshIds, setFreshIds] = useState<Set<string>>(new Set())
  useEffect(() => {
    seen.current = null
  }, [pageKey])
  useEffect(() => {
    if (threadsState.status === "loading") return
    if (!seen.current) {
      seen.current = new Set(threads.map((t) => t.id))
      return
    }
    const arrived = threads.filter((t) => !seen.current?.has(t.id) && !ownIds.current.has(t.id)).map((t) => t.id)
    threads.forEach((t) => seen.current?.add(t.id))
    if (arrived.length) setFreshIds(new Set(arrived))
  }, [threads, threadsState.status])

  /** A write refused for a lost passcode session: reload, so the list shows the passcode form at once. */
  async function guard<T>(write: Promise<T>): Promise<T> {
    try {
      return await write
    } catch (err) {
      if (err instanceof CommentsError && err.code === "passcode_required") void refresh()
      throw err
    }
  }

  const actor = useCallback((): Author => author ?? { id: getGuestId(storage), name: "A reviewer" }, [author, storage])

  const setResolved = async (threadId: string, resolved: boolean) => {
    await guard(adapter.updateThread({ threadId, resolved, actor: actor() }))
    if (resolved) {
      tuckThreadIntoPin()
      setOpenId(null)
      setNotice({
        message: "Comment resolved.",
        action: {
          label: "Undo",
          run: () => {
            setNotice(null)
            void adapter
              .updateThread({ threadId, resolved: false, actor: actor() })
              .then(refresh)
              .catch(() => {
                setNotice({ tone: "error", message: "Couldn't reopen the comment. Try again from the comments list." })
              })
          },
        },
      })
      requestAnimationFrame(focusToolbar)
    }
    await refresh()
  }

  const value: ReviewContextValue = {
    theme,
    ...threadsState,
    adapter,
    pageKey,
    storage,
    author,
    carriedId: placement.mode === "moving" || placement.mode === "landing" ? placement.threadId : null,
    order,
    freshIds,
    openId,
    setOpenId,
    pinsVisible,
    layerRef,
    popoverSlot,
    saveName: (name) => {
      const next = { id: getGuestId(storage), name: setAuthorName(storage, name) }
      setAuthor(next)
      return next
    },
    createThread: async (anchor, body, who, images) => {
      const thread = await guard(
        adapter.createThread({
          pageKey,
          pageUrl: window.location.origin + window.location.pathname,
          anchor,
          body,
          author: who,
          ...(images?.length ? { images } : {}),
        })
      )
      ownIds.current.add(thread.id)
      await refresh()
      return thread
    },
    reply: async (threadId, body, who, images) => {
      await guard(adapter.addComment({ threadId, body, author: who, ...(images?.length ? { images } : {}) }))
      await refresh()
    },
    setResolved,
    move: async (threadId, anchor) => {
      try {
        await guard(adapter.updateThread({ threadId, anchor, actor: actor() }))
      } catch (err) {
        setNotice({ tone: "error", message: "Couldn't move the pin. It's back where it was. Try again." })
        throw err
      }
      await refresh()
    },
    startMove: (threadId) => {
      setOpenId(null)
      setPlacement({ mode: "moving", threadId })
    },
    notify: setNotice,
    focusToolbar,
  }

  const placing = placement.mode === "placing" || placement.mode === "moving"
  const openCount = threads.filter((t) => !t.resolved).length

  function togglePins() {
    const next = !pinsVisible
    setPinsVisible(next)
    if (!next) setOpenId(null)
    try {
      storage?.setItem(VISIBLE_KEY, String(next))
    } catch {
      // Storage blocked: the choice lasts until reload.
    }
  }

  const placingHint =
    placement.mode === "moving"
      ? "Click the new spot for the pin. Press Esc to cancel."
      : "Click the spot you want to comment on. Press Esc to cancel."

  return (
    <ReviewContext.Provider value={value}>
      {createPortal(
        <div
          data-rc-root=""
          // In a shadow root the host carries the theme, so page overrides on [data-rc-host] still apply.
          data-rc-theme={container && container.getRootNode() instanceof ShadowRoot ? undefined : theme}
          className="rc-root"
        >
          {pageStyle ? <style>{pageStyle}</style> : null}
          {placing ? <div className="rc-dim" aria-hidden="true" /> : null}
          <div className="rc-layer" ref={layerRef}>
            <Pins />
            <Placement state={placement} onChange={setPlacement} />
          </div>

          {/* React Aria Toolbar: one Tab stop, arrow keys move between the buttons. */}
          <Toolbar className="rc-toolbar" aria-label="Review comments">
            <ToggleButton
              className="rc-icon-button rc-add-button"
              isSelected={placement.mode === "placing" || placement.mode === "draft"}
              onChange={() => {
                setOpenId(null)
                setPlacement(placement.mode === "idle" ? { mode: "placing" } : { mode: "idle" })
              }}
            >
              {/* title: a hover name for mouse users (the buttons are icon-only). */}
              <span className="rc-icon" title="Add comment">
                <AddCommentIcon />
              </span>
              <span className="rc-visually-hidden">Add comment</span>
            </ToggleButton>
            <ToggleButton className="rc-icon-button" isSelected={!pinsVisible} onChange={togglePins}>
              <span className="rc-icon" title="Hide pins">
                {pinsVisible ? <EyeIcon /> : <EyeOffIcon />}
              </span>
              <span className="rc-visually-hidden">Hide pins</span>
            </ToggleButton>
            <Button
              className="rc-icon-button rc-count-button"
              aria-expanded={sidebarOpen}
              onPress={() => {
                setSidebarOpen((v) => !v)
              }}
            >
              <span className="rc-icon" title="Comments on this page">
                <ListIcon />
              </span>
              <span className="rc-visually-hidden">Comments on this page,</span>
              <span className="rc-count">{openCount}</span>
              <span className="rc-visually-hidden">open</span>
            </Button>
          </Toolbar>

          <div className="rc-visually-hidden" role="status" aria-live="polite">
            {placing ? `${placingHint.replace("Press Esc", "Or move focus to it and press Enter. Press Escape")}` : ""}
          </div>
          {placing ? (
            <p className="rc-placing-hint" aria-hidden="true">
              {placingHint}
            </p>
          ) : null}

          {threadsState.errorCode === "passcode_required" && !sidebarOpen ? (
            <p className="rc-toolbar-notice" role="status">
              Enter the passcode to see comments.{" "}
              <Button
                className="rc-link-button"
                onPress={() => {
                  setSidebarOpen(true)
                }}
              >
                Enter passcode
              </Button>
            </p>
          ) : threadsState.status === "error" && !sidebarOpen ? (
            <p className="rc-toolbar-notice" role="alert">
              {threadsState.errorCode === "forbidden"
                ? "This website isn't set up for comments."
                : "Comments couldn't load."}{" "}
              <Button className="rc-link-button" onPress={() => void refresh()}>
                Try again
              </Button>
            </p>
          ) : notice && !placing ? (
            <div className="rc-toolbar-notice rc-toast" role={notice.tone === "error" ? "alert" : "status"}>
              <span>{notice.message}</span>
              {notice.action ? (
                <Button className="rc-link-button" onPress={notice.action.run}>
                  {notice.action.label}
                </Button>
              ) : null}
              <Button
                className="rc-icon-button rc-icon-button-small"
                aria-label="Dismiss"
                onPress={() => {
                  setNotice(null)
                  focusToolbar()
                }}
              >
                <CloseIcon />
              </Button>
            </div>
          ) : null}

          {sidebarOpen ? (
            <Sidebar
              onClose={() => {
                setSidebarOpen(false)
                requestAnimationFrame(focusToolbar)
              }}
            />
          ) : null}
          <div className="rc-popover-slot" ref={setPopoverSlot} />
        </div>,
        container ?? document.body
      )}
    </ReviewContext.Provider>
  )
}
