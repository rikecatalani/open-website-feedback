// Remakes the site's pictures in src/media (WebP). Run after the tool's look changes:
//   pnpm --filter open-website-feedback build && pnpm --filter open-website-feedback-site media
import { chromium } from "@playwright/test"
import { readFileSync, writeFileSync } from "node:fs"
import { fileURLToPath } from "node:url"
import { createServer } from "vite"

const here = (path) => fileURLToPath(new URL(path, import.meta.url))
const server = await createServer({ root: here(".."), configFile: here("../vite.config.ts"), server: { port: 5182 }, logLevel: "error" })
await server.listen()
const studio = "http://localhost:5182/studio/index.html"
const browser = await chromium.launch()

/** A picture (as a data URL) to WebP at most `width` wide, in the browser: no image tools to install. */
async function toWebp(page, name, src, width, quality) {
  const webp = await page.evaluate(
    async ([src, width, quality]) => {
      const img = new Image()
      img.src = src
      await img.decode()
      const w = Math.min(width, img.naturalWidth)
      const canvas = document.createElement("canvas")
      canvas.width = w
      canvas.height = Math.round((img.naturalHeight * w) / img.naturalWidth)
      const ctx = canvas.getContext("2d")
      ctx.imageSmoothingQuality = "high"
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
      return canvas.toDataURL("image/webp", quality)
    },
    [src, width, quality]
  )
  const bytes = Buffer.from(webp.split(",")[1], "base64")
  writeFileSync(here(`../src/media/${name}.webp`), bytes)
  console.log(`${name}.webp ${Math.round(bytes.length / 1024)} KB`)
}
const png = (bytes) => `data:image/png;base64,${bytes.toString("base64")}`

const page = await browser.newPage()
for (const clip of ["place", "resolve", "move", "list"])
  await toWebp(page, clip, png(readFileSync(here(`../../../docs/media/${clip}.png`))), 1600, 0.82)

for (const name of ["garden", "market", "class"]) {
  const site = await browser.newPage({ viewport: { width: 600, height: 480 }, deviceScaleFactor: 2 })
  // A name is already saved, so the comment shows the reply box, not the name field.
  await site.addInitScript(() => localStorage.setItem("rc:name", "Sam Rivera"))
  await site.goto(`${studio}?show=${name}`)
  await site.waitForTimeout(1900)
  await site.locator("[aria-label^='Comment by']").click()
  await site.waitForTimeout(600)
  await site.evaluate(() => document.activeElement?.blur())
  await site.mouse.move(2, 2)
  await site.waitForTimeout(150)
  await toWebp(page, `look-${name}`, png(await site.screenshot()), 1200, 0.88)
}
await browser.close()
await server.close()
