import { splitLinks, type Comment, type Thread } from "open-website-feedback-core"
import { useId, useState } from "react"
import { Button, Dialog, Heading } from "react-aria-components"
import { Composer } from "./Composer.js"
import { useReview } from "./context.js"
import { CheckIcon, CloseIcon, MoveIcon, ReopenIcon } from "./icons.js"
import { CommentPictures } from "./Pictures.js"
import type { PinDragHandlers } from "./Pins.js"
import { fullTime, relativeTime } from "./time.js"

export function CommentView({ comment }: { comment: Comment }) {
  return (
    <li className="rc-comment">
      <p className="rc-comment-meta">
        <span className="rc-comment-author">{comment.author.name}</span>{" "}
        <time dateTime={comment.createdAt} title={fullTime(comment.createdAt)} className="rc-muted">
          {relativeTime(comment.createdAt)}
        </time>
      </p>
      {/* Plain text: text nodes and http(s) links, line breaks kept by CSS. Never HTML. A comment with pictures may have none. */}
      {comment.body ? (
        <p className="rc-comment-body">
          {splitLinks(comment.body).map((part, i) =>
            part.type === "link" ? (
              <a key={i} href={part.href} target="_blank" rel="noopener noreferrer nofollow" className="rc-link">
                {part.text}
                <span className="rc-visually-hidden"> (opens in a new tab)</span>
              </a>
            ) : (
              part.text
            )
          )}
        </p>
      ) : null}
      {comment.images?.length ? <CommentPictures images={comment.images} authorName={comment.author.name} /> : null}
    </li>
  )
}

export interface ThreadViewProps {
  thread: Thread
  /** Shown when the pin couldn't find its element. */
  detached?: boolean
  autoFocusReply?: boolean
  /** Closes the popover (the visible Close button). */
  onClose?: () => void
  /** Lets the Move handle drag the pin. Without it, Move only starts a click-to-place move. */
  moveHandle?: PinDragHandlers & { consumeClick: () => boolean }
}

/**
 * A thread as a React Aria Dialog (labelled by its heading): its comments,
 * resolve / reopen, move, and a reply box.
 */
export function ThreadView({ thread, detached, autoFocusReply, onClose, moveHandle }: ThreadViewProps) {
  const { reply, setResolved, startMove } = useReview()
  const [resolveError, setResolveError] = useState(false)
  const [busy, setBusy] = useState(false)
  const author = thread.comments[0]?.author.name
  // Labelled by id, not React Aria's title slot: the slot lookup fails inside a shadow root.
  const titleId = useId()

  async function toggleResolved() {
    if (busy) return
    setBusy(true)
    setResolveError(false)
    try {
      await setResolved(thread.id, !thread.resolved)
    } catch {
      setResolveError(true)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog className="rc-thread" aria-labelledby={titleId}>
      <div className="rc-thread-header">
        <Heading id={titleId} level={2} className="rc-thread-title">
          Comment
          {/* The name is in the thread just below; screen readers get it in the dialog's name too. */}
          {author ? <span className="rc-visually-hidden"> by {author}</span> : null}
          {thread.resolved ? (
            <span className="rc-badge">
              <span className="rc-visually-hidden">, </span>Resolved
            </span>
          ) : null}
        </Heading>
        <div className="rc-thread-actions">
          <Button className="rc-button rc-button-small" onPress={() => void toggleResolved()} isPending={busy}>
            {thread.resolved ? <ReopenIcon /> : <CheckIcon />}
            {thread.resolved ? "Reopen" : "Resolve"}
          </Button>
          {!thread.resolved ? (
            // Drag it to carry the pin to a new spot. A click (or Enter) starts a move instead:
            // the next click on the page, or Enter on the focused element, places the pin.
            // A native button, not React Aria's: its press handling would take over the pointer events.
            <button
              type="button"
              className="rc-icon-button rc-icon-button-small rc-move-handle"
              aria-label="Move pin"
              title="Drag to move the pin, or click and then click the new spot"
              {...(moveHandle
                ? {
                    onPointerDown: moveHandle.onPointerDown,
                    onPointerMove: moveHandle.onPointerMove,
                    onPointerUp: moveHandle.onPointerUp,
                    onPointerCancel: moveHandle.onPointerCancel,
                  }
                : {})}
              onClick={() => {
                if (moveHandle?.consumeClick()) return
                startMove(thread.id)
              }}
            >
              <MoveIcon />
            </button>
          ) : null}
          {onClose ? (
            <Button className="rc-icon-button rc-icon-button-small" aria-label="Close" onPress={onClose}>
              <CloseIcon />
            </Button>
          ) : null}
        </div>
      </div>
      {resolveError ? (
        <p className="rc-error" role="alert">
          {thread.resolved ? "Couldn't reopen the comment. Try again." : "Couldn't resolve the comment. Try again."}
        </p>
      ) : null}
      {thread.resolved && thread.resolvedBy ? <p className="rc-hint">Resolved by {thread.resolvedBy}</p> : null}
      {detached ? (
        <p className="rc-hint rc-notice">This part of the page has changed. The pin shows where the comment was first placed.</p>
      ) : null}
      <ol className="rc-comments">
        {thread.comments.map((c) => (
          <CommentView key={c.id} comment={c} />
        ))}
      </ol>
      <Composer kind="reply" autoFocus={autoFocusReply} onSubmit={(body, author, images) => reply(thread.id, body, author, images)} />
    </Dialog>
  )
}
