import { IMAGE_TYPES, isImageType, LIMITS } from "open-website-feedback-core"

/*
 * Prepares a picture in the browser before it's uploaded: scaled down to at
 * most 1600 px on the long side and re-encoded as WebP (JPEG where the
 * browser can't write WebP). Re-encoding draws only the pixels, so EXIF data
 * such as location and camera details is dropped. The original is never
 * uploaded: if re-encoding fails, the picture is refused.
 */

/** The longest side after downscaling, in pixels. */
export const PICTURE_MAX_SIDE = 1600
const QUALITY = 0.85

/** For the file input's `accept`. */
export const PICTURE_ACCEPT = IMAGE_TYPES.join(",")

/** Why a picture can't be used. */
export class PictureError extends Error {
  constructor(readonly reason: "wrong_type" | "too_big" | "unprepared") {
    super(
      reason === "wrong_type"
        ? "Pictures must be PNG, JPEG or WebP"
        : reason === "too_big"
          ? "The picture is larger than 2 MB"
          : "Couldn't prepare the picture"
    )
    this.name = "PictureError"
  }
}

/**
 * The picture to upload, downscaled and re-encoded. Throws PictureError:
 * "wrong_type", "unprepared" when this browser can't decode or draw it (the
 * original would carry its EXIF data, so it's never sent instead), or
 * "too_big" when even the re-encoded picture is over 2 MB.
 */
export async function preparePicture(file: Blob): Promise<Blob> {
  if (!isImageType(file.type)) throw new PictureError("wrong_type")
  let out: Blob | null
  try {
    out = await reencode(file)
  } catch {
    out = null
  }
  if (!out) throw new PictureError("unprepared")
  if (out.size > LIMITS.imageBytesMax) throw new PictureError("too_big")
  return out
}

async function reencode(file: Blob): Promise<Blob | null> {
  if (typeof createImageBitmap !== "function") return null
  // Applies the EXIF orientation, so the picture stays the right way up once EXIF is gone.
  const bitmap = await createImageBitmap(file)
  try {
    const scale = Math.min(1, PICTURE_MAX_SIDE / Math.max(bitmap.width, bitmap.height))
    const width = Math.max(1, Math.round(bitmap.width * scale))
    const height = Math.max(1, Math.round(bitmap.height * scale))
    const webp = await draw(bitmap, width, height, "image/webp")
    if (webp?.type === "image/webp") return webp
    // A browser that can't write WebP returns PNG, which is often larger than the original: use JPEG.
    const jpeg = await draw(bitmap, width, height, "image/jpeg")
    return jpeg?.type === "image/jpeg" ? jpeg : null
  } finally {
    bitmap.close()
  }
}

function draw(bitmap: ImageBitmap, width: number, height: number, type: string): Promise<Blob | null> {
  const canvas = document.createElement("canvas")
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext("2d")
  if (!ctx) return Promise.resolve(null)
  if (type === "image/jpeg") {
    // JPEG has no transparency: transparent areas become white, not black. Pixel data, not a UI colour.
    ctx.fillStyle = "#fff"
    ctx.fillRect(0, 0, width, height)
  }
  ctx.drawImage(bitmap, 0, 0, width, height)
  return new Promise((resolve) => {
    canvas.toBlob(resolve, type, QUALITY)
  })
}

/** Files from a paste or drop (any type: the composer says when one isn't a picture). */
export function filesFrom(data: DataTransfer | null): File[] {
  if (!data) return []
  const files = [...data.files]
  if (files.length) return files
  // Some browsers only fill `items` for a pasted screenshot.
  return [...data.items]
    .filter((item) => item.kind === "file")
    .map((item) => item.getAsFile())
    .filter((f): f is File => f !== null)
}
