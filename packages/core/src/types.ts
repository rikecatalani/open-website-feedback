/**
 * Where a pin sits on the page. Pins attach to an element (found again by
 * `selectors`) at a fractional position inside it, with the document
 * position as a fallback when the element can't be found.
 */
export interface Anchor {
  /** CSS selectors for the element, most stable first. Tried in order. */
  selectors: string[]
  /** True when the first selector is a stable hook (data-comment-target, id, data-testid). */
  stable: boolean
  /** Horizontal position inside the element, 0 (left) to 1 (right). */
  x: number
  /** Vertical position inside the element, 0 (top) to 1 (bottom). */
  y: number
  /** Fallback: the pin's document position (px) when it was placed. */
  pageX: number
  pageY: number
  /** Viewport width (px) when the pin was placed, for context in exports. */
  viewportWidth: number
  /** Short text of the element (its accessible name or first words), for exports. */
  label?: string
}

/** The person writing. Guests pick a display name; the id stays in their browser. */
export interface Author {
  id: string
  name: string
}

/** The picture formats comments accept. */
export type ImageType = "image/webp" | "image/png" | "image/jpeg"

/**
 * A picture attached to a comment. The bytes are stored privately and are
 * loaded through the adapter (`loadImage`), never from a public URL.
 */
export interface ImageRef {
  /** "img_" and 32 hex digits. */
  id: string
  type: ImageType
  /** Pixels, read from the file by the server. */
  width: number
  height: number
  /** File size in bytes. */
  bytes: number
  /** What the picture shows, for screen readers. Optional. */
  alt?: string
}

export interface Comment {
  id: string
  threadId: string
  author: Author
  /** Plain text. Never rendered as HTML. May be empty when the comment has pictures. */
  body: string
  /** Up to 4 pictures. Absent when there are none. */
  images?: ImageRef[]
  /** ISO 8601 */
  createdAt: string
  editedAt?: string
}

export interface Thread {
  id: string
  /** The page the thread belongs to, e.g. "/products/12". */
  pageKey: string
  /** Full URL where it was created, for exports and links back. */
  pageUrl: string
  anchor: Anchor
  /** Oldest first. The first comment opens the thread. */
  comments: Comment[]
  resolved: boolean
  resolvedAt?: string
  resolvedBy?: string
  createdAt: string
  /** Changes on every reply, move or resolve. Used for incremental polling. */
  updatedAt: string
}
