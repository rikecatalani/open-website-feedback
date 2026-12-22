import { describe, expect, it } from "vitest"
import { createHttpAdapter, type FetchLike } from "./http.js"
import type { Thread } from "./types.js"

const thread: Thread = {
  id: "thr_1",
  pageKey: "/a",
  pageUrl: "",
  anchor: { selectors: ["#a"], stable: true, x: 0, y: 0, pageX: 0, pageY: 0, viewportWidth: 1 },
  comments: [],
  resolved: false,
  createdAt: "2026-12-02T00:00:00.000Z",
  updatedAt: "2026-12-02T00:00:00.000Z",
}

function memoryStorage() {
  const m = new Map<string, string>()
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) }
}

type Call = { url: string; method: string; headers: Record<string, string>; body?: string; file?: Blob }

function fakeFetch(respond: (c: Call) => { status: number; body?: unknown; etag?: string; blob?: Blob }) {
  const calls: Call[] = []
  const f: FetchLike = (url, init) => {
    const call = { url, ...init, body: typeof init.body === "string" ? init.body : undefined, file: typeof init.body === "string" ? undefined : init.body }
    calls.push(call)
    const r = respond(call)
    return Promise.resolve({
      status: r.status,
      ok: r.status >= 200 && r.status < 300,
      headers: { get: (n: string) => (n.toLowerCase() === "etag" ? (r.etag ?? null) : null) },
      json: () => Promise.resolve(r.body),
      blob: () => Promise.resolve(r.blob ?? new Blob([])),
    })
  }
  return { f, calls }
}

describe("HTTP adapter", () => {
  it("sends the last ETag and reuses the threads on 304", async () => {
    const { f, calls } = fakeFetch((c) => (c.headers["If-None-Match"] === '"v1"' ? { status: 304 } : { status: 200, body: { threads: [thread] }, etag: '"v1"' }))
    const a = createHttpAdapter({ baseUrl: "https://api.example/api/v1/", projectKey: "pk_x", storage: memoryStorage(), fetch: f })
    expect(await a.listThreads({ pageKey: "/a" })).toEqual([thread])
    expect(await a.listThreads({ pageKey: "/a" })).toEqual([thread])
    expect(calls[0]?.url).toBe("https://api.example/api/v1/threads?key=pk_x&page=%2Fa")
    expect(calls[1]?.headers["If-None-Match"]).toBe('"v1"')
    expect(calls[0]?.headers["X-Guest-Id"]).toMatch(/^guest_[0-9a-f]{32}$/)
  })

  it("names the page on thread routes", async () => {
    const { f, calls } = fakeFetch((c) => (c.method === "GET" ? { status: 200, body: { threads: [thread] }, etag: '"v"' } : { status: 201, body: { comment: {} } }))
    const a = createHttpAdapter({ baseUrl: "https://api.example/api/v1", projectKey: "pk_x", fetch: f })
    await a.listThreads({ pageKey: "/a" })
    await a.addComment({ threadId: "thr_1", body: "hi", author: { id: "g", name: "Ana" } })
    expect(calls[1]?.url).toBe("https://api.example/api/v1/threads/thr_1/comments?key=pk_x&page=%2Fa")
    expect(JSON.parse(calls[1]?.body ?? "{}")).toEqual({ body: "hi", authorName: "Ana" })
  })

  it("turns errors and network failures into CommentsError codes", async () => {
    const offline: FetchLike = () => Promise.reject(new Error("offline"))
    const a = createHttpAdapter({ baseUrl: "https://x", projectKey: "k", fetch: offline })
    await expect(a.listThreads({ pageKey: "/" })).rejects.toMatchObject({ code: "unavailable" })
    const { f } = fakeFetch(() => ({ status: 429, body: { error: { code: "rate_limited", message: "Slow down" } } }))
    await expect(createHttpAdapter({ baseUrl: "https://x", projectKey: "k", fetch: f }).listThreads({ pageKey: "/" })).rejects.toMatchObject({
      code: "rate_limited",
      message: "Slow down",
    })
  })

  it("keeps the passcode session and sends it as a bearer token", async () => {
    const storage = memoryStorage()
    const { f, calls } = fakeFetch((c) => (c.url.includes("/session") ? { status: 200, body: { token: "tok" } } : { status: 200, body: { threads: [] }, etag: '"e"' }))
    const a = createHttpAdapter({ baseUrl: "https://x", projectKey: "k", storage, fetch: f })
    await a.unlock("pw")
    await a.listThreads({ pageKey: "/" })
    expect(calls[1]?.headers.Authorization).toBe("Bearer tok")
    // A new adapter in the same browser reuses it.
    await createHttpAdapter({ baseUrl: "https://x", projectKey: "k", storage, fetch: f }).listThreads({ pageKey: "/" })
    expect(calls[2]?.headers.Authorization).toBe("Bearer tok")
  })

  it("uploads a picture as raw bytes and loads it back with the same headers", async () => {
    const storage = memoryStorage()
    const picture = new Blob([pngBytes(4, 3)], { type: "image/png" })
    const ref = { id: `img_${"c".repeat(32)}`, type: "image/png", width: 4, height: 3, bytes: 24 }
    const { f, calls } = fakeFetch((c) =>
      c.url.includes("/session")
        ? { status: 200, body: { token: "tok" } }
        : c.method === "POST"
          ? { status: 201, body: { image: ref } }
          : { status: 200, blob: picture }
    )
    const a = createHttpAdapter({ baseUrl: "https://x/api/v1", projectKey: "k", storage, fetch: f })
    await a.unlock("pw")
    expect(await a.uploadImage(picture)).toEqual(ref)
    expect(calls[1]).toMatchObject({ url: "https://x/api/v1/images?key=k", method: "POST", file: picture })
    expect(calls[1]?.headers).toMatchObject({ "Content-Type": "image/png", Authorization: "Bearer tok", "X-Guest-Id": expect.stringMatching(/^guest_/) })
    const loaded = await a.loadImage({ ...ref, type: "image/png" })
    expect(loaded.type).toBe("image/png")
    expect(loaded.size).toBe(picture.size)
    expect(calls[2]).toMatchObject({ url: `https://x/api/v1/images/${ref.id}?key=k`, method: "GET" })
    expect(calls[2]?.headers.Authorization).toBe("Bearer tok")
  })

  it("never hands back a picture as anything but its picture type", async () => {
    const html = new Blob(["<script>alert(1)</script>"], { type: "text/html" })
    const { f, calls } = fakeFetch(() => ({ status: 200, blob: html }))
    const a = createHttpAdapter({ baseUrl: "https://x", projectKey: "k", fetch: f })
    const ref = { id: `img_${"c".repeat(32)}`, width: 1, height: 1, bytes: 1 }
    // A server that answers text/html still gives a WebP blob…
    expect((await a.loadImage({ ...ref, type: "image/webp" })).type).toBe("image/webp")
    // …and a comment claiming another type is refused before any request.
    await expect(a.loadImage({ ...ref, type: "text/html" as "image/png" })).rejects.toMatchObject({ code: "invalid" })
    expect(calls).toHaveLength(1)
  })

  it("refuses other file types and big files before uploading, and sends picture ids with comments", async () => {
    const { f, calls } = fakeFetch(() => ({ status: 201, body: { thread: { ...thread, id: "thr_2" } } }))
    const a = createHttpAdapter({ baseUrl: "https://x", projectKey: "k", fetch: f })
    await expect(a.uploadImage(new Blob(["GIF89a"], { type: "image/gif" }))).rejects.toMatchObject({ code: "invalid" })
    await expect(a.uploadImage(new Blob([new Uint8Array(2 * 1024 * 1024 + 1)], { type: "image/png" }))).rejects.toMatchObject({ code: "too_long" })
    expect(calls).toHaveLength(0)
    const images = [{ id: `img_${"d".repeat(32)}`, alt: "Header" }]
    await a.createThread({ pageKey: "/a", pageUrl: "", anchor: thread.anchor, body: "", author: { id: "g", name: "Ana" }, images })
    expect(JSON.parse(calls[0]?.body ?? "{}")).toMatchObject({ body: "", images })
  })
})

/** The first bytes of a PNG of the given size: enough for the header check. */
function pngBytes(width: number, height: number): Uint8Array {
  const b = new Uint8Array(24)
  b.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52])
  new DataView(b.buffer).setUint32(16, width)
  new DataView(b.buffer).setUint32(20, height)
  return b
}
