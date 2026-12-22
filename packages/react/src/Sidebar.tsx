import { exportThreads, initials, pinColor, type Thread } from "open-website-feedback-core"
import { useEffect, useRef, useState, type CSSProperties } from "react"
import { Button, Disclosure, DisclosurePanel, Heading } from "react-aria-components"
import { resolveAnchor } from "./anchor/dom.js"
import { prefersReducedMotion, useReview } from "./context.js"
import { CloseIcon } from "./icons.js"
import { PasscodeForm } from "./PasscodeForm.js"
import { relativeTime } from "./time.js"

/**
 * Every thread on the page, so each comment can be reached without hunting
 * for its pin. Open threads first; resolved ones behind a toggle.
 */
export function Sidebar({ onClose }: { onClose: () => void }) {
  const { threads, status, setOpenId, loadedAt, refresh, pageKey, errorCode } = useReview()
  const [showResolved, setShowResolved] = useState(false)
  const [copied, setCopied] = useState<"idle" | "done" | "failed">("idle")
  const headingRef = useRef<HTMLHeadingElement>(null)

  useEffect(() => {
    headingRef.current?.focus()
  }, [])

  const open = threads.filter((t) => !t.resolved)
  const resolved = threads.filter((t) => t.resolved)

  function show(t: Thread) {
    setOpenId(t.id)
    const pos = resolveAnchor(t.anchor)
    window.scrollTo({ top: Math.max(0, pos.y - window.innerHeight / 3), behavior: prefersReducedMotion() ? "auto" : "smooth" })
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(
        exportThreads(threads, { format: "markdown", includeResolved: true, title: `Comments on ${pageKey}` })
      )
      setCopied("done")
    } catch {
      setCopied("failed")
    }
  }

  return (
    <aside
      className="rc-sidebar"
      aria-labelledby="rc-sidebar-heading"
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          e.preventDefault()
          onClose()
        }
      }}
    >
      <div className="rc-sidebar-header">
        <h2 id="rc-sidebar-heading" ref={headingRef} tabIndex={-1} className="rc-sidebar-title">
          Comments on this page
        </h2>
        <Button className="rc-icon-button" aria-label="Close comments list" onPress={onClose}>
          <CloseIcon />
        </Button>
      </div>

      {status === "loading" ? (
        <p className="rc-hint" role="status">
          Loading comments…
        </p>
      ) : null}
      {errorCode === "passcode_required" ? <PasscodeForm /> : null}
      {status === "error" && errorCode !== "passcode_required" ? (
        <div className="rc-notice" role="alert">
          <p>{errorCode === "forbidden" ? "This website isn't set up for comments." : "Comments couldn't load."}</p>
          <Button className="rc-button rc-button-small" onPress={() => void refresh()}>
            Try again
          </Button>
        </div>
      ) : null}
      {status === "stale" && loadedAt ? (
        <p className="rc-hint" role="status">
          Couldn&apos;t check for new comments. Showing comments from {loadedAt.toLocaleTimeString(undefined, { timeStyle: "short" })}.
        </p>
      ) : null}

      {status !== "loading" && status !== "error" && threads.length === 0 ? (
        <p className="rc-empty">
          No comments on this page yet. Choose <strong>Add comment</strong>, then click the part of the page you want to comment on.
        </p>
      ) : null}

      <ThreadList threads={open} onShow={show} />

      {resolved.length > 0 ? (
        <Disclosure isExpanded={showResolved} onExpandedChange={setShowResolved} className="rc-disclosure">
          <Heading level={3} className="rc-disclosure-heading">
            <Button slot="trigger" className="rc-link-button">
              {showResolved ? "Hide resolved" : "Show resolved"} ({resolved.length})
            </Button>
          </Heading>
          <DisclosurePanel>
            <ThreadList threads={resolved} onShow={show} />
          </DisclosurePanel>
        </Disclosure>
      ) : null}

      {threads.length > 0 ? (
        <div className="rc-sidebar-footer">
          <Button className="rc-button rc-button-small" onPress={() => void copy()}>
            Copy as Markdown
          </Button>
          <span role="status" className="rc-hint">
            {copied === "done" ? "Copied" : copied === "failed" ? "Couldn't copy. Try again." : ""}
          </span>
        </div>
      ) : null}
    </aside>
  )
}

function ThreadList({
  threads,
  onShow,
}: {
  threads: Thread[]
  onShow: (t: Thread) => void
}) {
  if (!threads.length) return null
  return (
    <ul className="rc-thread-list">
      {threads.map((t) => {
        const first = t.comments[0]
        const replies = t.comments.length - 1
        return (
          <li key={t.id}>
            <Button
              className="rc-thread-item"
              data-resolved={t.resolved || undefined}
              onPress={() => {
                onShow(t)
              }}
            >
              <span
                className="rc-thread-initials"
                aria-hidden="true"
                style={{ "--rc-pin-color": `var(--rc-pin-${String(pinColor(first?.author.id ?? ""))})` } as CSSProperties}
              >
                {initials(first?.author.name ?? "")}
              </span>
              <span className="rc-thread-summary">
                <span className="rc-comment-meta">
                  <span className="rc-comment-author">{first?.author.name}</span>{" "}
                  <span className="rc-muted">{first ? relativeTime(first.createdAt) : ""}</span>
                </span>
                {/* A comment may be only pictures. */}
                <span className="rc-thread-snippet">{first?.body || (first?.images?.length ? "Picture" : "")}</span>
                <span className="rc-muted">
                  {replies > 0 ? `${String(replies)} ${replies === 1 ? "reply" : "replies"}` : "No replies"}
                  {t.resolved ? " · Resolved" : ""}
                </span>
              </span>
            </Button>
          </li>
        )
      })}
    </ul>
  )
}
