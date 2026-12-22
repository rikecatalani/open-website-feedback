import { describe, expect, it, vi } from "vitest"
import { createMemoryAdapter } from "./memory.js"

const anchor = { selectors: ["#a"], stable: true, x: 0.5, y: 0.5, pageX: 10, pageY: 20, viewportWidth: 1440 }
const ana = { id: "guest_a", name: "Ana" }
const ben = { id: "guest_b", name: "Ben" }

function clock() {
  let t = Date.parse("2026-12-02T10:00:00Z")
  return () => new Date((t += 1000))
}

describe("createMemoryAdapter", () => {
  it("creates, lists per page, replies and resolves", async () => {
    const a = createMemoryAdapter({ now: clock() })
    const t = await a.createThread({ pageKey: "/x", pageUrl: "http://l/x", anchor, body: "First", author: ana })
    await a.createThread({ pageKey: "/y", pageUrl: "http://l/y", anchor, body: "Other page", author: ana })
    await a.addComment({ threadId: t.id, body: "Reply", author: ben })
    const resolved = await a.updateThread({ threadId: t.id, resolved: true, actor: ben })
    expect(resolved).toMatchObject({ resolved: true, resolvedBy: "Ben" })

    const list = await a.listThreads({ pageKey: "/x" })
    expect(list).toHaveLength(1)
    expect(list[0]?.comments.map((c) => c.body)).toEqual(["First", "Reply"])

    const reopened = await a.updateThread({ threadId: t.id, resolved: false, actor: ana })
    expect(reopened.resolved).toBe(false)
    expect(reopened.resolvedBy).toBeUndefined()
  })

  it("returns only threads changed since a time", async () => {
    const a = createMemoryAdapter({ now: clock() })
    const t1 = await a.createThread({ pageKey: "/x", pageUrl: "", anchor, body: "1", author: ana })
    await a.createThread({ pageKey: "/x", pageUrl: "", anchor, body: "2", author: ana })
    const since = t1.updatedAt
    expect((await a.listThreads({ pageKey: "/x", since })).map((t) => t.comments[0]?.body)).toEqual(["2"])
  })

  it("moves a pin", async () => {
    const a = createMemoryAdapter()
    const t = await a.createThread({ pageKey: "/x", pageUrl: "", anchor, body: "1", author: ana })
    const moved = await a.updateThread({ threadId: t.id, anchor: { ...anchor, selectors: ["#b"] }, actor: ana })
    expect(moved.anchor.selectors).toEqual(["#b"])
  })

  it("validates like the API", async () => {
    const a = createMemoryAdapter()
    await expect(a.createThread({ pageKey: "/x", pageUrl: "", anchor, body: " ", author: ana })).rejects.toThrow(/empty/)
    await expect(a.addComment({ threadId: "nope", body: "x", author: ana })).rejects.toMatchObject({ code: "not_found" })
  })

  it("lets only the author delete a comment, and drops empty threads", async () => {
    const a = createMemoryAdapter()
    const t = await a.createThread({ pageKey: "/x", pageUrl: "", anchor, body: "1", author: ana })
    const id = t.comments[0]?.id ?? ""
    await expect(a.deleteComment?.({ commentId: id, actor: ben })).rejects.toMatchObject({ code: "forbidden" })
    await a.deleteComment?.({ commentId: id, actor: ana })
    expect(await a.listThreads({ pageKey: "/x" })).toEqual([])
  })

  it("never hands out its own objects", async () => {
    const a = createMemoryAdapter()
    const t = await a.createThread({ pageKey: "/x", pageUrl: "", anchor, body: "1", author: ana })
    t.comments.push({ ...t.comments[0]!, body: "tampered" }) // non-null: just created with one comment
    expect((await a.listThreads({ pageKey: "/x" }))[0]?.comments).toHaveLength(1)
  })

  it("notifies subscribers and onChange", async () => {
    const onChange = vi.fn()
    const a = createMemoryAdapter({ onChange })
    const listener = vi.fn()
    const off = a.transport.watch("/x", listener)
    await a.createThread({ pageKey: "/x", pageUrl: "", anchor, body: "1", author: ana })
    off()
    await a.createThread({ pageKey: "/x", pageUrl: "", anchor, body: "2", author: ana })
    expect(listener).toHaveBeenCalledTimes(1)
    expect(onChange).toHaveBeenCalledTimes(2)
  })

  it("stores pictures, attaches them to comments and loads them back", async () => {
    const a = createMemoryAdapter({ now: clock() })
    const bytes = new Uint8Array(24)
    bytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52, 0, 0, 0, 40, 0, 0, 0, 30])
    const ref = await a.uploadImage(new Blob([bytes], { type: "image/png" }))
    expect(ref).toMatchObject({ id: expect.stringMatching(/^img_[0-9a-f]{32}$/), type: "image/png", width: 40, height: 30, bytes: 24 })

    // A picture is enough: the text may be empty.
    const t = await a.createThread({ pageKey: "/x", pageUrl: "", anchor, body: " ", author: ana, images: [{ id: ref.id, alt: " Header " }] })
    expect(t.comments[0]).toMatchObject({ body: "", images: [{ ...ref, alt: "Header" }] })
    const loaded = await a.loadImage(ref)
    expect(new Uint8Array(await loaded.arrayBuffer())).toEqual(bytes)

    const reply = await a.addComment({ threadId: t.id, body: "Text only", author: ben })
    expect(reply.images).toBeUndefined()
    await expect(a.addComment({ threadId: t.id, body: "", author: ben })).rejects.toMatchObject({ code: "invalid" })
    await expect(a.addComment({ threadId: t.id, body: "x", author: ben, images: [{ id: `img_${"0".repeat(32)}` }] })).rejects.toThrow(/Unknown picture/)
    await expect(a.uploadImage(new Blob(["not a picture"], { type: "image/png" }))).rejects.toMatchObject({ code: "invalid" })
  })
})
