import { BlobPreconditionFailedError, get, list, put } from "@vercel/blob"
import { WriteConflictError, type ByteFiles, type Files } from "./files.js"

/*
 * Files in a private Vercel Blob store (docs/design.md, section 3). One
 * instance per store token: the default store or a client's own store.
 * Checked against a real store on the preview (2 Dec 2026).
 */

/**
 * Blob reads can return a weak ETag (`W/"…"`), for example after an
 * overwrite, but `put`'s `ifMatch` compares strongly and rejects it even when
 * the value is the same. Found on the preview: every update after the first
 * conflicted until the retries ran out. Keep ETags strong.
 */
export function strongEtag(etag: string): string {
  return etag.replace(/^W\//, "")
}

/** The parts of @vercel/blob used here, injectable so tests can use a fake. */
export interface BlobApi {
  get: typeof get
  put: typeof put
  list: typeof list
}

const realBlob: BlobApi = { get, put, list }

export function createBlobFiles(token: string, blob: BlobApi = realBlob): Files & ByteFiles {
  return {
    async read(path, options) {
      // useCache: false so a read right after a write sees it (ETag loop needs fresh data).
      const res = await blob.get(path, { access: "private", token, useCache: false, ifNoneMatch: options?.ifNoneMatch })
      if (!res) return null
      if (res.statusCode === 304) return { notModified: true, etag: strongEtag(res.blob.etag) }
      const text = await new Response(res.stream).text()
      return { notModified: false, text, etag: strongEtag(res.blob.etag) }
    },

    async write(path, text, { ifMatch }) {
      try {
        const res = await blob.put(path, text, {
          access: "private",
          token,
          contentType: "application/json",
          addRandomSuffix: false,
          // A new file must not overwrite one created meanwhile; an update must match the ETag.
          allowOverwrite: ifMatch !== null,
          ...(ifMatch !== null ? { ifMatch: strongEtag(ifMatch) } : {}),
        })
        return strongEtag(res.etag)
      } catch (err) {
        if (err instanceof BlobPreconditionFailedError) throw new WriteConflictError(path)
        // Creating a file that now exists fails with a generic error: check and treat as a conflict.
        if (ifMatch === null && (await blob.get(path, { access: "private", token, useCache: false })))
          throw new WriteConflictError(path)
        throw err
      }
    },

    async putBytes(path, bytes, contentType) {
      try {
        // Private like everything else; served only through the API, never by Blob URL.
        await blob.put(path, Buffer.from(bytes), { access: "private", token, contentType, addRandomSuffix: false, allowOverwrite: false })
      } catch (err) {
        if (await blob.get(path, { access: "private", token, useCache: false })) throw new WriteConflictError(path)
        throw err
      }
    },

    async getBytes(path) {
      const res = await blob.get(path, { access: "private", token })
      if (!res || res.statusCode !== 200) return null
      const bytes = new Uint8Array(await new Response(res.stream).arrayBuffer())
      return { bytes, contentType: res.blob.contentType }
    },

    async list(prefix) {
      const paths: string[] = []
      let cursor: string | undefined
      do {
        const page = await blob.list({ prefix, token, cursor })
        paths.push(...page.blobs.map((b) => b.pathname))
        cursor = page.hasMore ? page.cursor : undefined
      } while (cursor)
      return paths.sort()
    },
  }
}
