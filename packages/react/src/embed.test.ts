import { readFileSync } from "node:fs"
import { resolve } from "node:path"
import { describe, expect, it } from "vitest"
import { PAGE_CSS } from "./embed.js"

describe("embed page CSS", () => {
  it("matches the cursor rules in overlay.css, so the embed hides the cursor under a carried pin too", () => {
    const overlay = readFileSync(resolve(__dirname, "overlay.css"), "utf8")
    expect(PAGE_CSS).toContain("html[data-rc-carrying]")
    expect(overlay).toContain(PAGE_CSS.trim())
  })
})
