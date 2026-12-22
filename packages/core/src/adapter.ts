import type { Anchor, Author, Comment, ImageRef, Thread } from "./types.js"
import type { ImageInput } from "./validate.js"

/*
 * The one door between the UI and wherever comments are stored. The shape
 * follows react-pinmark's BackendAdapter idea (MIT; idea only, no code), cut
 * down to what the overlay needs. Adapters: memory (tests, demo), HTTP (the
 * comments service in apps/api). How changes reach the browser is a
 * separate UpdatesTransport (transport.ts).
 */

export interface ListThreadsQuery {
  pageKey: string
  /** ISO time: only threads updated after it. Adapters may ignore it and return all. */
  since?: string
}

export interface CreateThreadInput {
  pageKey: string
  pageUrl: string
  anchor: Anchor
  /** May be empty when `images` has at least one picture. */
  body: string
  author: Author
  /** Pictures uploaded with `uploadImage`, up to 4, each with an optional description. */
  images?: ImageInput[]
}

export interface AddCommentInput {
  threadId: string
  /** May be empty when `images` has at least one picture. */
  body: string
  author: Author
  images?: ImageInput[]
}

export interface UpdateThreadInput {
  threadId: string
  /** Move the pin. */
  anchor?: Anchor
  /** Resolve (true) or reopen (false). */
  resolved?: boolean
  /** Who did it, recorded as `resolvedBy`. */
  actor: Author
}

export interface DeleteCommentInput {
  commentId: string
  /** Only the comment's own author may delete it (admins use the admin API). */
  actor: Author
}

export interface CommentsAdapter {
  listThreads(query: ListThreadsQuery): Promise<Thread[]>
  createThread(input: CreateThreadInput): Promise<Thread>
  addComment(input: AddCommentInput): Promise<Comment>
  updateThread(input: UpdateThreadInput): Promise<Thread>
  deleteComment?(input: DeleteCommentInput): Promise<void>
  /**
   * Opens a session with the project's passcode. Only adapters for services
   * with passcodes have it; throws CommentsError "wrong_passcode" when wrong.
   */
  unlock?(passcode: string): Promise<void>
  /**
   * Stores a picture (PNG, JPEG or WebP, at most 2 MB) for a comment that
   * is about to be posted; pass the returned id in `images`. Adapters without
   * it don't offer pictures.
   */
  uploadImage?(file: Blob): Promise<ImageRef>
  /** The picture's bytes. Pictures are private, so the overlay loads them here rather than by URL. */
  loadImage?(ref: ImageRef): Promise<Blob>
}

/** Error with a machine-readable code, thrown by adapters and the API. */
export class CommentsError extends Error {
  readonly code: CommentsErrorCode

  constructor(code: CommentsErrorCode, message: string) {
    super(message)
    this.name = "CommentsError"
    this.code = code
  }
}

export type CommentsErrorCode =
  | "invalid"
  | "too_long"
  | "not_found"
  | "forbidden"
  | "rate_limited"
  | "unavailable"
  /** The project needs a passcode first (see `unlock`). */
  | "passcode_required"
  | "wrong_passcode"
  /** A picture with a side over LIMITS.imageSideMax pixels. */
  | "picture_too_large"
  /** A name that is an AI assistant's, not a person's (see `isAiName`). */
  | "ai_name"
