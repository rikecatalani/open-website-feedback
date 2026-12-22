import {
  CommentsError,
  type AddCommentInput,
  type CommentsAdapter,
  type CommentsErrorCode,
  type CreateThreadInput,
  type ListThreadsQuery,
  type UpdateThreadInput,
} from "./adapter.js"
import { getGuestId, type KeyValueStorage } from "./identity.js"
import { isImageType } from "./image.js"
import type { Comment, ImageRef, Thread } from "./types.js"
import { LIMITS } from "./validate.js"

/*
 * The adapter for the comments service (apps/api;
 * docs/design.md, sections 4 and 5). Keeps each page's last threads and
 * ETag, so polling an unchanged page is a 304 with no body.
 */

/** The parts of fetch used here, typed without DOM types so core stays DOM-free. */
export interface FetchResponseLike {
  readonly status: number
  readonly ok: boolean
  readonly headers: { get(name: string): string | null }
  json(): Promise<unknown>
  /** For pictures (`loadImage`). Every fetch has it; fakes in tests may leave it out. */
  blob?(): Promise<Blob>
}
export type FetchLike = (
  url: string,
  init: { method: string; headers: Record<string, string>; body?: string | Blob; signal?: unknown }
) => Promise<FetchResponseLike>

export interface HttpAdapterOptions {
  /** The service, e.g. "https://comments.example.com/api/v1". */
  baseUrl: string
  /** The project's public key. */
  projectKey: string
  /** Where the guest id and passcode session are kept. */
  storage?: KeyValueStorage
  /** Override fetch (tests). */
  fetch?: FetchLike
  /** Give up on a request after this long. Default 15 000 ms. */
  timeoutMs?: number
}

export interface HttpAdapter extends CommentsAdapter {
  unlock(passcode: string): Promise<void>
  /** Drops the passcode session (e.g. after a 401). */
  lock(): void
  uploadImage(file: Blob): Promise<ImageRef>
  loadImage(ref: ImageRef): Promise<Blob>
}

const KNOWN_CODES = new Set<CommentsErrorCode>([
  "invalid",
  "too_long",
  "not_found",
  "forbidden",
  "rate_limited",
  "unavailable",
  "passcode_required",
  "wrong_passcode",
  "picture_too_large",
])

function codeForStatus(status: number): CommentsErrorCode {
  if (status === 400) return "invalid"
  if (status === 401) return "passcode_required"
  if (status === 403) return "forbidden"
  if (status === 404) return "not_found"
  if (status === 413) return "too_long"
  if (status === 429) return "rate_limited"
  return "unavailable"
}

export function createHttpAdapter(options: HttpAdapterOptions): HttpAdapter {
  const base = options.baseUrl.replace(/\/+$/, "")
  const doFetch: FetchLike = options.fetch ?? ((u, i) => (globalThis as unknown as { fetch: FetchLike }).fetch(u, i))
  const sessionKey = `rc:session:${options.projectKey}`
  const pages = new Map<string, { etag: string; threads: Thread[] }>()
  /** Which page each thread is on: thread routes name the page (one file per page). */
  const pageOf = new Map<string, string>()

  function session(): string | null {
    try {
      return options.storage?.getItem(sessionKey) ?? null
    } catch {
      return null
    }
  }
  function setSession(token: string | null) {
    try {
      options.storage?.setItem(sessionKey, token ?? "")
    } catch {
      // Storage blocked: the session lasts until reload.
    }
  }

  function url(path: string, query: Record<string, string> = {}): string {
    const params = new URLSearchParamsLite({ key: options.projectKey, ...query })
    return `${base}${path}?${params}`
  }

  async function request(
    method: string,
    path: string,
    {
      query,
      body,
      etag,
      file,
      asBlob,
    }: {
      query?: Record<string, string>
      body?: unknown
      etag?: string
      /** Raw bytes to send instead of JSON (picture uploads). */
      file?: Blob
      /** Read a successful answer as a Blob instead of JSON (pictures). */
      asBlob?: boolean
    } = {}
  ) {
    const headers: Record<string, string> = { "X-Guest-Id": getGuestId(options.storage) }
    if (file) headers["Content-Type"] = file.type
    else if (body !== undefined) headers["Content-Type"] = "application/json"
    if (etag) headers["If-None-Match"] = etag
    const token = session()
    if (token) headers.Authorization = `Bearer ${token}`
    let res: FetchResponseLike
    const controller = typeof AbortController === "function" ? new AbortController() : undefined
    const timer = setTimeout(() => controller?.abort(), options.timeoutMs ?? 15_000)
    try {
      res = await doFetch(url(path, query), {
        method,
        headers,
        body: file ?? (body === undefined ? undefined : JSON.stringify(body)),
        signal: controller?.signal,
      })
    } catch {
      clearTimeout(timer)
      throw new CommentsError("unavailable", "Couldn't reach the comments service")
    }
    if (res.status === 304) {
      clearTimeout(timer)
      return { res, data: null, blob: null }
    }
    if (asBlob && res.ok) {
      const blob = await (res.blob ? res.blob() : Promise.reject(new Error("no blob()")))
        .catch(() => {
          throw new CommentsError("unavailable", "Couldn't load the picture")
        })
        .finally(() => {
          clearTimeout(timer)
        })
      return { res, data: null, blob }
    }
    // The timeout also covers reading the body.
    const data = (await res.json().catch(() => null).finally(() => {
      clearTimeout(timer)
    })) as Record<string, unknown> | null
    if (!res.ok) {
      const err = (data?.error ?? {}) as { code?: string; message?: string }
      const code = KNOWN_CODES.has(err.code as CommentsErrorCode) ? (err.code as CommentsErrorCode) : codeForStatus(res.status)
      if (code === "passcode_required") setSession(null)
      throw new CommentsError(code, err.message ?? `Request failed (${String(res.status)})`)
    }
    return { res, data, blob: null }
  }

  function remember(threads: Thread[]) {
    for (const t of threads) pageOf.set(t.id, t.pageKey)
  }

  function pageFor(threadId: string): string {
    const page = pageOf.get(threadId)
    if (!page) throw new CommentsError("not_found", "Thread not found")
    return page
  }

  return {
    async listThreads({ pageKey }: ListThreadsQuery) {
      const cached = pages.get(pageKey)
      const { res, data } = await request("GET", "/threads", { query: { page: pageKey }, etag: cached?.etag })
      if (res.status === 304 && cached) return cached.threads.map((t) => structuredClone(t))
      const threads = ((data?.threads ?? []) as Thread[]).sort((a, b) => a.createdAt.localeCompare(b.createdAt))
      const etag = res.headers.get("etag")
      if (etag) pages.set(pageKey, { etag, threads })
      remember(threads)
      return threads.map((t) => structuredClone(t))
    },

    async createThread(input: CreateThreadInput) {
      const { data } = await request("POST", "/threads", {
        body: {
          pageKey: input.pageKey,
          pageUrl: input.pageUrl,
          anchor: input.anchor,
          body: input.body,
          authorName: input.author.name,
          ...(input.images?.length ? { images: input.images } : {}),
        },
      })
      const thread = data?.thread as Thread
      remember([thread])
      return thread
    },

    async addComment(input: AddCommentInput) {
      const { data } = await request("POST", `/threads/${encodeURIComponent(input.threadId)}/comments`, {
        query: { page: pageFor(input.threadId) },
        body: { body: input.body, authorName: input.author.name, ...(input.images?.length ? { images: input.images } : {}) },
      })
      return data?.comment as Comment
    },

    async updateThread(input: UpdateThreadInput) {
      const { data } = await request("PATCH", `/threads/${encodeURIComponent(input.threadId)}`, {
        query: { page: pageFor(input.threadId) },
        body: { anchor: input.anchor, resolved: input.resolved, authorName: input.actor.name },
      })
      return data?.thread as Thread
    },

    async unlock(passcode: string) {
      const { data } = await request("POST", "/session", { body: { passcode } })
      setSession(typeof data?.token === "string" ? data.token : null)
      pages.clear()
    },

    lock() {
      setSession(null)
    },

    async uploadImage(file: Blob) {
      // Checked here too, so a wrong file fails at once instead of after the upload.
      if (!isImageType(file.type)) throw new CommentsError("invalid", "Pictures must be PNG, JPEG or WebP")
      if (file.size > LIMITS.imageBytesMax) throw new CommentsError("too_long", "The picture is larger than 2 MB")
      const { data } = await request("POST", "/images", { file })
      return data?.image as ImageRef
    },

    async loadImage(ref: ImageRef) {
      // Only picture types: the overlay opens this as a same-origin blob URL, which must never be HTML.
      if (!isImageType(ref.type)) throw new CommentsError("invalid", "Not a picture")
      const { blob } = await request("GET", `/images/${encodeURIComponent(ref.id)}`, { asBlob: true })
      if (!blob) throw new CommentsError("unavailable", "Couldn't load the picture")
      // The type comes from the comment, not the response, whatever the server sent.
      return new Blob([blob], { type: ref.type })
    },
  }
}

/** URLSearchParams without needing DOM or Node types in core. */
class URLSearchParamsLite {
  constructor(private readonly params: Record<string, string>) {}
  toString(): string {
    return Object.entries(this.params)
      .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`)
      .join("&")
  }
}

declare const AbortController: { new (): { signal: unknown; abort(): void } } | undefined
