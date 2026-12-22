import { CommentsError } from "./adapter.js"
import type { ImageType } from "./types.js"
import { LIMITS } from "./validate.js"

/*
 * Reads a picture's type and size from its first bytes, without decoding it
 * and without DOM APIs, so the API can check an upload is what it claims to
 * be (PNG, JPEG or WebP) and how big it is. Returns null for anything else.
 */

export interface ImageInfo {
  type: ImageType
  width: number
  height: number
}

/** The picture types comments accept. */
export const IMAGE_TYPES: readonly ImageType[] = ["image/webp", "image/png", "image/jpeg"]

export function isImageType(v: unknown): v is ImageType {
  return typeof v === "string" && (IMAGE_TYPES as readonly string[]).includes(v)
}

const u16be = (b: Uint8Array, i: number) => ((b[i] ?? 0) << 8) | (b[i + 1] ?? 0)
const u16le = (b: Uint8Array, i: number) => (b[i] ?? 0) | ((b[i + 1] ?? 0) << 8)
const u24le = (b: Uint8Array, i: number) => (b[i] ?? 0) | ((b[i + 1] ?? 0) << 8) | ((b[i + 2] ?? 0) << 16)
const u32be = (b: Uint8Array, i: number) => u16be(b, i) * 0x10000 + u16be(b, i + 2)
const ascii = (b: Uint8Array, i: number, n: number) => String.fromCharCode(...b.subarray(i, i + n))

function png(b: Uint8Array): ImageInfo | null {
  const sig = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]
  if (b.length < 24 || !sig.every((v, i) => b[i] === v) || ascii(b, 12, 4) !== "IHDR") return null
  return { type: "image/png", width: u32be(b, 16), height: u32be(b, 20) }
}

function jpeg(b: Uint8Array): ImageInfo | null {
  if (b.length < 4 || b[0] !== 0xff || b[1] !== 0xd8 || b[2] !== 0xff) return null
  let i = 2
  while (i + 3 < b.length) {
    if (b[i] !== 0xff) return null
    // Fill bytes: any number of 0xFF before a marker.
    while (b[i + 1] === 0xff && i + 2 < b.length) i++
    const marker = b[i + 1] ?? 0
    // Markers without a length: TEM and RST0–7.
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      i += 2
      continue
    }
    // End of image or start of scan before a frame header: no size to read.
    if (marker === 0xd9 || marker === 0xda) return null
    const length = u16be(b, i + 2)
    if (length < 2) return null
    // SOF0–SOF15 carry the size, except DHT (C4), JPG (C8) and DAC (CC).
    if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
      if (i + 9 > b.length) return null
      return { type: "image/jpeg", height: u16be(b, i + 5), width: u16be(b, i + 7) }
    }
    i += 2 + length
  }
  return null
}

function webp(b: Uint8Array): ImageInfo | null {
  if (b.length < 30 || ascii(b, 0, 4) !== "RIFF" || ascii(b, 8, 4) !== "WEBP") return null
  const chunk = ascii(b, 12, 4)
  if (chunk === "VP8 ") {
    // Lossy: a 3-byte frame tag, the start code 9D 01 2A, then 14-bit sizes.
    if (b[23] !== 0x9d || b[24] !== 0x01 || b[25] !== 0x2a) return null
    return { type: "image/webp", width: u16le(b, 26) & 0x3fff, height: u16le(b, 28) & 0x3fff }
  }
  if (chunk === "VP8L") {
    // Lossless: signature 0x2F, then width-1 and height-1 in 14 bits each.
    if (b[20] !== 0x2f) return null
    const b1 = b[21] ?? 0
    const b2 = b[22] ?? 0
    const b3 = b[23] ?? 0
    const b4 = b[24] ?? 0
    return {
      type: "image/webp",
      width: 1 + (((b2 & 0x3f) << 8) | b1),
      height: 1 + (((b4 & 0x0f) << 10) | (b3 << 2) | ((b2 & 0xc0) >> 6)),
    }
  }
  if (chunk === "VP8X") {
    // Extended: canvas width-1 and height-1 as 24-bit little-endian numbers.
    return { type: "image/webp", width: 1 + u24le(b, 24), height: 1 + u24le(b, 27) }
  }
  return null
}

/** The picture's type and size from its header, or null when it isn't a PNG, JPEG or WebP we can read. */
export function readImageInfo(bytes: Uint8Array): ImageInfo | null {
  const info = png(bytes) ?? jpeg(bytes) ?? webp(bytes)
  if (!info || info.width < 1 || info.height < 1) return null
  return info
}

/**
 * Checks an uploaded picture: an accepted declared type, at most 2 MB, a
 * header that matches the declared type, and sides up to 8000 px. Throws
 * CommentsError "too_long" over 2 MB, "picture_too_large" over 8000 px,
 * "invalid" otherwise.
 */
export function checkImageUpload(bytes: Uint8Array, declaredType: string): ImageInfo {
  const type = declaredType.split(";")[0]?.trim().toLowerCase() ?? ""
  if (!isImageType(type)) throw new CommentsError("invalid", "Pictures must be PNG, JPEG or WebP")
  if (bytes.length > LIMITS.imageBytesMax) throw new CommentsError("too_long", "The picture is larger than 2 MB")
  const info = readImageInfo(bytes)
  if (!info || info.type !== type) throw new CommentsError("invalid", "The file isn't a PNG, JPEG or WebP picture")
  if (info.width > LIMITS.imageSideMax || info.height > LIMITS.imageSideMax)
    throw new CommentsError("picture_too_large", `Pictures can be up to ${String(LIMITS.imageSideMax)} pixels on each side`)
  return info
}
