import {
  cleanPageUrl,
  CommentsError,
  randomId,
  validateAnchor,
  validateBody,
  validateName,
  validatePageKey,
  type Comment,
  type ImageRef,
  type Thread,
} from "open-website-feedback-core"
import { WriteConflictError, type Files } from "./files.js"

/*
 * Comments of one project, stored as one JSON file per page
 * (docs/design.md, section 3). Every write is read-modify-write with the
 * file's ETag: if someone else wrote in between, read again and retry, so
 * two people commenting at once never overwrite each other.
 */

export interface PageFile {
  pageKey: string
  threads: Thread[]
}

export type PageRead =
  | { notModified: true; etag: string }
  | { notModified: false; threads: Thread[]; etag: string | null }

export interface PageStoreOptions {
  /** Tries per write before giving up with 503 "busy". Default 12. */
  maxAttempts?: number
  /** Clock, for tests. */
  now?: () => Date
  /** Wait before retry n (1-based). Default: random 5–25 ms × n. */
  backoff?: (attempt: number) => Promise<void>
  /** Called on every lost write (for logs and the concurrency script). */
  onConflict?: (path: string, attempt: number) => void
}

export interface PageStore {
  readPage(pageKey: string, ifNoneMatch?: string): Promise<PageRead>
  /** `images`: pictures already checked by the image store (image-store.ts), never the browser's own details. */
  createThread(input: { pageKey: string; pageUrl: string; anchor: unknown; body: unknown; author: { id: string; name: unknown }; images?: ImageRef[] }): Promise<Thread>
  addComment(input: { pageKey: string; threadId: string; body: unknown; author: { id: string; name: unknown }; images?: ImageRef[] }): Promise<Comment>
  updateThread(input: { pageKey: string; threadId: string; anchor?: unknown; resolved?: boolean; actorName: string }): Promise<Thread>
  /** Every page file of the project (for export). */
  allPages(): Promise<PageFile[]>
}

/** File name for a page: base64url(sha-256(pageKey)), so any path is a safe name. */
export async function pageId(pageKey: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(pageKey))
  return Buffer.from(digest).toString("base64url")
}

const defaultBackoff = (attempt: number) =>
  new Promise<void>((r) => setTimeout(r, (5 + Math.random() * 20) * attempt))

export function createPageStore(files: Files, projectId: string, options: PageStoreOptions = {}): PageStore {
  const maxAttempts = options.maxAttempts ?? 12
  const now = options.now ?? (() => new Date())
  const backoff = options.backoff ?? defaultBackoff
  const prefix = `projects/${projectId}/pages/`
  const pathFor = async (pageKey: string) => `${prefix}${await pageId(pageKey)}.json`

  function parse(text: string, pageKey: string): PageFile {
    const data = JSON.parse(text) as PageFile
    return { pageKey: data.pageKey || pageKey, threads: Array.isArray(data.threads) ? data.threads : [] }
  }

  /** Read, change, write if unchanged; retry on conflict. `change` may run more than once. */
  async function update<T>(pageKey: string, change: (page: PageFile) => T): Promise<T> {
    const path = await pathFor(pageKey)
    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      const current = await files.read(path)
      const page = current && !current.notModified ? parse(current.text, pageKey) : { pageKey, threads: [] }
      const result = change(page)
      try {
        await files.write(path, JSON.stringify(page), {
          ifMatch: current && !current.notModified ? current.etag : null,
        })
        return result
      } catch (err) {
        if (!(err instanceof WriteConflictError)) throw err
        options.onConflict?.(path, attempt)
        if (attempt < maxAttempts) await backoff(attempt)
      }
    }
    throw new CommentsError("unavailable", "Too many people are writing on this page right now. Try again.")
  }

  function find(page: PageFile, threadId: string): Thread {
    const t = page.threads.find((x) => x.id === threadId)
    if (!t) throw new CommentsError("not_found", "Thread not found")
    return t
  }

  return {
    async readPage(pageKey, ifNoneMatch) {
      const res = await files.read(await pathFor(validatePageKey(pageKey)), { ifNoneMatch })
      if (!res) return { notModified: false, threads: [], etag: null }
      if (res.notModified) return res
      return { notModified: false, threads: parse(res.text, pageKey).threads, etag: res.etag }
    },

    async createThread(input) {
      // Validate before touching storage.
      const pageKey = validatePageKey(input.pageKey)
      const anchor = validateAnchor(input.anchor)
      const images = input.images ?? []
      const body = validateBody(input.body, { allowEmpty: images.length > 0 })
      const author = { id: input.author.id, name: validateName(input.author.name) }
      const id = randomId("thr")
      return update(pageKey, (page) => {
        const at = now().toISOString()
        const thread: Thread = {
          id,
          pageKey,
          pageUrl: cleanPageUrl(input.pageUrl),
          anchor,
          comments: [{ id: randomId("cmt"), threadId: id, author, body, ...(images.length ? { images } : {}), createdAt: at }],
          resolved: false,
          createdAt: at,
          updatedAt: at,
        }
        page.threads.push(thread)
        return thread
      })
    },

    async addComment(input) {
      const images = input.images ?? []
      const body = validateBody(input.body, { allowEmpty: images.length > 0 })
      const author = { id: input.author.id, name: validateName(input.author.name) }
      const commentId = randomId("cmt")
      return update(validatePageKey(input.pageKey), (page) => {
        const thread = find(page, input.threadId)
        const at = now().toISOString()
        const comment: Comment = { id: commentId, threadId: thread.id, author, body, ...(images.length ? { images } : {}), createdAt: at }
        thread.comments.push(comment)
        thread.updatedAt = at
        return comment
      })
    },

    async updateThread(input) {
      const anchor = input.anchor === undefined ? undefined : validateAnchor(input.anchor)
      return update(validatePageKey(input.pageKey), (page) => {
        const thread = find(page, input.threadId)
        const at = now().toISOString()
        if (anchor) thread.anchor = anchor
        if (input.resolved === true && !thread.resolved) {
          thread.resolved = true
          thread.resolvedAt = at
          thread.resolvedBy = input.actorName
        } else if (input.resolved === false && thread.resolved) {
          thread.resolved = false
          delete thread.resolvedAt
          delete thread.resolvedBy
        }
        thread.updatedAt = at
        return structuredClone(thread)
      })
    },

    async allPages() {
      const paths = await files.list(prefix)
      const pages: PageFile[] = []
      for (const p of paths) {
        const res = await files.read(p)
        if (res && !res.notModified) pages.push(parse(res.text, ""))
      }
      return pages
    },
  }
}

export { WriteConflictError }
