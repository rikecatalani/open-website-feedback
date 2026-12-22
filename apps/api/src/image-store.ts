import { checkImageUpload, CommentsError, isImageId, randomId, validateImageInputs, type ImageRef } from "open-website-feedback-core"
import type { ByteFiles, Files, StoredBytes } from "./files.js"

/*
 * Pictures of one project, in the project's own store (docs/design.md,
 * section 3):
 *
 *   projects/<projectId>/images/<id>        the bytes, with their content type
 *   projects/<projectId>/images/<id>.json   what the server read from them (type, size, pixels) and the uploader's guest id
 *
 * Pictures are written once and never changed. A comment names pictures by
 * id; the server attaches the stored details, never the browser's.
 */

export interface ImageStore {
  /** Checks and stores an upload by this guest. Throws CommentsError "invalid", "too_long" or "picture_too_large". */
  save(bytes: Uint8Array, declaredType: string, guestId: string): Promise<ImageRef>
  /** The picture's bytes, or null when this project has no such picture. */
  load(id: string): Promise<StoredBytes | null>
  /**
   * The pictures for a new comment, from the browser's `[{ id, alt }]`.
   * Only the guest who uploaded a picture can attach it. Throws "invalid"
   * for an id this project doesn't have or another guest uploaded.
   */
  attach(raw: unknown, guestId: string): Promise<ImageRef[]>
}

/** Stored next to the bytes. `uploadedBy` stays on the server: it's never part of a comment. */
type Meta = Omit<ImageRef, "alt"> & { uploadedBy: string }

export function createImageStore(files: Files & ByteFiles, projectId: string): ImageStore {
  const prefix = `projects/${projectId}/images/`

  return {
    async save(bytes, declaredType, guestId) {
      const info = checkImageUpload(bytes, declaredType)
      const meta: Meta = { id: randomId("img"), type: info.type, width: info.width, height: info.height, bytes: bytes.length, uploadedBy: guestId }
      // Bytes first: a picture whose details exist can always be served.
      await files.putBytes(`${prefix}${meta.id}`, bytes, info.type)
      await files.write(`${prefix}${meta.id}.json`, JSON.stringify(meta), { ifMatch: null })
      const { uploadedBy: _, ...ref } = meta
      return ref
    },

    async load(id) {
      if (!isImageId(id)) return null
      return files.getBytes(`${prefix}${id}`)
    },

    async attach(raw, guestId) {
      const inputs = validateImageInputs(raw)
      return Promise.all(
        inputs.map(async ({ id, alt }) => {
          const res = await files.read(`${prefix}${id}.json`)
          if (!res || res.notModified) throw new CommentsError("invalid", "Unknown picture")
          const m = JSON.parse(res.text) as Meta
          // Same answer as a missing picture: don't reveal which ids exist.
          if (m.uploadedBy !== guestId) throw new CommentsError("invalid", "Unknown picture")
          const ref: ImageRef = { id, type: m.type, width: m.width, height: m.height, bytes: m.bytes }
          return alt ? { ...ref, alt } : ref
        })
      )
    },
  }
}
