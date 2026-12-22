import {
  CommentsError,
  type AddCommentInput,
  type CommentsAdapter,
  type CreateThreadInput,
  type DeleteCommentInput,
  type ListThreadsQuery,
  type UpdateThreadInput,
} from "./adapter.js"
import { randomId } from "./identity.js"
import { checkImageUpload } from "./image.js"
import { cleanPageUrl } from "./page.js"
import type { UpdatesTransport } from "./transport.js"
import type { Comment, ImageRef, Thread } from "./types.js"
import { validateAnchor, validateBody, validateImageInputs, validateName, validatePageKey } from "./validate.js"

export interface MemoryAdapterOptions {
  /** Threads to start with (e.g. loaded from localStorage). */
  initial?: Thread[]
  /** Called after every change with all threads, e.g. to save them. */
  onChange?: (threads: Thread[]) => void
  /** Simulated network delay in ms, to see loading states in demos. */
  latencyMs?: number
  /** Clock, for tests. */
  now?: () => Date
}

export interface MemoryAdapter extends CommentsAdapter {
  /** Every thread on every page (for demos and tests). */
  all(): Thread[]
  /** Signals changes made through this adapter, like a live transport would. */
  transport: UpdatesTransport
  /** Pictures are kept in memory only: they don't survive a reload, even when threads are saved. */
  uploadImage(file: Blob): Promise<ImageRef>
  loadImage(ref: ImageRef): Promise<Blob>
}

/**
 * Keeps comments in memory. Validates input the same way the API will, so
 * what works here works against the service.
 */
export function createMemoryAdapter(options: MemoryAdapterOptions = {}): MemoryAdapter {
  const threads = new Map<string, Thread>()
  for (const t of options.initial ?? []) threads.set(t.id, structuredClone(t))
  const listeners = new Map<string, Set<() => void>>()
  const now = options.now ?? (() => new Date())

  const delay = () =>
    options.latencyMs
      ? new Promise<void>((r) => setTimeout(r, options.latencyMs))
      : Promise.resolve()

  function changed(pageKey: string) {
    options.onChange?.(snapshot())
    listeners.get(pageKey)?.forEach((l) => {
      l()
    })
  }

  function snapshot(): Thread[] {
    return [...threads.values()].map((t) => structuredClone(t))
  }

  /** Uploaded pictures, kept as blobs (demos and tests; lost on reload). */
  const images = new Map<string, { blob: Blob; ref: ImageRef }>()

  /** The stored pictures for a comment, with the given descriptions. Unknown ids are refused. */
  function attach(raw: unknown): ImageRef[] {
    return validateImageInputs(raw).map(({ id, alt }) => {
      const stored = images.get(id)
      if (!stored) throw new CommentsError("invalid", "Unknown picture")
      return alt ? { ...stored.ref, alt } : { ...stored.ref }
    })
  }

  function withImages(comment: Comment, refs: ImageRef[]): Comment {
    return refs.length ? { ...comment, images: refs } : comment
  }

  function find(threadId: string): Thread {
    const t = threads.get(threadId)
    if (!t) throw new CommentsError("not_found", "Thread not found")
    return t
  }

  return {
    all: snapshot,

    async listThreads({ pageKey, since }: ListThreadsQuery) {
      await delay()
      return snapshot()
        .filter((t) => t.pageKey === pageKey && (!since || t.updatedAt > since))
        .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
    },

    async createThread(input: CreateThreadInput) {
      await delay()
      const at = now().toISOString()
      const id = randomId("thr")
      const author = { id: input.author.id, name: validateName(input.author.name) }
      const refs = attach(input.images)
      const body = validateBody(input.body, { allowEmpty: refs.length > 0 })
      const thread: Thread = {
        id,
        pageKey: validatePageKey(input.pageKey),
        pageUrl: cleanPageUrl(input.pageUrl),
        anchor: validateAnchor(input.anchor),
        comments: [withImages({ id: randomId("cmt"), threadId: id, author, body, createdAt: at }, refs)],
        resolved: false,
        createdAt: at,
        updatedAt: at,
      }
      threads.set(id, thread)
      changed(thread.pageKey)
      return structuredClone(thread)
    },

    async addComment(input: AddCommentInput) {
      await delay()
      const thread = find(input.threadId)
      const at = now().toISOString()
      const author = { id: input.author.id, name: validateName(input.author.name) }
      const refs = attach(input.images)
      const body = validateBody(input.body, { allowEmpty: refs.length > 0 })
      const comment = withImages({ id: randomId("cmt"), threadId: thread.id, author, body, createdAt: at }, refs)
      thread.comments.push(comment)
      thread.updatedAt = at
      changed(thread.pageKey)
      return structuredClone(comment)
    },

    async updateThread(input: UpdateThreadInput) {
      await delay()
      const actor = validateName(input.actor.name)
      const thread = find(input.threadId)
      const at = now().toISOString()
      if (input.anchor) thread.anchor = validateAnchor(input.anchor)
      if (input.resolved === true && !thread.resolved) {
        thread.resolved = true
        thread.resolvedAt = at
        thread.resolvedBy = actor
      } else if (input.resolved === false && thread.resolved) {
        thread.resolved = false
        delete thread.resolvedAt
        delete thread.resolvedBy
      }
      thread.updatedAt = at
      changed(thread.pageKey)
      return structuredClone(thread)
    },

    async deleteComment({ commentId, actor }: DeleteCommentInput) {
      await delay()
      for (const thread of threads.values()) {
        const i = thread.comments.findIndex((c) => c.id === commentId)
        if (i === -1) continue
        const comment = thread.comments[i]
        if (comment?.author.id !== actor.id)
          throw new CommentsError("forbidden", "You can only delete your own comments")
        thread.comments.splice(i, 1)
        // A thread with no comments left is gone.
        if (thread.comments.length === 0) threads.delete(thread.id)
        else thread.updatedAt = now().toISOString()
        changed(thread.pageKey)
        return
      }
      throw new CommentsError("not_found", "Comment not found")
    },

    async uploadImage(file: Blob) {
      await delay()
      const bytes = new Uint8Array(await file.arrayBuffer())
      const info = checkImageUpload(bytes, file.type)
      const ref: ImageRef = { id: randomId("img"), type: info.type, width: info.width, height: info.height, bytes: bytes.length }
      images.set(ref.id, { blob: new Blob([bytes], { type: info.type }), ref })
      return { ...ref }
    },

    async loadImage(ref: ImageRef) {
      await delay()
      const stored = images.get(ref.id)
      if (!stored) throw new CommentsError("not_found", "Picture not found")
      return stored.blob
    },

    transport: {
      watch(pageKey, onChange) {
        let set = listeners.get(pageKey)
        if (!set) {
          set = new Set()
          listeners.set(pageKey, set)
        }
        set.add(onChange)
        return () => {
          set.delete(onChange)
        }
      },
    },
  }
}
