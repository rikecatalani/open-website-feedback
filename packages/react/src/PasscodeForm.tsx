import { CommentsError } from "open-website-feedback-core"
import { useRef, useState } from "react"
import { Button, FieldError, Form, Input, Label, Text, TextField } from "react-aria-components"
import { useReview } from "./context.js"

/**
 * Shown when the project needs a passcode (the API answered
 * "passcode_required"). A right passcode opens a 7-day session in this
 * browser, then the comments load.
 */
export function PasscodeForm({ autoFocus }: { autoFocus?: boolean }) {
  const { adapter, refresh } = useReview()
  const [passcode, setPasscode] = useState("")
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)

  if (!adapter.unlock) return null
  const unlock = adapter.unlock.bind(adapter)

  async function submit() {
    if (busy) return
    if (!passcode.trim()) {
      setError("Enter the passcode.")
      inputRef.current?.focus()
      return
    }
    setBusy(true)
    setError(null)
    try {
      await unlock(passcode)
      await refresh()
    } catch (err) {
      setError(
        err instanceof CommentsError && err.code === "wrong_passcode"
          ? "That passcode isn't right. Check it with the person who shared this page."
          : err instanceof CommentsError && err.code === "rate_limited"
            ? "Too many tries. Wait a minute, then try again."
            : "Couldn't check the passcode. Check your connection and try again."
      )
      inputRef.current?.focus()
    } finally {
      setBusy(false)
    }
  }

  return (
    <Form
      className="rc-passcode"
      validationBehavior="aria"
      onSubmit={(e) => {
        e.preventDefault()
        void submit()
      }}
    >
      <TextField
        className="rc-field"
        type="password"
        value={passcode}
        onChange={setPasscode}
        autoComplete="current-password"
        autoFocus={autoFocus}
        isInvalid={Boolean(error)}
      >
        <Label>Passcode</Label>
        <Input ref={inputRef} className="rc-input" />
        <Text slot="description" className="rc-hint">
          This page&apos;s comments are only for invited reviewers.
        </Text>
        <FieldError className="rc-error">{error}</FieldError>
      </TextField>
      <div className="rc-actions">
        <Button type="submit" className="rc-button rc-button-primary" isPending={busy}>
          {busy ? "Checking…" : "Show comments"}
        </Button>
      </div>
    </Form>
  )
}
