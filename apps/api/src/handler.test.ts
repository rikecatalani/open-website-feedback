import { describe, expect, it } from "vitest"
import { createHandler } from "./handler.js"
import { createSessionToken, hashPasscode, verifySessionToken } from "./passcode.js"
import { createFirewallRateLimiter, createMemoryRateLimiter } from "./rate-limit.js"
import { createMemoryStore, type Project } from "./store.js"

const project: Project = {
  id: "prj_1",
  publicKey: "pk_demo",
  name: "Demo",
  allowedOrigins: ["https://review.example"],
  requiresPasscode: false,
}
const GUEST = `guest_${"a".repeat(32)}`
const anchor = { selectors: ["#a"], stable: true, x: 0.5, y: 0.5, pageX: 1, pageY: 2, viewportWidth: 1000 }

function setup(rate = createMemoryRateLimiter()) {
  const store = createMemoryStore([project])
  return { store, handle: createHandler({ store, rateLimiter: rate }) }
}

function req(path: string, init: RequestInit & { origin?: string | null; key?: string } = {}) {
  const { origin = "https://review.example", key = "pk_demo", ...rest } = init
  const url = new URL(`https://api.example/api/v1${path}`)
  // Keep any ?page= from the path; add the key.
  if (key) url.searchParams.set("key", key)
  const headers = new Headers(rest.headers)
  if (origin) headers.set("Origin", origin)
  headers.set("X-Guest-Id", GUEST)
  if (rest.body && !headers.has("Content-Type")) headers.set("Content-Type", "application/json")
  return new Request(url, { ...rest, headers })
}

const post = (path: string, body: unknown) => req(path, { method: "POST", body: JSON.stringify(body) })

describe("comments API", () => {
  it("refuses unknown keys and websites not on the allowlist, without CORS", async () => {
    const { handle } = setup()
    for (const r of [req("/threads?page=/", { origin: "https://evil.example" }), req("/threads?page=/", { key: "pk_nope" }), req("/threads?page=/", { origin: null })]) {
      const res = await handle(r)
      expect(res.status).toBe(403)
      expect(res.headers.get("Access-Control-Allow-Origin")).toBeNull()
    }
  })

  it("treats a same-origin request without Origin as coming from its own host, if that host is allowed", async () => {
    const { handle } = setup()
    const sameOrigin = (host: string, site = "same-origin") =>
      req("/threads?page=/", { origin: null, headers: { "Sec-Fetch-Site": site, "X-Forwarded-Host": host, "X-Forwarded-Proto": "https" } })
    expect((await handle(sameOrigin("review.example"))).status).toBe(200)
    expect((await handle(sameOrigin("other.example"))).status).toBe(403)
    expect((await handle(sameOrigin("review.example", "cross-site"))).status).toBe(403)
  })

  it("answers preflight for allowed origins only", async () => {
    const { handle } = setup()
    const ok = await handle(req("/threads", { method: "OPTIONS" }))
    expect(ok.status).toBe(204)
    expect(ok.headers.get("Access-Control-Allow-Origin")).toBe("https://review.example")
    expect((await handle(req("/threads", { method: "OPTIONS", origin: "https://evil.example" }))).status).toBe(403)
  })

  it("creates, lists, replies and resolves", async () => {
    const { handle } = setup()
    const created = await handle(post("/threads", { pageKey: "/x", pageUrl: "https://review.example/x", anchor, body: "Hi", authorName: "Ana" }))
    expect(created.status).toBe(201)
    expect(created.headers.get("Access-Control-Allow-Origin")).toBe("https://review.example")
    const { thread } = (await created.json()) as { thread: { id: string } }

    expect((await handle(post(`/threads/${thread.id}/comments?page=/x`, { body: "Reply", authorName: "Ben" }))).status).toBe(201)
    const patched = await handle(req(`/threads/${thread.id}?page=/x`, { method: "PATCH", body: JSON.stringify({ resolved: true, authorName: "Ben" }) }))
    expect(((await patched.json()) as { thread: { resolved: boolean } }).thread.resolved).toBe(true)

    const list = (await (await handle(req("/threads?page=/x"))).json()) as { threads: { comments: unknown[] }[] }
    expect(list.threads).toHaveLength(1)
    expect(list.threads[0]?.comments).toHaveLength(2)
  })

  it("refuses AI names on comments, replies and resolving, saying to sign as the person", async () => {
    const { handle } = setup()
    const asAi = await handle(post("/threads", { pageKey: "/x", pageUrl: "https://review.example/x", anchor, body: "Hi", authorName: "Claude" }))
    expect(asAi.status).toBe(400)
    const err = ((await asAi.json()) as { error: { code: string; message: string } }).error
    expect(err.code).toBe("ai_name")
    expect(err.message).toMatch(/person you're working for/)

    const created = await handle(post("/threads", { pageKey: "/x", pageUrl: "https://review.example/x", anchor, body: "Hi", authorName: "Ana" }))
    const { thread } = (await created.json()) as { thread: { id: string } }
    expect((await handle(post(`/threads/${thread.id}/comments?page=/x`, { body: "Tracked", authorName: "ChatGPT" }))).status).toBe(400)
    const resolve = (name: string) =>
      handle(req(`/threads/${thread.id}?page=/x`, { method: "PATCH", body: JSON.stringify({ resolved: true, authorName: name }) }))
    expect((await resolve("Claude (for Ana)")).status).toBe(400)
    const ok = (await (await resolve("Ana")).json()) as { thread: { resolved: boolean; resolvedBy: string } }
    expect(ok.thread.resolvedBy).toBe("Ana")
  })

  it("validates input with readable errors", async () => {
    const { handle } = setup()
    const empty = await handle(post("/threads", { pageKey: "/x", anchor, body: "  ", authorName: "Ana" }))
    expect(empty.status).toBe(400)
    expect(await empty.json()).toEqual({ error: { code: "invalid", message: "Comment is empty" } })
    expect((await handle(post("/threads", { pageKey: "/x", anchor, body: "x".repeat(2001), authorName: "Ana" }))).status).toBe(413)
    expect((await handle(post("/threads", { pageKey: "/x", anchor: { selectors: 1 }, body: "x", authorName: "Ana" }))).status).toBe(400)
    expect((await handle(post("/threads/thr_nope/comments?page=/x", { body: "x", authorName: "Ana" }))).status).toBe(404)
  })

  it("rate-limits writes per guest", async () => {
    const { handle } = setup()
    const statuses: number[] = []
    for (let i = 0; i < 11; i++) {
      statuses.push((await handle(post("/threads", { pageKey: "/x", anchor, body: `n${String(i)}`, authorName: "Ana" }))).status)
    }
    expect(statuses.slice(0, 10).every((s) => s === 201)).toBe(true)
    const last = await handle(post("/threads", { pageKey: "/x", anchor, body: "again", authorName: "Ana" }))
    expect(last.status).toBe(429)
    expect(Number(last.headers.get("Retry-After"))).toBeGreaterThan(0)
  })

  it("answers 304 when the page hasn't changed, and a new ETag after a write", async () => {
    const { handle } = setup()
    const empty = await handle(req("/threads?page=/x"))
    const emptyTag = empty.headers.get("ETag")
    expect(emptyTag).toBeTruthy()
    expect((await handle(req("/threads?page=/x", { headers: { "If-None-Match": emptyTag ?? "" } }))).status).toBe(304)
    await handle(post("/threads", { pageKey: "/x", anchor, body: "Hi", authorName: "Ana" }))
    const after = await handle(req("/threads?page=/x", { headers: { "If-None-Match": emptyTag ?? "" } }))
    expect(after.status).toBe(200)
    const tag = after.headers.get("ETag") ?? ""
    expect(tag).not.toBe(emptyTag)
    const again = await handle(req("/threads?page=/x", { headers: { "If-None-Match": tag } }))
    expect(again.status).toBe(304)
    expect(again.headers.get("Access-Control-Expose-Headers")).toContain("ETag")
  })

  it("uses per-project rate limits", async () => {
    const store = createMemoryStore([{ ...project, settings: { limits: { writesPerGuestPerMinute: 2 } } }])
    const handle = createHandler({ store })
    const s = []
    for (let i = 0; i < 3; i++) s.push((await handle(post("/threads", { pageKey: "/x", anchor, body: "x", authorName: "A" }))).status)
    expect(s).toEqual([201, 201, 429])
  })
  it("asks for a passcode when the project has one", async () => {
    const store = createMemoryStore([{ ...project, requiresPasscode: true }])
    const res = await createHandler({ store, sessionSecret: "s" })(req("/threads?page=/x"))
    expect(res.status).toBe(401)
  })

  it("opens a session with the right passcode only", async () => {
    const store = createMemoryStore([{ ...project, requiresPasscode: true, passcodeHash: await hashPasscode("open sesame") }])
    const handle = createHandler({ store, sessionSecret: "test-secret" })
    const wrong = await handle(post("/session", { passcode: "nope" }))
    expect(wrong.status).toBe(401)
    expect(((await wrong.json()) as { error: { code: string } }).error.code).toBe("wrong_passcode")
    const ok = await handle(post("/session", { passcode: "open sesame" }))
    expect(ok.status).toBe(200)
    const { token } = (await ok.json()) as { token: string }
    const withToken = await handle(req("/threads?page=/x", { headers: { Authorization: `Bearer ${token}` } }))
    expect(withToken.status).toBe(200)
    const tampered = await handle(req("/threads?page=/x", { headers: { Authorization: `Bearer ${token}x` } }))
    expect(tampered.status).toBe(401)
  })

  it("limits passcode guesses", async () => {
    const store = createMemoryStore([{ ...project, requiresPasscode: true, passcodeHash: await hashPasscode("pw") }])
    const handle = createHandler({ store, sessionSecret: "s" })
    const s = []
    for (let i = 0; i < 6; i++) s.push((await handle(post("/session", { passcode: "guess" }))).status)
    expect(s).toEqual([401, 401, 401, 401, 401, 429])
  })

  it("uses Vercel Firewall rules when given checkRateLimit", async () => {
    const calls: string[] = []
    const limiter = createFirewallRateLimiter((id, { rateLimitKey }) => {
      calls.push(`${id}|${rateLimitKey ?? ""}`)
      return Promise.resolve({ rateLimited: id === "rc-writes-ip-minute" })
    })
    const handle = createHandler({ store: createMemoryStore([project]), rateLimiter: limiter })
    const res = await handle(post("/threads", { pageKey: "/x", anchor, body: "x", authorName: "A" }))
    expect(res.status).toBe(429)
    expect(calls).toEqual([
      `rc-writes-guest-minute|prj_1:${GUEST}`,
      `rc-writes-guest-day|prj_1:${GUEST}`,
      "rc-writes-ip-minute|prj_1:unknown",
    ])
  })

  it("falls back to the memory limiter when a Firewall rule is missing, and always limits passcode tries", async () => {
    const broken = createFirewallRateLimiter(() => Promise.resolve({ rateLimited: false, error: "rule not found" }))
    const handle = createHandler({ store: createMemoryStore([project]), rateLimiter: broken })
    const s = []
    for (let i = 0; i < 11; i++) s.push((await handle(post("/threads", { pageKey: "/x", anchor, body: "x", authorName: "A" }))).status)
    expect(s.at(-1)).toBe(429)

    const lenient = createFirewallRateLimiter(() => Promise.resolve({ rateLimited: false }))
    const store = createMemoryStore([{ ...project, requiresPasscode: true, passcodeHash: await hashPasscode("pw") }])
    const h2 = createHandler({ store, rateLimiter: lenient, sessionSecret: "s" })
    const tries = []
    for (let i = 0; i < 6; i++) tries.push((await h2(post("/session", { passcode: "guess" }))).status)
    expect(tries.at(-1)).toBe(429)
  })

  it("ends sessions when the passcode changes", async () => {
    const old = await hashPasscode("old")
    const { token } = createSessionToken("prj_1", "s", old)
    expect(verifySessionToken(token, "prj_1", "s", old)).toBe(true)
    expect(verifySessionToken(token, "prj_1", "s", await hashPasscode("new"))).toBe(false)
    expect(verifySessionToken(token, "prj_2", "s", old)).toBe(false)
  })

  it("stores page URLs without query, hash or unsafe schemes", async () => {
    const { handle } = setup()
    const make = async (pageUrl: string) =>
      ((await (await handle(post("/threads", { pageKey: "/x", pageUrl, anchor, body: "x", authorName: "A" }))).json()) as { thread: { pageUrl: string } }).thread.pageUrl
    expect(await make("https://review.example/x?token=secret#access_token=abc")).toBe("https://review.example/x")
    expect(await make("javascript:alert(1)")).toBe("")
    expect(await make("https://review.example")).toBe("https://review.example/")
  })

  describe("pictures", () => {
    /** The first bytes of a PNG: enough for the header check. */
    function png(width = 40, height = 30): Uint8Array {
      const b = new Uint8Array(64)
      b.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52])
      new DataView(b.buffer).setUint32(16, width)
      new DataView(b.buffer).setUint32(20, height)
      return b
    }
    const upload = (bytes: Uint8Array, type = "image/png", origin?: string | null) =>
      req("/images", { method: "POST", body: bytes, headers: { "Content-Type": type }, ...(origin !== undefined ? { origin } : {}) })
    type Image = { id: string; type: string; width: number; height: number; bytes: number; alt?: string }

    it("stores an upload in the project's store and answers with what it read", async () => {
      const { handle, store } = setup()
      const res = await handle(upload(png()))
      expect(res.status).toBe(201)
      expect(res.headers.get("Access-Control-Allow-Origin")).toBe("https://review.example")
      const { image } = (await res.json()) as { image: Image }
      expect(image).toEqual({ id: expect.stringMatching(/^img_[0-9a-f]{32}$/), type: "image/png", width: 40, height: 30, bytes: 64 })
      expect([...store.files.bytes.keys()]).toEqual([`projects/prj_1/images/${image.id}`])
    })

    it("refuses files whose bytes aren't the declared picture type, and other types", async () => {
      const { handle } = setup()
      const gif = new TextEncoder().encode("GIF89a, not a PNG at all, but long enough")
      const wrong = await handle(upload(gif))
      expect(wrong.status).toBe(400)
      expect(((await wrong.json()) as { error: { code: string } }).error.code).toBe("invalid")
      expect((await handle(upload(png(), "image/jpeg"))).status).toBe(400)
      expect((await handle(upload(png(), "image/svg+xml"))).status).toBe(400)
      expect((await handle(upload(png(9000, 10)))).status).toBe(400)
    })

    it("refuses pictures over 2 MB with 413", async () => {
      const { handle } = setup()
      const big = new Uint8Array(2 * 1024 * 1024 + 1)
      big.set(png())
      const res = await handle(upload(big))
      expect(res.status).toBe(413)
    })

    it("refuses uploads from other websites without CORS", async () => {
      const { handle, store } = setup()
      const res = await handle(upload(png(), "image/png", "https://evil.example"))
      expect(res.status).toBe(403)
      expect(res.headers.get("Access-Control-Allow-Origin")).toBeNull()
      expect(store.files.bytes.size).toBe(0)
    })

    it("serves a picture to allowed sites only, privately and never as a page", async () => {
      const { handle } = setup()
      const { image } = (await (await handle(upload(png()))).json()) as { image: Image }
      const res = await handle(req(`/images/${image.id}`))
      expect(res.status).toBe(200)
      expect(new Uint8Array(await res.arrayBuffer())).toEqual(png())
      expect(Object.fromEntries(res.headers)).toMatchObject({
        "content-type": "image/png",
        "cache-control": "private, max-age=31536000, immutable",
        "x-content-type-options": "nosniff",
        "content-security-policy": "default-src 'none'",
        "cross-origin-resource-policy": "same-site",
        // CORP only blocks no-cors loads (an <img> on another site); the overlay's CORS fetch still reads it.
        "access-control-allow-origin": "https://review.example",
      })
      expect((await handle(req(`/images/${image.id}`, { origin: "https://evil.example" }))).status).toBe(403)
      expect((await handle(req(`/images/img_${"0".repeat(32)}`))).status).toBe(404)
    })

    it("asks for the passcode session before an upload or a picture", async () => {
      const store = createMemoryStore([{ ...project, requiresPasscode: true, passcodeHash: await hashPasscode("pw") }])
      const handle = createHandler({ store, sessionSecret: "s" })
      expect((await handle(upload(png()))).status).toBe(401)
      expect((await handle(req(`/images/img_${"0".repeat(32)}`))).status).toBe(401)
    })

    it("attaches stored details to comments, and a picture is enough without text", async () => {
      const { handle } = setup()
      const { image } = (await (await handle(upload(png()))).json()) as { image: Image }
      // The browser's own claims about size or type are ignored.
      const created = await handle(
        post("/threads", { pageKey: "/x", anchor, body: "  ", authorName: "Ana", images: [{ id: image.id, alt: " The header ", width: 1, type: "text/html" }] })
      )
      expect(created.status).toBe(201)
      const { thread } = (await created.json()) as { thread: { id: string; comments: { body: string; images?: Image[] }[] } }
      expect(thread.comments[0]).toMatchObject({ body: "", images: [{ ...image, alt: "The header" }] })

      const reply = await handle(post(`/threads/${thread.id}/comments?page=/x`, { body: "", authorName: "Ben", images: [{ id: image.id }] }))
      expect(reply.status).toBe(201)
      expect(((await reply.json()) as { comment: { images: Image[] } }).comment.images).toEqual([image])
      expect((await handle(post(`/threads/${thread.id}/comments?page=/x`, { body: "", authorName: "Ben" }))).status).toBe(400)
    })

    it("lets only the guest who uploaded a picture attach it", async () => {
      const { handle } = setup()
      const { image } = (await (await handle(upload(png()))).json()) as { image: Image }
      expect(image).not.toHaveProperty("uploadedBy")
      const other = `guest_${"b".repeat(32)}`
      const asOther = req("/threads", {
        method: "POST",
        body: JSON.stringify({ pageKey: "/x", anchor, body: "mine now", authorName: "Eve", images: [{ id: image.id }] }),
      })
      // req() sets its own guest id: replace it.
      asOther.headers.set("X-Guest-Id", other)
      const res = await handle(asOther)
      expect(res.status).toBe(400)
      expect(await res.json()).toEqual({ error: { code: "invalid", message: "Unknown picture" } })
      expect((await handle(post("/threads", { pageKey: "/x", anchor, body: "", authorName: "Ana", images: [{ id: image.id }] }))).status).toBe(201)
    })

    it("limits uploads on top of writes, and picture loads apart from polling", async () => {
      const store = createMemoryStore([{ ...project, settings: { limits: { uploadsPerGuestPerDay: 2, imageReadsPerIpPerMinute: 2, readsPerIpPerMinute: 1 } } }])
      const handle = createHandler({ store })
      const s = []
      for (let i = 0; i < 3; i++) s.push((await handle(upload(png()))).status)
      expect(s).toEqual([201, 201, 429])
      // Uploads also count as writes: 2 uploads + 1 refused upload were 3 writes so far.
      const id = [...store.files.bytes.keys()][0]?.split("/").pop() ?? ""
      const reads = []
      for (let i = 0; i < 3; i++) reads.push((await handle(req(`/images/${id}`))).status)
      expect(reads).toEqual([200, 200, 429])
      // Polling has its own budget, untouched by picture loads.
      expect((await handle(req("/threads?page=/x"))).status).toBe(200)
    })

    it("says when a picture has too many pixels", async () => {
      const { handle } = setup()
      const res = await handle(upload(png(9000, 10)))
      expect(res.status).toBe(400)
      expect(((await res.json()) as { error: { code: string } }).error.code).toBe("picture_too_large")
    })

    it("refuses unknown picture ids and another project's pictures", async () => {
      const other: Project = { ...project, id: "prj_2", publicKey: "pk_other" }
      const store = createMemoryStore([project, other])
      const handle = createHandler({ store })
      const unknown = await handle(post("/threads", { pageKey: "/x", anchor, body: "x", authorName: "Ana", images: [{ id: `img_${"0".repeat(32)}` }] }))
      expect(unknown.status).toBe(400)
      expect(await unknown.json()).toEqual({ error: { code: "invalid", message: "Unknown picture" } })

      // Uploaded to prj_2, then named in a comment on prj_1 (the same memory store holds both).
      const theirs = (await (await handle(req("/images", { method: "POST", key: "pk_other", body: png(), headers: { "Content-Type": "image/png" } }))).json()) as { image: Image }
      const foreign = await handle(post("/threads", { pageKey: "/x", anchor, body: "x", authorName: "Ana", images: [{ id: theirs.image.id }] }))
      expect(foreign.status).toBe(400)
      expect((await handle(req(`/images/${theirs.image.id}`))).status).toBe(404)
      expect((await handle(post("/threads", { pageKey: "/x", anchor, body: "x", authorName: "Ana", images: [{ id: "../pages/x" }] }))).status).toBe(400)
    })
  })
})
