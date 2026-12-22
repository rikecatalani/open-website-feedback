import { describe, expect, it } from "vitest"
import { checkImageUpload, readImageInfo } from "./image.js"

function png(width: number, height: number): Uint8Array {
  const b = new Uint8Array(33)
  b.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52])
  const v = new DataView(b.buffer)
  v.setUint32(16, width)
  v.setUint32(20, height)
  return b
}

/** SOI, an APP0 segment to skip, fill bytes, then a baseline frame header. */
function jpeg(width: number, height: number, sof = 0xc0): Uint8Array {
  return new Uint8Array([
    0xff, 0xd8,
    0xff, 0xe0, 0x00, 0x06, 0x4a, 0x46, 0x49, 0x46,
    0xff, 0xff, sof, 0x00, 0x11, 0x08, height >> 8, height & 0xff, width >> 8, width & 0xff, 0x03,
  ])
}

function riff(chunk: string, payload: number[]): Uint8Array {
  const b = new Uint8Array(40)
  b.set([..."RIFF"].map((c) => c.charCodeAt(0)), 0)
  b.set([..."WEBP"].map((c) => c.charCodeAt(0)), 8)
  b.set([...chunk].map((c) => c.charCodeAt(0)), 12)
  b.set(payload, 20)
  return b
}

describe("readImageInfo", () => {
  it("reads PNG, JPEG and the three WebP kinds", () => {
    expect(readImageInfo(png(640, 480))).toEqual({ type: "image/png", width: 640, height: 480 })
    expect(readImageInfo(jpeg(1600, 900))).toEqual({ type: "image/jpeg", width: 1600, height: 900 })
    expect(readImageInfo(jpeg(300, 200, 0xc2))).toEqual({ type: "image/jpeg", width: 300, height: 200 })
    // Lossy: frame tag, start code, 14-bit little-endian sizes.
    expect(readImageInfo(riff("VP8 ", [0, 0, 0, 0x9d, 0x01, 0x2a, 0x40, 0x06, 0x84, 0x03]))).toEqual({ type: "image/webp", width: 1600, height: 900 })
    // Lossless: width-1 and height-1 packed in 14 bits each. 100 × 50 → 99, 49.
    const w = 99
    const h = 49
    const bits = w | (h << 14)
    expect(readImageInfo(riff("VP8L", [0x2f, bits & 0xff, (bits >> 8) & 0xff, (bits >> 16) & 0xff, (bits >> 24) & 0xff]))).toEqual({
      type: "image/webp",
      width: 100,
      height: 50,
    })
    // Extended: 24-bit canvas sizes minus one, at bytes 24 and 27.
    expect(readImageInfo(riff("VP8X", [0, 0, 0, 0, 0x1f, 0x03, 0, 0xc7, 0, 0]))).toEqual({ type: "image/webp", width: 800, height: 200 })
  })

  it("returns null for other files and broken headers", () => {
    expect(readImageInfo(new TextEncoder().encode("GIF89a and some more bytes here"))).toBeNull()
    expect(readImageInfo(new TextEncoder().encode("<svg xmlns='http://www.w3.org/2000/svg'></svg>"))).toBeNull()
    expect(readImageInfo(png(640, 480).subarray(0, 20))).toBeNull()
    expect(readImageInfo(png(0, 480))).toBeNull()
    // A JPEG whose scan starts before any frame header.
    expect(readImageInfo(new Uint8Array([0xff, 0xd8, 0xff, 0xda, 0, 4, 0, 0]))).toBeNull()
    expect(readImageInfo(riff("VP8 ", [0, 0, 0, 0, 0, 0]))).toBeNull()
  })
})

describe("checkImageUpload", () => {
  it("accepts a picture whose header matches its declared type", () => {
    expect(checkImageUpload(png(10, 10), "image/png; charset=binary")).toMatchObject({ type: "image/png", width: 10 })
  })

  it("refuses other types, mismatched headers, huge sides and files over 2 MB", () => {
    expect(() => checkImageUpload(png(10, 10), "image/gif")).toThrow(expect.objectContaining({ code: "invalid" }))
    expect(() => checkImageUpload(png(10, 10), "image/jpeg")).toThrow(expect.objectContaining({ code: "invalid" }))
    expect(() => checkImageUpload(png(8001, 10), "image/png")).toThrow(expect.objectContaining({ code: "picture_too_large" }))
    const big = new Uint8Array(2 * 1024 * 1024 + 1)
    big.set(png(10, 10))
    expect(() => checkImageUpload(big, "image/png")).toThrow(expect.objectContaining({ code: "too_long" }))
  })
})
