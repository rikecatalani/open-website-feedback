import { cleanPageUrl, CommentsError, isImageType, LIMITS, validateName, validatePageKey } from "open-website-feedback-core"
import { createSessionToken, verifyPasscode, verifySessionToken } from "./passcode.js"
import { createMemoryRateLimiter, DEFAULT_LIMITS, type LimitName, type Limits, type RateLimiter } from "./rate-limit.js"
import type { Project, Store } from "./store.js"

/*
 * The comments API as one framework-free function: Request in, Response out.
 * Vercel calls it from api/v1/[...path].ts, the local server from
 * src/local-server.ts, and tests call it directly. Routes and errors:
 * docs/design.md, section 4.
 */

export interface HandlerOptions {
  store: Store
  rateLimiter?: RateLimiter
  /**
   * Signs passcode sessions: RC_SESSION_SECRET, or a loader (the Blob store
   * keeps a generated one, see store.ts). Projects with a passcode answer 503 without it.
   */
  sessionSecret?: string | (() => Promise<string | undefined>)
  /** Poll interval the browser is told to use. */
  pollMs?: number
}

const GUEST_ID = /^guest_[0-9a-f]{32}$/
const MAX_BODY_BYTES = 16 * 1024
/** ETag of a page with no file yet, so polling an empty page can answer 304 too. */
const EMPTY_ETAG = '"empty"'

class HttpError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly headers: Record<string, string> = {}
  ) {
    super(message)
  }
}

const STATUS_FOR: Record<CommentsError["code"], number> = {
  invalid: 400,
  too_long: 413,
  not_found: 404,
  forbidden: 403,
  rate_limited: 429,
  unavailable: 503,
  passcode_required: 401,
  wrong_passcode: 401,
  picture_too_large: 400,
  ai_name: 400,
}

function corsHeaders(origin: string | null): Record<string, string> {
  if (!origin) return {}
  return {
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Methods": "GET, POST, PATCH, DELETE, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, X-Guest-Id, Authorization, If-None-Match",
    "Access-Control-Expose-Headers": "ETag, Retry-After",
    "Access-Control-Max-Age": "600",
    Vary: "Origin",
  }
}

function json(status: number, data: unknown, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store", ...headers },
  })
}

async function readJson(request: Request): Promise<Record<string, unknown>> {
  const text = await request.text()
  if (new TextEncoder().encode(text).length > MAX_BODY_BYTES) throw new HttpError(413, "too_long", "Request is too large")
  try {
    const data: unknown = JSON.parse(text)
    if (typeof data !== "object" || data === null || Array.isArray(data)) throw new Error("not an object")
    return data as Record<string, unknown>
  } catch {
    throw new HttpError(400, "invalid", "Expected a JSON object")
  }
}

/**
 * The raw body of a picture upload, read in pieces and stopped as soon as it
 * passes `max` bytes, so a huge upload is never held in memory whole.
 */
async function readBytes(request: Request, max: number): Promise<Uint8Array> {
  const tooBig = () => new HttpError(413, "too_long", "The picture is larger than 2 MB")
  const declared = Number(request.headers.get("content-length"))
  if (Number.isFinite(declared) && declared > max) throw tooBig()
  if (!request.body) return new Uint8Array(0)
  const reader = request.body.getReader()
  const chunks: Uint8Array[] = []
  let size = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    size += value.length
    if (size > max) {
      await reader.cancel().catch(() => undefined)
      throw tooBig()
    }
    chunks.push(value)
  }
  const out = new Uint8Array(size)
  let at = 0
  for (const c of chunks) {
    out.set(c, at)
    at += c.length
  }
  return out
}

/** The client's IP, as Vercel reports it. Only used as a rate-limit key. */
function clientIp(request: Request): string {
  return request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown"
}

/**
 * The calling website. Browsers leave `Origin` off same-origin GETs, so when
 * the page and the API share a host (the preview serves both), a request the
 * browser marks `Sec-Fetch-Site: same-origin` counts as coming from this host.
 * The allowlist still decides: the host must be listed like any other origin.
 */
function requestOrigin(request: Request): string | null {
  const origin = request.headers.get("origin")
  if (origin) return origin
  if (request.headers.get("sec-fetch-site") !== "same-origin") return null
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host")
  if (!host) return null
  const proto = request.headers.get("x-forwarded-proto") ?? new URL(request.url).protocol.replace(":", "")
  return `${proto}://${host}`
}

export function createHandler({ store, rateLimiter = createMemoryRateLimiter(), sessionSecret, pollMs = 20_000 }: HandlerOptions) {
  async function secret(): Promise<string> {
    const value = typeof sessionSecret === "function" ? await sessionSecret() : sessionSecret
    if (!value) throw new HttpError(503, "unavailable", "Passcodes aren't set up on this service")
    return value
  }

  async function limit(request: Request, project: Project, name: LimitName, who: string) {
    const limits: Limits = { ...DEFAULT_LIMITS, ...project.settings?.limits }
    const wait = await rateLimiter.check({ limit: name, key: `${project.id}:${who}`, limits, request })
    if (wait > 0)
      throw new HttpError(429, "rate_limited", "Too many requests. Try again shortly.", { "Retry-After": String(wait) })
  }

  /**
   * The project, from its public key (`?key=`, so preflight requests carry it
   * too), and a check that the calling website is on its allowlist.
   */
  async function authorise(request: Request): Promise<{ project: Project; origin: string }> {
    const origin = requestOrigin(request)
    const key = new URL(request.url).searchParams.get("key")
    if (!key) throw new HttpError(403, "forbidden", "Missing project key")
    const project = await store.projectByKey(key)
    // Same answer for an unknown key and a wrong origin: don't reveal which keys exist.
    if (!project || !origin || !project.allowedOrigins.includes(origin))
      throw new HttpError(403, "forbidden", "This website can't use this project")
    return { project, origin }
  }

  async function requireSession(request: Request, project: Project) {
    if (!project.requiresPasscode) return
    const key = await secret()
    const auth = request.headers.get("authorization") ?? ""
    const token = auth.startsWith("Bearer ") ? auth.slice(7) : ""
    if (!token || !verifySessionToken(token, project.id, key, project.passcodeHash))
      throw new HttpError(401, "passcode_required", "This project needs a passcode")
  }

  function guestId(request: Request): string {
    const id = request.headers.get("x-guest-id") ?? ""
    if (!GUEST_ID.test(id)) throw new HttpError(400, "invalid", "Missing or invalid guest id")
    return id
  }

  async function route(request: Request, setCors: (h: Record<string, string>) => void): Promise<Response> {
    const url = new URL(request.url)
    const path = url.pathname.replace(/^\/api\/v1/, "").replace(/\/+$/, "") || "/"
    const method = request.method.toUpperCase()

    const { project, origin } = await authorise(request)
    const cors = corsHeaders(origin)
    setCors(cors)
    // Preflight: only allowed origins get here, so only they get CORS headers.
    if (method === "OPTIONS") return new Response(null, { status: 204, headers: cors })
    const ip = clientIp(request)

    if (method === "GET" && path === "/config") {
      await limit(request, project, "readsPerIpPerMinute", ip)
      return json(200, { name: project.name, requiresPasscode: project.requiresPasscode, pollMs }, cors)
    }

    if (method === "POST" && path === "/session") {
      await limit(request, project, "sessionsPerIpPerMinute", ip)
      if (!project.requiresPasscode) return json(200, { token: null }, cors)
      const key = await secret()
      const body = await readJson(request)
      const passcode = typeof body.passcode === "string" ? body.passcode.slice(0, 200) : ""
      if (!(await verifyPasscode(passcode, project.passcodeHash)))
        throw new HttpError(401, "wrong_passcode", "That passcode isn't right")
      return json(200, createSessionToken(project.id, key, project.passcodeHash), cors)
    }

    await requireSession(request, project)
    const pages = store.pages(project)
    const imageMatch = /^\/images\/(img_[0-9a-f]{32})$/.exec(path)
    const isUpload = path === "/images" && method === "POST"
    if (method === "GET") {
      // Pictures have their own read limit, so a thread full of them doesn't eat into polling.
      await limit(request, project, imageMatch ? "imageReadsPerIpPerMinute" : "readsPerIpPerMinute", ip)
    } else {
      const guest = guestId(request)
      await limit(request, project, "writesPerGuestPerMinute", guest)
      await limit(request, project, "writesPerGuestPerDay", guest)
      await limit(request, project, "writesPerIpPerMinute", ip)
      if (isUpload) {
        await limit(request, project, "uploadsPerGuestPerDay", guest)
        await limit(request, project, "uploadsPerIpPerMinute", ip)
      }
    }

    if (path === "/threads" && method === "GET") {
      const pageKey = validatePageKey(url.searchParams.get("page"))
      const ifNoneMatch = request.headers.get("if-none-match") ?? undefined
      const res = await pages.readPage(pageKey, ifNoneMatch === EMPTY_ETAG ? undefined : ifNoneMatch)
      const etag = res.notModified ? res.etag : (res.etag ?? EMPTY_ETAG)
      if (res.notModified || (ifNoneMatch === EMPTY_ETAG && etag === EMPTY_ETAG))
        return new Response(null, { status: 304, headers: { ...cors, ETag: etag, "Cache-Control": "no-cache" } })
      return json(200, { threads: res.threads }, { ...cors, ETag: etag, "Cache-Control": "no-cache" })
    }

    // Pictures: raw bytes in, checked against their header, stored privately in the project's store.
    if (isUpload) {
      const bytes = await readBytes(request, LIMITS.imageBytesMax)
      const image = await store.images(project).save(bytes, request.headers.get("content-type") ?? "", guestId(request))
      return json(201, { image }, cors)
    }

    // Served only to the project's allowed sites (and with its passcode session), like comments.
    if (imageMatch?.[1] && method === "GET") {
      const file = await store.images(project).load(imageMatch[1])
      if (!file) throw new HttpError(404, "not_found", "Picture not found")
      const type = isImageType(file.contentType) ? file.contentType : "application/octet-stream"
      return new Response(file.bytes, {
        status: 200,
        headers: {
          ...cors,
          "Content-Type": type,
          "Content-Length": String(file.bytes.length),
          // Private: the browser may keep it, shared caches may not. A picture never changes.
          "Cache-Control": "private, max-age=31536000, immutable",
          "X-Content-Type-Options": "nosniff",
          "Content-Security-Policy": "default-src 'none'",
          // No embedding by other sites without CORS. The overlay's fetch is a CORS request, which this doesn't block.
          "Cross-Origin-Resource-Policy": "same-site",
        },
      })
    }

    if (path === "/threads" && method === "POST") {
      const body = await readJson(request)
      const images = await store.images(project).attach(body.images, guestId(request))
      const thread = await pages.createThread({
        pageKey: validatePageKey(body.pageKey),
        pageUrl: cleanPageUrl(body.pageUrl),
        anchor: body.anchor,
        body: body.body,
        author: { id: guestId(request), name: body.authorName },
        images,
      })
      return json(201, { thread }, cors)
    }

    // Thread routes name the page too (`?page=`): each page is its own file.
    const replyMatch = /^\/threads\/([\w-]{1,80})\/comments$/.exec(path)
    if (replyMatch?.[1] && method === "POST") {
      const body = await readJson(request)
      const images = await store.images(project).attach(body.images, guestId(request))
      const comment = await pages.addComment({
        pageKey: validatePageKey(url.searchParams.get("page")),
        threadId: replyMatch[1],
        body: body.body,
        author: { id: guestId(request), name: body.authorName },
        images,
      })
      return json(201, { comment }, cors)
    }

    const threadMatch = /^\/threads\/([\w-]{1,80})$/.exec(path)
    if (threadMatch?.[1] && method === "PATCH") {
      const body = await readJson(request)
      const thread = await pages.updateThread({
        pageKey: validatePageKey(url.searchParams.get("page")),
        threadId: threadMatch[1],
        anchor: body.anchor,
        resolved: typeof body.resolved === "boolean" ? body.resolved : undefined,
        // Who resolved it. Checked like any name, so an AI agent can't sign as itself.
        actorName:
          typeof body.authorName === "string" && body.authorName.trim() ? validateName(body.authorName) : "A reviewer",
      })
      return json(200, { thread }, cors)
    }

    if (path.startsWith("/admin")) throw new HttpError(501, "not_implemented", "Not built yet")

    throw new HttpError(404, "not_found", "No such endpoint")
  }

  return async function handle(request: Request): Promise<Response> {
    // Errors after the origin check carry CORS headers, so the browser can read them.
    let cors: Record<string, string> = {}
    try {
      return await route(request, (h) => {
        cors = h
      })
    } catch (err) {
      if (err instanceof HttpError)
        return json(err.status, { error: { code: err.code, message: err.message } }, { ...cors, ...err.headers })
      if (err instanceof CommentsError)
        return json(STATUS_FOR[err.code], { error: { code: err.code, message: err.message } }, cors)
      console.error(err)
      return json(500, { error: { code: "internal", message: "Something went wrong" } }, cors)
    }
  }
}
