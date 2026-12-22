import { CommentsError, LIMITS, type ImageInput, type ImageRef } from "open-website-feedback-core"
import { useCallback, useEffect, useRef, useState } from "react"
import { Button, Input, Label, TextField } from "react-aria-components"
import { useReview } from "./context.js"
import { PictureError, preparePicture } from "./prepare-picture.js"

/*
 * Pictures in comments: the pending ones in the comment box (uploaded at
 * once, each with an optional description), and the posted ones in a
 * thread, loaded through the adapter because they're private.
 */

export interface PendingPicture {
  key: string
  /** A local object URL of the prepared picture, for the thumbnail. */
  previewUrl: string
  status: "uploading" | "ready"
  ref?: ImageRef
  alt: string
}

const TOO_BIG = "That picture is too big. Use one under 2 MB."

function errorFor(err: unknown): string {
  if (err instanceof PictureError) {
    if (err.reason === "wrong_type") return "Pictures must be PNG, JPEG or WebP."
    if (err.reason === "too_big") return TOO_BIG
    return "Couldn't prepare that picture. Try a screenshot or a different file."
  }
  if (err instanceof CommentsError) {
    if (err.code === "too_long") return TOO_BIG
    if (err.code === "picture_too_large") return "That picture is too large. Pictures can be up to 8000 pixels on each side."
    if (err.code === "invalid") return "That file isn't a PNG, JPEG or WebP picture."
    if (err.code === "rate_limited") return "You're posting very quickly. Wait a minute, then try again."
    if (err.code === "passcode_required") return "Your access has ended. Enter the passcode again in the comments list."
  }
  return "Couldn't add the picture. Try again."
}

let nextKey = 0

/** The comment box's pictures: add (prepare and upload), describe, remove. */
export function usePendingPictures() {
  const { adapter } = useReview()
  const [items, setItems] = useState<PendingPicture[]>([])
  // Pictures being downscaled, not in `items` yet.
  const [preparing, setPreparing] = useState(0)
  const [error, setError] = useState<string | null>(null)
  const [status, setStatus] = useState("")
  // Object URLs to revoke on unmount, kept outside state so cleanup sees the latest.
  const urls = useRef(new Set<string>())
  // Pictures taken so far (preparing, uploading or ready), counted at once so quick adds can't pass the limit.
  const taken = useRef(0)
  const upload = adapter.uploadImage?.bind(adapter)
  // Preparing and uploading outlive the comment box: anything that finishes after it closes cleans up after itself.
  const mounted = useRef(true)

  useEffect(() => {
    mounted.current = true
    const all = urls.current
    return () => {
      mounted.current = false
      all.forEach((u) => {
        URL.revokeObjectURL(u)
      })
      all.clear()
    }
  }, [])

  const drop = useCallback((key: string) => {
    taken.current = Math.max(0, taken.current - 1)
    setItems((list) => {
      const item = list.find((i) => i.key === key)
      if (item) {
        URL.revokeObjectURL(item.previewUrl)
        urls.current.delete(item.previewUrl)
      }
      return list.filter((i) => i.key !== key)
    })
  }, [])

  const add = useCallback(
    (files: File[]) => {
      if (!upload || !files.length) return
      setError(null)
      const room = LIMITS.imagesMax - taken.current
      if (files.length > room) setError(`You can add up to ${String(LIMITS.imagesMax)} pictures.`)
      for (const file of files.slice(0, Math.max(0, room))) {
        const key = `p${String(++nextKey)}`
        taken.current++
        setPreparing((n) => n + 1)
        void (async () => {
          let prepared: Blob
          try {
            prepared = await preparePicture(file)
          } catch (err) {
            taken.current = Math.max(0, taken.current - 1)
            setError(errorFor(err))
            return
          } finally {
            setPreparing((n) => n - 1)
          }
          if (!mounted.current) return
          const previewUrl = URL.createObjectURL(prepared)
          urls.current.add(previewUrl)
          setItems((list) => [...list, { key, previewUrl, status: "uploading", alt: "" }])
          setStatus("Uploading picture…")
          try {
            const ref = await upload(prepared)
            if (!mounted.current) {
              URL.revokeObjectURL(previewUrl)
              urls.current.delete(previewUrl)
              return
            }
            setItems((list) => list.map((i) => (i.key === key ? { ...i, status: "ready", ref } : i)))
            setStatus("Picture added.")
          } catch (err) {
            if (!mounted.current) {
              URL.revokeObjectURL(previewUrl)
              urls.current.delete(previewUrl)
              return
            }
            drop(key)
            setStatus("")
            setError(errorFor(err))
          }
        })()
      }
    },
    [upload, drop]
  )

  const remove = useCallback(
    (key: string) => {
      drop(key)
      setError(null)
      setStatus("Picture removed.")
    },
    [drop]
  )

  const setAlt = useCallback((key: string, alt: string) => {
    setItems((list) => list.map((i) => (i.key === key ? { ...i, alt } : i)))
  }, [])

  /** After posting: forget the pictures (they belong to the comment now). */
  const clear = useCallback(() => {
    setItems((list) => {
      list.forEach((i) => {
        URL.revokeObjectURL(i.previewUrl)
        urls.current.delete(i.previewUrl)
      })
      return []
    })
    taken.current = 0
    setError(null)
    setStatus("")
  }, [])

  const inputs: ImageInput[] = items.flatMap((i) => (i.ref ? [i.alt.trim() ? { id: i.ref.id, alt: i.alt.trim() } : { id: i.ref.id }] : []))
  const uploading = preparing > 0 || items.some((i) => i.status === "uploading")
  const full = items.length + preparing >= LIMITS.imagesMax

  /** Announces a message in the pictures' status region (e.g. why Post does nothing yet). */
  const say = useCallback((message: string) => {
    setStatus(message)
  }, [])

  return { enabled: Boolean(upload), items, inputs, uploading, full, error, status, add, remove, setAlt, clear, say }
}

export type PendingPictures = ReturnType<typeof usePendingPictures>

/** Thumbnails of the pictures waiting to be posted, each with a description field and Remove. */
export function PendingPictureList({ pictures, onRemoved }: { pictures: PendingPictures; onRemoved: () => void }) {
  const { items } = pictures
  if (!items.length) return null
  const several = items.length > 1
  return (
    <ul className="rc-picture-drafts">
      {items.map((item, i) => {
        const n = several ? ` ${String(i + 1)}` : ""
        return (
          <li key={item.key} className="rc-picture-draft" data-uploading={item.status === "uploading" || undefined}>
            {/* Decorative here: the description field next to it is what people read. */}
            <img src={item.previewUrl} alt="" className="rc-picture-draft-thumb" />
            <div className="rc-picture-draft-fields">
              <TextField
                className="rc-field"
                value={item.alt}
                onChange={(v) => {
                  pictures.setAlt(item.key, v)
                }}
                maxLength={LIMITS.altMax}
              >
                <Label>
                  Description<span className="rc-visually-hidden"> of picture{n}</span>
                </Label>
                <Input className="rc-input" placeholder="Describe the picture (optional)" />
              </TextField>
              <div className="rc-picture-draft-row">
                {item.status === "uploading" ? <span className="rc-hint">Uploading…</span> : null}
                <Button
                  className="rc-button rc-button-small"
                  onPress={() => {
                    pictures.remove(item.key)
                    onRemoved()
                  }}
                >
                  Remove picture<span className="rc-visually-hidden">{n}</span>
                </Button>
              </div>
            </div>
          </li>
        )
      })}
    </ul>
  )
}

/** A posted comment's pictures: thumbnails that open the full picture in a new tab. */
export function CommentPictures({ images, authorName }: { images: ImageRef[]; authorName: string }) {
  return (
    <ul className="rc-pictures">
      {images.map((image, i) => (
        <li key={image.id}>
          <CommentPicture
            image={image}
            alt={image.alt || (images.length > 1 ? `Picture ${String(i + 1)} of ${String(images.length)} from ${authorName}` : `Picture from ${authorName}`)}
          />
        </li>
      ))}
    </ul>
  )
}

function CommentPicture({ image, alt }: { image: ImageRef; alt: string }) {
  const { adapter } = useReview()
  const [state, setState] = useState<{ status: "loading" } | { status: "ready"; url: string } | { status: "error" }>({ status: "loading" })
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let live = true
    let url: string | null = null
    setState({ status: "loading" })
    if (!adapter.loadImage) {
      setState({ status: "error" })
      return
    }
    adapter.loadImage(image).then(
      (blob) => {
        if (!live) return
        url = URL.createObjectURL(blob)
        setState({ status: "ready", url })
      },
      () => {
        if (live) setState({ status: "error" })
      }
    )
    return () => {
      live = false
      if (url) URL.revokeObjectURL(url)
    }
    // The picture never changes for an id; `attempt` retries after an error.
  }, [adapter, image.id, attempt]) // eslint-disable-line react-hooks/exhaustive-deps

  const frame = { aspectRatio: `${String(image.width)} / ${String(image.height)}` }

  if (state.status === "ready")
    return (
      <a href={state.url} target="_blank" rel="noopener noreferrer" className="rc-picture-link">
        <img src={state.url} alt={alt} width={image.width} height={image.height} className="rc-picture" />
        <span className="rc-visually-hidden"> (opens in a new tab)</span>
      </a>
    )
  if (state.status === "error")
    return (
      <div className="rc-picture-frame rc-picture-frame-error" style={frame}>
        <span className="rc-error">Couldn't load the picture.</span>
        {adapter.loadImage ? (
          <Button
            className="rc-link-button"
            onPress={() => {
              setAttempt((n) => n + 1)
            }}
          >
            Try again<span className="rc-visually-hidden">: {alt}</span>
          </Button>
        ) : null}
      </div>
    )
  return (
    <div className="rc-picture-frame" style={frame}>
      <span className="rc-hint">Loading picture…</span>
    </div>
  )
}
