import { CommentsError, LIMITS, type Author, type ImageInput } from "open-website-feedback-core"
import { useRef, useState, type ClipboardEvent, type DragEvent, type KeyboardEvent } from "react"
import { Button, FieldError, Form, Input, Label, Text, TextArea, TextField } from "react-aria-components"
import { useReview } from "./context.js"
import { PictureIcon } from "./icons.js"
import { PendingPictureList, usePendingPictures } from "./Pictures.js"
import { filesFrom, PICTURE_ACCEPT } from "./prepare-picture.js"

export interface ComposerProps {
  /** "comment" opens a new thread; "reply" answers one. Sets labels and the button. */
  kind: "comment" | "reply"
  /** Posts the text and any pictures (already uploaded). Throw to keep both and show an error. */
  onSubmit: (body: string, author: Author, images: ImageInput[]) => Promise<void>
  onCancel?: () => void
  autoFocus?: boolean
}

const WAIT_FOR_UPLOAD = "Wait for the picture to finish uploading."

/** Announce the remaining characters only when crossing these, not on every keystroke. */
function remainingAnnouncement(remaining: number): string {
  if (remaining <= 0) return "No characters left"
  if (remaining <= 20) return "20 or fewer characters left"
  if (remaining <= 100) return "100 or fewer characters left"
  return ""
}

/**
 * A plain-text comment box on React Aria's TextField. The first time someone
 * writes, it also asks for the name shown with their comments.
 * Ctrl/⌘ + Enter posts; Esc cancels. A failed send keeps the text and
 * offers "Try again" in place. When the adapter takes pictures, people can
 * paste one, drop one on the box, or choose "Add picture" (up to 4).
 */
export function Composer({ kind, onSubmit, onCancel, autoFocus }: ComposerProps) {
  const { author, saveName } = useReview()
  const [name, setName] = useState("")
  const [body, setBody] = useState("")
  const [nameError, setNameError] = useState<string | null>(null)
  const [bodyError, setBodyError] = useState<string | null>(null)
  const [sendError, setSendError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [dropping, setDropping] = useState(false)
  const nameRef = useRef<HTMLInputElement>(null)
  const bodyRef = useRef<HTMLTextAreaElement>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const addPictureRef = useRef<HTMLButtonElement>(null)
  const pictures = usePendingPictures()
  const needsName = !author
  const label = kind === "comment" ? "Comment" : "Reply"
  const remaining = LIMITS.bodyMax - body.length

  async function submit() {
    if (busy) return
    if (pictures.uploading) {
      // Post is disabled meanwhile; Ctrl/⌘+Enter gets here, so say why nothing happens.
      pictures.say(WAIT_FOR_UPLOAD)
      return
    }
    setNameError(null)
    setBodyError(null)
    setSendError(null)
    let who = author
    if (!who) {
      try {
        who = saveName(name)
      } catch (err) {
        setNameError(
          err instanceof CommentsError && err.code === "ai_name"
            ? "Use your own name, not an AI assistant's. If your name is Claude, add your surname."
            : "Add your name so others know who wrote this."
        )
        nameRef.current?.focus()
        return
      }
    }
    if (!body.trim() && !pictures.inputs.length) {
      setBodyError(kind === "comment" ? "Write a comment first." : "Write a reply first.")
      bodyRef.current?.focus()
      return
    }
    setBusy(true)
    try {
      await onSubmit(body, who, pictures.inputs)
      setBody("")
      pictures.clear()
    } catch (err) {
      if (err instanceof CommentsError && err.code === "too_long") setBodyError(err.message)
      else if (err instanceof CommentsError && err.code === "rate_limited")
        setSendError("You're posting very quickly. Wait a minute, then try again.")
      else if (err instanceof CommentsError && err.code === "passcode_required")
        setSendError("Your access has ended. Enter the passcode again in the comments list.")
      else
        setSendError(
          kind === "comment"
            ? "Couldn't post your comment. Check your connection and try again."
            : "Couldn't post your reply. Check your connection and try again."
        )
    } finally {
      setBusy(false)
    }
  }

  function onPaste(e: ClipboardEvent) {
    if (!pictures.enabled) return
    const files = filesFrom(e.clipboardData)
    if (!files.length) return
    // A picture, not text: keep it out of the text box.
    e.preventDefault()
    pictures.add(files)
  }

  function onDragOver(e: DragEvent) {
    if (!pictures.enabled || !e.dataTransfer.types.includes("Files")) return
    e.preventDefault()
    e.dataTransfer.dropEffect = "copy"
    setDropping(true)
  }

  function onDragLeave(e: DragEvent) {
    if (!(e.relatedTarget instanceof Node && e.currentTarget.contains(e.relatedTarget))) setDropping(false)
  }

  function onDrop(e: DragEvent) {
    if (!pictures.enabled) return
    e.preventDefault()
    setDropping(false)
    pictures.add(filesFrom(e.dataTransfer))
  }

  function onKeyDown(e: KeyboardEvent) {
    if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
      e.preventDefault()
      void submit()
    } else if (e.key === "Escape" && onCancel) {
      e.preventDefault()
      e.stopPropagation()
      onCancel()
    }
  }

  return (
    // Keys for the whole form (Ctrl/⌘+Enter, Esc), pasted and dropped pictures; React Aria's Form takes none of these.
    // Dropping is a shortcut: "Add picture" does the same from the keyboard.
    // eslint-disable-next-line jsx-a11y/no-static-element-interactions
    <div
      className="rc-composer-wrap"
      data-dropping={dropping || undefined}
      onKeyDown={onKeyDown}
      onPaste={onPaste}
      onDragOver={onDragOver}
      onDragLeave={onDragLeave}
      onDrop={onDrop}
    >
    <Form
      className="rc-composer"
      validationBehavior="aria"
      onSubmit={(e) => {
        e.preventDefault()
        void submit()
      }}
    >
      {needsName ? (
        <TextField
          className="rc-field"
          value={name}
          onChange={setName}
          maxLength={LIMITS.nameMax}
          autoComplete="name"
          autoFocus={autoFocus}
          isInvalid={Boolean(nameError)}
        >
          <Label>Your name</Label>
          <Input ref={nameRef} className="rc-input" />
          <Text slot="description" className="rc-hint">
            Shown with your comments. Saved in this browser.
          </Text>
          <FieldError className="rc-error">{nameError}</FieldError>
        </TextField>
      ) : null}
      <TextField
        className="rc-field"
        value={body}
        onChange={setBody}
        maxLength={LIMITS.bodyMax}
        autoFocus={autoFocus && !needsName}
        isInvalid={Boolean(bodyError)}
      >
        <Label className={kind === "reply" ? "rc-visually-hidden" : undefined}>{label}</Label>
        <TextArea
          ref={bodyRef}
          className="rc-input rc-textarea"
          rows={kind === "comment" ? 3 : 2}
          placeholder={kind === "reply" ? "Reply" : undefined}
        />
        <Text slot="description" className="rc-visually-hidden">
          Press Ctrl or Command and Enter to post.{pictures.enabled ? " You can paste a picture here." : ""}
        </Text>
        <FieldError className="rc-error">{bodyError}</FieldError>
      </TextField>
      {remaining < 200 ? (
        <p className="rc-hint" aria-hidden="true">
          {remaining} characters left
        </p>
      ) : null}
      <p className="rc-visually-hidden" aria-live="polite">
        {remainingAnnouncement(remaining)}
      </p>
      {pictures.enabled ? (
        <>
          <PendingPictureList
            pictures={pictures}
            onRemoved={() => {
              // The Remove button is gone: land on "Add picture", a stable place nearby,
              // or on the text box while "Add picture" is disabled (pictures still being prepared fill all 4).
              requestAnimationFrame(() => {
                const add = addPictureRef.current
                if (add && !add.disabled) add.focus()
                else bodyRef.current?.focus()
              })
            }}
          />
          <p className="rc-visually-hidden" role="status">
            {pictures.status}
          </p>
          {/* Why Post is disabled. Always in the page, so the live region exists before its text. */}
          <p className={pictures.uploading ? "rc-hint" : "rc-visually-hidden"} role="status">
            {pictures.uploading ? WAIT_FOR_UPLOAD : ""}
          </p>
          {pictures.error ? (
            <p className="rc-error" role="alert">
              {pictures.error}
            </p>
          ) : null}
          {/* Hidden: "Add picture" opens it, so the keyboard reaches it through a labelled button. */}
          <input
            ref={fileRef}
            type="file"
            accept={PICTURE_ACCEPT}
            multiple
            className="rc-visually-hidden"
            tabIndex={-1}
            aria-label="Choose pictures"
            onChange={(e) => {
              pictures.add([...(e.currentTarget.files ?? [])])
              // Let the same file be chosen again after it's removed.
              e.currentTarget.value = ""
            }}
          />
        </>
      ) : null}
      {sendError ? (
        <p className="rc-error" role="alert">
          {sendError}
        </p>
      ) : null}
      <div className="rc-actions">
        {pictures.enabled ? (
          <Button
            ref={addPictureRef}
            className="rc-button rc-composer-add-picture"
            isDisabled={pictures.full}
            onPress={() => fileRef.current?.click()}
          >
            <PictureIcon />
            Add picture
          </Button>
        ) : null}
        {onCancel ? (
          <Button className="rc-button" onPress={onCancel}>
            Cancel
          </Button>
        ) : null}
        <Button type="submit" className="rc-button rc-button-primary" isPending={busy} isDisabled={pictures.uploading}>
          {busy ? "Posting…" : sendError ? "Try again" : kind === "comment" ? "Post" : "Reply"}
        </Button>
      </div>
    </Form>
    </div>
  )
}
