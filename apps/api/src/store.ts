import { CommentsError } from "open-website-feedback-core"
import { createBlobFiles, type BlobApi } from "./blob-files.js"
import { createDiskFiles } from "./file-store.js"
import { createMemoryFiles, WriteConflictError, type ByteFiles, type Files } from "./files.js"
import { createImageStore, type ImageStore } from "./image-store.js"
import { createPageStore, type PageStore, type PageStoreOptions } from "./page-store.js"
import type { Limits } from "./rate-limit.js"

/** A project as stored in registry/projects.json (docs/design.md, section 3). */
export interface Project {
  id: string
  publicKey: string
  name: string
  /** Exact origins, e.g. "https://example.com". */
  allowedOrigins: string[]
  /** True when a passcode session is required. */
  requiresPasscode: boolean
  /** `scrypt$<salt>$<hash>` (passcode.ts). Set when requiresPasscode is true. */
  passcodeHash?: string
  settings?: ProjectSettings
}

export interface ProjectSettings {
  /**
   * The client's own Blob store, by name (e.g. "ACME" → env BLOB_READ_WRITE_TOKEN_ACME).
   * Absent: the default store (BLOB_READ_WRITE_TOKEN). Never a token.
   */
  blobStore?: string
  /** Overrides of the default rate limits for this project. */
  limits?: Partial<Limits>
}

/** Storage behind the API: the project registry, and each project's pages. */
export interface Store {
  projectByKey(publicKey: string): Promise<Project | null>
  pages(project: Project): PageStore
  /** The project's pictures, in the same store as its pages. */
  images(project: Project): ImageStore
}

export const REGISTRY_PATH = "registry/projects.json"
const REGISTRY_TTL_MS = 60_000

interface StoreOptions {
  /** Where the registry lives (the default store). */
  registry: Files
  /** The files of a project's store. Throw CommentsError("unavailable") if it isn't set up. */
  filesFor: (project: Project) => Files & ByteFiles
  pageStore?: PageStoreOptions
}

/** A store over any Files backend: the registry in one place, pages per project. */
export function createStore({ registry, filesFor, pageStore }: StoreOptions): Store {
  let cache: { at: number; projects: Project[] } | null = null
  async function projects(): Promise<Project[]> {
    if (cache && Date.now() - cache.at < REGISTRY_TTL_MS) return cache.projects
    const res = await registry.read(REGISTRY_PATH)
    const list = res && !res.notModified ? ((JSON.parse(res.text) as { projects?: Project[] }).projects ?? []) : []
    cache = { at: Date.now(), projects: list }
    return list
  }
  const stores = new Map<string, PageStore>()
  const imageStores = new Map<string, ImageStore>()
  return {
    async projectByKey(publicKey) {
      return (await projects()).find((p) => p.publicKey === publicKey) ?? null
    },
    pages(project) {
      let s = stores.get(project.id)
      if (!s) {
        s = createPageStore(filesFor(project), project.id, pageStore)
        stores.set(project.id, s)
      }
      return s
    },
    images(project) {
      let s = imageStores.get(project.id)
      if (!s) {
        s = createImageStore(filesFor(project), project.id)
        imageStores.set(project.id, s)
      }
      return s
    },
  }
}

/** Writes the registry file (seeding, admin scripts). */
export async function writeRegistry(files: Files, projects: Project[]): Promise<void> {
  const current = await files.read(REGISTRY_PATH)
  await files.write(REGISTRY_PATH, JSON.stringify({ projects }, null, 2), {
    ifMatch: current && !current.notModified ? current.etag : null,
  })
}

/** In-memory store for tests. */
export function createMemoryStore(projects: Project[], pageStore?: PageStoreOptions): Store & { files: ReturnType<typeof createMemoryFiles> } {
  const files = createMemoryFiles()
  files.data.set(REGISTRY_PATH, { text: JSON.stringify({ projects }), etag: '"r"' })
  return { files, ...createStore({ registry: files, filesFor: () => files, pageStore }) }
}

/** A folder on disk for local runs. One folder holds the registry and every project. */
export function createDiskStore(root: string, pageStore?: PageStoreOptions): Store & { files: Files & ByteFiles } {
  const files = createDiskFiles(root)
  return { files, ...createStore({ registry: files, filesFor: () => files, pageStore }) }
}

/** Env var holding a store's token: the default store, or a named client store. */
export function blobTokenVar(storeName?: string): string {
  return storeName ? `BLOB_READ_WRITE_TOKEN_${storeName.toUpperCase()}` : "BLOB_READ_WRITE_TOKEN"
}

/**
 * Vercel Blob: the registry in the default store; each project's pages in
 * its own store (`settings.blobStore`) or the default. A missing client store
 * answers 503; it never falls back to the default store.
 */
export function createBlobStore(env: Record<string, string | undefined>, blob?: BlobApi): Store {
  const tokenFor = (storeName?: string) => {
    const token = env[blobTokenVar(storeName)]
    if (!token) throw new CommentsError("unavailable", "The comments service isn't configured yet")
    return token
  }
  const filesByStore = new Map<string, Files & ByteFiles>()
  const filesFor = (storeName?: string) => {
    const key = storeName ?? ""
    let f = filesByStore.get(key)
    if (!f) {
      f = createBlobFiles(tokenFor(storeName), blob)
      filesByStore.set(key, f)
    }
    return f
  }
  return createStore({
    registry: {
      read: (p, o) => filesFor().read(p, o),
      write: (p, t, o) => filesFor().write(p, t, o),
      list: (p) => filesFor().list(p),
    },
    filesFor: (project) => filesFor(project.settings?.blobStore),
  })
}

export const SESSION_SECRET_PATH = "registry/session-secret.json"

/**
 * The session-signing secret kept in the default store's private registry
 * folder, generated on first use. Used when RC_SESSION_SECRET isn't set, so
 * no secret has to be typed into a dashboard. Two instances racing to create
 * it: the ETag write lets one win and the other reads the winner's.
 */
export function storedSessionSecret(files: Files): () => Promise<string> {
  let cached: Promise<string> | null = null
  async function load(): Promise<string> {
    for (let attempt = 0; attempt < 3; attempt++) {
      const res = await files.read(SESSION_SECRET_PATH)
      if (res && !res.notModified) return (JSON.parse(res.text) as { secret: string }).secret
      const fresh = Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString("base64url")
      try {
        await files.write(SESSION_SECRET_PATH, JSON.stringify({ secret: fresh }), { ifMatch: null })
        return fresh
      } catch (err) {
        if (!(err instanceof WriteConflictError)) throw err
      }
    }
    throw new CommentsError("unavailable", "Couldn't set up passcode sessions")
  }
  return () => {
    cached ??= load().catch((err: unknown) => {
      cached = null
      throw err
    })
    return cached
  }
}

/** The default Blob store's files (registry, session secret), or null when it isn't set up. */
export function defaultBlobFiles(env: Record<string, string | undefined>, blob?: BlobApi): Files | null {
  const token = env[blobTokenVar()]
  return token ? createBlobFiles(token, blob) : null
}

/** Used until the default store is set up: every project request answers 503. */
export function createUnconfiguredStore(): Store {
  const fail = () => {
    throw new CommentsError("unavailable", "The comments service isn't configured yet")
  }
  return { projectByKey: fail, pages: fail, images: fail }
}
