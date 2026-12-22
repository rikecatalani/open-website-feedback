import { mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { BlobPreconditionFailedError } from "@vercel/blob"
import { afterEach, describe, expect, it } from "vitest"
import type { BlobApi } from "./blob-files.js"
import { createDiskFiles } from "./file-store.js"
import { createMemoryFiles, etagFor, type Files } from "./files.js"
import { createPageStore } from "./page-store.js"
import { seedRegistry } from "./seed.js"
import { createBlobStore, REGISTRY_PATH, storedSessionSecret, type Project } from "./store.js"

const anchor = { selectors: ["#a"], stable: true, x: 0.5, y: 0.5, pageX: 1, pageY: 2, viewportWidth: 1000 }
const author = { id: `guest_${"b".repeat(32)}`, name: "Ana" }

/** Files whose reads are slow, so parallel writers really do collide. */
function slowReads(files: Files): Files & { conflicts: number } {
  const wrapped = {
    conflicts: 0,
    async read(...args: Parameters<Files["read"]>) {
      await new Promise((r) => setTimeout(r, Math.random() * 3))
      return files.read(...args)
    },
    async write(...args: Parameters<Files["write"]>) {
      try {
        return await files.write(...args)
      } catch (err) {
        wrapped.conflicts++
        throw err
      }
    },
    list: (p: string) => files.list(p),
  }
  return wrapped
}

async function fiftyAtOnce(files: Files & { conflicts: number }) {
  const store = createPageStore(files, "prj", { maxAttempts: 60, backoff: (n) => new Promise((r) => setTimeout(r, Math.random() * 3 * n)) })
  const bodies = Array.from({ length: 50 }, (_, i) => `comment ${String(i)}`)
  const results = await Promise.allSettled(bodies.map((body) => store.createThread({ pageKey: "/busy", pageUrl: "", anchor, body, author })))
  const page = await store.readPage("/busy")
  if (page.notModified) throw new Error("unexpected 304")
  return { results, page, conflicts: files.conflicts, bodies }
}

describe("page store: ETag read-modify-write", () => {
  it("keeps all 50 comments written at once (memory files)", async () => {
    const { results, page, conflicts, bodies } = await fiftyAtOnce(slowReads(createMemoryFiles()))
    expect(results.every((r) => r.status === "fulfilled")).toBe(true)
    expect(page.threads.map((t) => t.comments[0]?.body).sort()).toEqual([...bodies].sort())
    // The retry loop was really exercised.
    expect(conflicts).toBeGreaterThan(0)
  })

  it("gives up with 503 'unavailable' after too many conflicts, without writing", async () => {
    const files = createMemoryFiles()
    const alwaysConflicting: Files = {
      ...files,
      async write(path, text, o) {
        await files.write(path, text, o)
        // Someone else always writes right after the read.
        throw new (await import("./files.js")).WriteConflictError(path)
      },
    }
    const store = createPageStore(alwaysConflicting, "prj", { maxAttempts: 3, backoff: () => Promise.resolve() })
    await expect(store.createThread({ pageKey: "/x", pageUrl: "", anchor, body: "x", author })).rejects.toMatchObject({ code: "unavailable" })
  })
})

describe("disk files", () => {
  let dir = ""
  afterEach(async () => {
    if (dir) await rm(dir, { recursive: true, force: true })
  })

  it("keeps all 50 comments written at once and lists page files", async () => {
    dir = await mkdtemp(join(tmpdir(), "rc-"))
    const { results, page, conflicts } = await fiftyAtOnce(slowReads(createDiskFiles(dir)))
    expect(results.filter((r) => r.status === "rejected")).toEqual([])
    expect(page.threads).toHaveLength(50)
    expect(conflicts).toBeGreaterThan(0)
    expect(await createDiskFiles(dir).list("projects/prj/pages/")).toHaveLength(1)
  })

  it("answers not modified for a matching ETag and refuses stale writes", async () => {
    dir = await mkdtemp(join(tmpdir(), "rc-"))
    const files = createDiskFiles(dir)
    const tag = await files.write("a.json", "{}", { ifMatch: null })
    expect(tag).toBe(await etagFor("{}"))
    expect(await files.read("a.json", { ifNoneMatch: tag })).toEqual({ notModified: true, etag: tag })
    await expect(files.write("a.json", "{1}", { ifMatch: '"old"' })).rejects.toThrow(/changed/)
    await expect(files.write("a.json", "{1}", { ifMatch: null })).rejects.toThrow(/changed/)
    await expect(files.write("../escape.json", "{}", { ifMatch: null })).rejects.toThrow(/outside/)
  })

  it("keeps pictures with their content type and never overwrites one", async () => {
    dir = await mkdtemp(join(tmpdir(), "rc-"))
    const files = createDiskFiles(dir)
    const bytes = new Uint8Array([1, 2, 3])
    await files.putBytes("projects/p/images/img_1", bytes, "image/webp")
    expect(await files.getBytes("projects/p/images/img_1")).toEqual({ bytes, contentType: "image/webp" })
    await expect(files.putBytes("projects/p/images/img_1", new Uint8Array([9]), "image/png")).rejects.toThrow(/changed/)
    // The losing write changed nothing, not even the content type.
    expect(await files.getBytes("projects/p/images/img_1")).toEqual({ bytes, contentType: "image/webp" })
    expect(await files.getBytes("projects/p/images/img_2")).toBeNull()
  })
})

/** A fake of the three @vercel/blob calls, per token, with real ETag rules. */
function fakeBlob() {
  const stores = new Map<string, Map<string, { text: string; etag: string; contentType?: string }>>()
  const storeFor = (token = "") => {
    let s = stores.get(token)
    if (!s) {
      s = new Map()
      stores.set(token, s)
    }
    return s
  }
  let n = 0
  const api = {
    get: ((path: string, o: { token?: string; ifNoneMatch?: string }) => {
      const f = storeFor(o.token).get(path)
      if (!f) return Promise.resolve(null)
      if (o.ifNoneMatch === f.etag) return Promise.resolve({ statusCode: 304, stream: null, blob: { etag: f.etag } })
      // Like the real store after an overwrite: reads report a weak ETag; put's ifMatch only takes the strong one.
      return Promise.resolve({
        statusCode: 200,
        stream: new Response(f.text).body,
        blob: { etag: f.etag === '"e1"' ? f.etag : `W/${f.etag}`, contentType: f.contentType ?? "application/json" },
      })
    }) as unknown as BlobApi["get"],
    put: ((path: string, text: string, o: { token?: string; ifMatch?: string; allowOverwrite?: boolean; contentType?: string }) => {
      const s = storeFor(o.token)
      const f = s.get(path)
      if (o.ifMatch !== undefined && f?.etag !== o.ifMatch) return Promise.reject(new BlobPreconditionFailedError())
      if (!o.allowOverwrite && f) return Promise.reject(new Error("This blob already exists"))
      const etag = `"e${String(++n)}"`
      s.set(path, { text, etag, contentType: o.contentType })
      return Promise.resolve({ pathname: path, etag })
    }) as unknown as BlobApi["put"],
    list: ((o: { token?: string; prefix: string }) =>
      Promise.resolve({
        blobs: [...storeFor(o.token).keys()].filter((k) => k.startsWith(o.prefix)).map((pathname) => ({ pathname })),
        hasMore: false,
      })) as unknown as BlobApi["list"],
  }
  return { api, stores }
}

describe("Blob store", () => {
  const projects: Project[] = [
    { id: "own", publicKey: "pk_own", name: "Internal", allowedOrigins: [], requiresPasscode: false },
    { id: "client", publicKey: "pk_client", name: "Client", allowedOrigins: [], requiresPasscode: false, settings: { blobStore: "client" } },
    { id: "x", publicKey: "pk_x", name: "Missing store", allowedOrigins: [], requiresPasscode: false, settings: { blobStore: "ACME" } },
  ]

  async function setup() {
    const { api, stores } = fakeBlob()
    await api.put(REGISTRY_PATH, JSON.stringify({ projects }), { access: "private", token: "default-token", allowOverwrite: true })
    const store = createBlobStore({ BLOB_READ_WRITE_TOKEN: "default-token", BLOB_READ_WRITE_TOKEN_CLIENT: "client-token" }, api)
    return { store, stores }
  }

  it("writes each project to its own store, never the default for a client", async () => {
    const { store, stores } = await setup()
    const client = await store.projectByKey("pk_client")
    const internal = await store.projectByKey("pk_own")
    if (!client || !internal) throw new Error("projects not found")
    await store.pages(client).createThread({ pageKey: "/a", pageUrl: "", anchor, body: "client", author })
    await store.pages(internal).createThread({ pageKey: "/a", pageUrl: "", anchor, body: "internal", author })
    const keys = (token: string) => [...(stores.get(token)?.keys() ?? [])]
    expect(keys("client-token")).toEqual([expect.stringMatching(/^projects\/client\/pages\//)])
    expect(keys("default-token").some((k) => k.startsWith("projects/client/"))).toBe(false)
    expect(keys("default-token").some((k) => k.startsWith("projects/own/"))).toBe(true)
  })

  it("keeps a client's pictures in its own store, privately, and never overwrites one", async () => {
    const { store, stores } = await setup()
    const client = await store.projectByKey("pk_client")
    if (!client) throw new Error("project not found")
    const png = new Uint8Array(24)
    png.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52, 0, 0, 0, 2, 0, 0, 0, 2])
    const image = await store.images(client).save(png, "image/png", author.id)
    const keys = [...(stores.get("client-token")?.keys() ?? [])]
    expect(keys).toEqual([`projects/client/images/${image.id}`, `projects/client/images/${image.id}.json`])
    expect(JSON.parse(String(stores.get("client-token")?.get(`projects/client/images/${image.id}.json`)?.text))).toMatchObject({ uploadedBy: author.id })
    expect(await store.images(client).load(image.id)).toEqual({ bytes: png, contentType: "image/png" })
    expect(await store.images(client).attach([{ id: image.id }], author.id)).toEqual([image])
    const internal = await store.projectByKey("pk_own")
    if (!internal) throw new Error("project not found")
    await expect(store.images(internal).attach([{ id: image.id }], author.id)).rejects.toThrow(/Unknown picture/)
  })

  it("answers 'unavailable' when a project's store variable is missing", async () => {
    const { store } = await setup()
    const p = await store.projectByKey("pk_x")
    if (!p) throw new Error("project not found")
    expect(() => store.pages(p)).toThrow(/isn't configured/)
  })

  it("retries on BlobPreconditionFailedError and loses nothing", async () => {
    const { store } = await setup()
    const p = await store.projectByKey("pk_client")
    if (!p) throw new Error("project not found")
    const pages = store.pages(p)
    await Promise.all(Array.from({ length: 10 }, (_, i) => pages.createThread({ pageKey: "/b", pageUrl: "", anchor, body: `c${String(i)}`, author })))
    const read = await pages.readPage("/b")
    expect(read.notModified ? 0 : read.threads.length).toBe(10)
    const tag = read.notModified ? "" : (read.etag ?? "")
    expect(await pages.readPage("/b", tag)).toEqual({ notModified: true, etag: tag })
  })
})

describe("stored session secret", () => {
  it("is generated once and shared by every instance", async () => {
    const files = createMemoryFiles()
    const [a, b] = await Promise.all([storedSessionSecret(files)(), storedSessionSecret(files)()])
    expect(a).toMatch(/^[\w-]{43}$/)
    expect(b).toBe(a)
    expect(await storedSessionSecret(files)()).toBe(a)
  })
})

describe("registry seed", () => {
  const projects: Project[] = [{ id: "p", publicKey: "pk_p", name: "P", allowedOrigins: ["https://site.example"], requiresPasscode: false }]

  it("writes the registry when there's none, and never changes a project that's there", async () => {
    const files = createMemoryFiles()
    expect(await seedRegistry(files, [])).toBe(false)
    expect(await files.read(REGISTRY_PATH)).toBeNull()
    expect(await seedRegistry(files, projects)).toBe(true)
    expect(await seedRegistry(files, [{ ...projects[0], name: "Changed" } as Project])).toBe(false)
    const res = await files.read(REGISTRY_PATH)
    expect(res && !res.notModified && JSON.parse(res.text).projects[0].name).toBe("P")
  })

  it("adds new projects to an existing registry without changing the ones there", async () => {
    const files = createMemoryFiles()
    expect(await seedRegistry(files, projects)).toBe(true)
    const client: Project = { id: "c", publicKey: "pk_c", name: "Client", allowedOrigins: ["https://client.example"], requiresPasscode: false }
    const sameKey: Project = { ...client, id: "c2" }
    expect(await seedRegistry(files, [{ ...projects[0], name: "Changed" } as Project, client, sameKey])).toBe(true)
    expect(await seedRegistry(files, [...projects, client])).toBe(false)
    const res = await files.read(REGISTRY_PATH)
    const stored = (res && !res.notModified ? JSON.parse(res.text).projects : []) as Project[]
    expect(stored.map((p) => `${p.id}:${p.name}`)).toEqual(["p:P", "c:Client"])
  })
})
