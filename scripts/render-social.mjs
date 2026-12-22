// Builds the share picture (docs/media/social.png, 2560×1280):
// 1. shoots the showcase's /share page (start the showcase first) with Ana's thread open,
//    so the picture shows a real conversation: docs/media/share-scene.png;
// 2. renders docs/media/src/social.html, which places that shot beside the title.
import { chromium } from "@playwright/test"
import { fileURLToPath } from "node:url"
import { resolve, dirname } from "node:path"

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..")
const BASE = process.env.SHOWCASE_URL ?? "http://localhost:5179"
const browser = await chromium.launch()

const scene = await browser.newPage({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 3 })
// A reviewer name is already saved, so the comment shows the reply box, not the name field.
await scene.addInitScript(() => localStorage.setItem("rc:name", "Sam Rivera"))
await scene.goto(`${BASE}/share`)
await scene.waitForTimeout(1500)
await scene.locator("[aria-label^='Comment by Ana Lima']").click()
await scene.waitForTimeout(800)
// Park the mouse off the picture.
await scene.mouse.move(5, 5)
const a = await scene.locator(".hv-share-donut").boundingBox()
const b = await scene.locator("role=dialog").boundingBox()
if (!a || !b) throw new Error("donut or comment not visible")
const pad = 24
const x = Math.min(a.x, b.x) - pad
const y = Math.min(a.y, b.y) - pad
const clip = { x, y, width: Math.max(a.x + a.width, b.x + b.width) + pad - x, height: Math.max(a.y + a.height, b.y + b.height) + pad - y }
await scene.screenshot({ path: resolve(root, "docs/media/share-scene.png"), clip })

const page = await browser.newPage({ viewport: { width: 1280, height: 640 }, deviceScaleFactor: 2 })
await page.goto("file://" + resolve(root, "docs/media/src/social.html"))
await page.evaluate(() => document.fonts.ready)
await page.screenshot({ path: resolve(root, "docs/media/social.png") })
await browser.close()
