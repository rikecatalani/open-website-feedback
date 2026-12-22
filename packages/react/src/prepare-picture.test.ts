import { describe, expect, it } from "vitest"
import { PictureError, preparePicture } from "./prepare-picture.js"

describe("preparePicture", () => {
  it("refuses other types", async () => {
    await expect(preparePicture(new Blob(["GIF89a"], { type: "image/gif" }))).rejects.toMatchObject({ reason: "wrong_type" })
  })

  it("never falls back to the original (it would keep its EXIF data) when it can't re-encode", async () => {
    // jsdom has neither createImageBitmap nor a canvas, like a browser that can't decode the file.
    const png = new Blob([new Uint8Array([0x89, 0x50, 0x4e, 0x47])], { type: "image/png" })
    const err: unknown = await preparePicture(png).catch((e: unknown) => e)
    expect(err).toBeInstanceOf(PictureError)
    expect(err).toMatchObject({ reason: "unprepared" })
  })
})
