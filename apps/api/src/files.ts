/*
 * The smallest storage the service needs: JSON files with ETags and
 * compare-and-swap writes. Vercel Blob (blob-store.ts), a folder on disk
 * (file-store.ts) and memory (tests) all implement it, so the
 * read-modify-write logic in page-store.ts is shared and tested once.
 */

export interface StoredFile {
  text: string
  etag: string
}

export type ReadResult =
  /** No such file. */
  | null
  /** `ifNoneMatch` matched: unchanged, no body. */
  | { notModified: true; etag: string }
  | ({ notModified: false } & StoredFile)

export interface WriteOptions {
  /**
   * Only write if the file's current ETag is this one. `null` means "only if
   * the file doesn't exist yet".
   */
  ifMatch: string | null
}

/** Thrown when a conditional write lost to another writer. */
export class WriteConflictError extends Error {
  constructor(path: string) {
    super(`Someone else changed ${path} first`)
    this.name = "WriteConflictError"
  }
}

export interface Files {
  read(path: string, options?: { ifNoneMatch?: string }): Promise<ReadResult>
  /** Writes if the condition holds and returns the new ETag; else throws WriteConflictError. */
  write(path: string, text: string, options: WriteOptions): Promise<string>
  /** Paths under a prefix (for export). */
  list(prefix: string): Promise<string[]>
}

/** A binary file and the content type it was stored with. */
export interface StoredBytes {
  bytes: Uint8Array
  contentType: string
}

/**
 * The binary side, for pictures: write-once files (a picture never changes,
 * so there's no ETag loop) and plain reads.
 */
export interface ByteFiles {
  /** Creates the file; throws WriteConflictError if one is already there. Never overwrites. */
  putBytes(path: string, bytes: Uint8Array, contentType: string): Promise<void>
  /** The file and its content type, or null when there's none. */
  getBytes(path: string): Promise<StoredBytes | null>
}

/** A quoted ETag from a hash of the content (file and memory stores). */
export async function etagFor(text: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-1", new TextEncoder().encode(text))
  return `"${Buffer.from(digest).toString("base64url")}"`
}

/** Files in memory, for tests. Writes are atomic: there is no await between the check and the write. */
export function createMemoryFiles(): Files & ByteFiles & { data: Map<string, StoredFile>; bytes: Map<string, StoredBytes> } {
  const data = new Map<string, StoredFile>()
  const bytes = new Map<string, StoredBytes>()
  return {
    data,
    bytes,
    putBytes(path, content, contentType) {
      if (bytes.has(path)) return Promise.reject(new WriteConflictError(path))
      bytes.set(path, { bytes: content.slice(), contentType })
      return Promise.resolve()
    },
    getBytes(path) {
      const f = bytes.get(path)
      return Promise.resolve(f ? { bytes: f.bytes.slice(), contentType: f.contentType } : null)
    },
    read(path, options) {
      const f = data.get(path)
      if (!f) return Promise.resolve(null)
      if (options?.ifNoneMatch === f.etag) return Promise.resolve({ notModified: true, etag: f.etag })
      return Promise.resolve({ notModified: false, ...f })
    },
    async write(path, text, { ifMatch }) {
      const etag = await etagFor(`${text}\n${String(Date.now())}${String(Math.random())}`)
      const current = data.get(path)
      if (ifMatch === null ? current !== undefined : current?.etag !== ifMatch) throw new WriteConflictError(path)
      data.set(path, { text, etag })
      return etag
    },
    list(prefix) {
      return Promise.resolve([...data.keys()].filter((k) => k.startsWith(prefix)).sort())
    },
  }
}
