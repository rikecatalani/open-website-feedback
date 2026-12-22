/*
 * Records the docs' clips and stills from the showcase (apps/showcase, the
 * made-up donut shop). Start the showcase first, then:
 *
 *   pnpm record:showcase [clip …]
 *
 * Clips are WebM (VP9), 2560×1600, recorded at 3× from Chromium's screencast (JPEG
 * frames, the only input Playwright's ffmpeg reads) and encoded with that ffmpeg. A drawn cursor stands in for the
 * real one, which headless capture doesn't show; it hides while a pin is
 * carried, as the real one does, and each click leaves a ripple.
 *
 * A camera, as in screen-recording apps: each clip calls focus() to say where
 * to look and how close, and wide() to pull back. Every output frame is then
 * cropped from the 3× capture along an eased path between those framings. Output: docs/media/.
 */
import { spawn } from "node:child_process"
import { createWriteStream, existsSync, mkdirSync, readdirSync, rmSync } from "node:fs"
import { homedir } from "node:os"
import { join, resolve } from "node:path"
import { chromium, type Page } from "@playwright/test"

const BASE = process.env.SHOWCASE_URL ?? "http://localhost:5179"
const OUT = resolve(import.meta.dirname, "../docs/media")
const FPS = 30
const VIEW = { width: 1280, height: 800 }
// Output size: 2× the page. Captured at 3×, so zooms up to 1.5× lose nothing and closer ones stay crisp.
const OUT_W = 2560
const OUT_H = 1600

function ffmpegPath(): string {
  const cache = join(homedir(), "Library/Caches/ms-playwright")
  const dir = readdirSync(cache).filter((d) => d.startsWith("ffmpeg")).sort().pop()
  const bin = dir ? join(cache, dir, process.platform === "darwin" ? "ffmpeg-mac" : "ffmpeg-linux") : ""
  if (!existsSync(bin)) throw new Error("Playwright's ffmpeg not found: run `npx playwright install ffmpeg`")
  return bin
}

/** A cursor drawn in the page: an arrow that follows the mouse, presses on click, hides while a pin is carried. */
const CURSOR = `
(() => {
  const add = () => {
    const c = document.createElement("div")
    c.id = "rec-cursor"
    c.innerHTML = '<svg width="26" height="26" viewBox="0 0 26 26"><path d="M3 2l18 9.5-7.8 1.8L9.8 21z" fill="#111" stroke="#fff" stroke-width="2" stroke-linejoin="round"/></svg>'
    Object.assign(c.style, { position: "fixed", left: "0", top: "0", zIndex: "2147483647", pointerEvents: "none", transition: "scale 120ms", transformOrigin: "3px 2px", translate: "-100px -100px" })
    document.documentElement.appendChild(c)
    addEventListener("mousemove", (e) => { c.style.translate = (e.clientX - 3) + "px " + (e.clientY - 2) + "px" }, true)
    addEventListener("mousedown", (e) => {
      c.style.scale = "0.85"
      const r = document.createElement("div")
      Object.assign(r.style, { position: "fixed", left: (e.clientX - 18) + "px", top: (e.clientY - 18) + "px", width: "36px", height: "36px", borderRadius: "50%", border: "3px solid #da0097", zIndex: "2147483646", pointerEvents: "none", transition: "scale 450ms ease-out, opacity 450ms ease-out", scale: "0.3" })
      document.documentElement.appendChild(r)
      requestAnimationFrame(() => { r.style.scale = "1.3"; r.style.opacity = "0" })
      setTimeout(() => r.remove(), 500)
    }, true)
    addEventListener("mouseup", () => { c.style.scale = "1" }, true)
    new MutationObserver(() => {
      c.style.opacity = document.documentElement.hasAttribute("data-rc-carrying") ? "0" : "1"
    }).observe(document.documentElement, { attributes: true, attributeFilter: ["data-rc-carrying"] })
  }
  if (document.readyState === "loading") addEventListener("DOMContentLoaded", add)
  else add()
})()`

let mouse = { x: VIEW.width / 2, y: VIEW.height + 40 }

/** Moves the mouse along an eased path, as a hand would. */
async function glide(page: Page, to: { x: number; y: number }, ms = 450) {
  const from = mouse
  const steps = Math.max(8, Math.round(ms / 16))
  for (let i = 1; i <= steps; i++) {
    const t = i / steps
    const k = t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2
    await page.mouse.move(from.x + (to.x - from.x) * k, from.y + (to.y - from.y) * k)
    await page.waitForTimeout(16)
  }
  mouse = to
}

async function centreOf(page: Page, selector: string, dx = 0.5, dy = 0.5) {
  const box = await page.locator(selector).first().boundingBox()
  if (!box) throw new Error(`${selector} not visible`)
  return { x: box.x + box.width * dx, y: box.y + box.height * dy }
}

async function click(page: Page, at: { x: number; y: number }, ms?: number) {
  await glide(page, at, ms)
  await page.waitForTimeout(70)
  await page.mouse.down()
  await page.waitForTimeout(90)
  await page.mouse.up()
}

type Framing = { x: number; y: number; z: number }
type Shot = Framing & { at: number }
const WIDE: Framing = { x: VIEW.width / 2, y: VIEW.height / 2, z: 1 }
const MOVE = 0.6 // seconds a camera move takes
let shots: Shot[] = []

/** Points the camera at a spot (or the middle of an element) at `z`× zoom. The move starts now and takes MOVE s. */
async function focus(page: Page, at: string | { x: number; y: number }, z = 1.6) {
  const p = typeof at === "string" ? await centreOf(page, at) : at
  shots.push({ at: Date.now() / 1000, x: p.x, y: p.y, z })
}

/** Pulls the camera back to the whole page. */
function wide() {
  shots.push({ at: Date.now() / 1000, ...WIDE })
}

const ease = (t: number) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2)
const mix = (a: Framing, b: Framing, k: number): Framing => ({ x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k, z: a.z + (b.z - a.z) * k })

/** Where the camera is at time t: each shot eases from wherever the camera was when it began. */
function framingAt(t: number): Framing {
  let from = WIDE
  let to = WIDE
  let at = 0
  for (const s of shots) {
    if (s.at > t) break
    from = mix(from, to, ease(Math.min(1, (s.at - at) / MOVE)))
    to = s
    at = s.at
  }
  return mix(from, to, ease(Math.min(1, (t - at) / MOVE)))
}

/** The crop, in CSS pixels, for a framing: never past the page's edges. */
function crop(f: Framing) {
  const w = VIEW.width / f.z
  const h = VIEW.height / f.z
  const clamp = (v: number, max: number) => Math.min(Math.max(v, 0), max)
  return { x: clamp(f.x - w / 2, VIEW.width - w), y: clamp(f.y - h / 2, VIEW.height - h), w, h }
}

async function type(page: Page, text: string) {
  await page.keyboard.type(text, { delay: 14 })
}

/** Records what `act` does to a fresh page as clip `name`. */
async function record(name: string, path: string, act: (page: Page) => Promise<void>) {
  const browser = await chromium.launch()
  const context = await browser.newContext({ viewport: VIEW, deviceScaleFactor: 3, reducedMotion: "no-preference" })
  await context.addInitScript(`localStorage.setItem("rc:name", "Sam Rivera");${CURSOR}`)
  const page = await context.newPage()
  await page.goto(`${BASE}${path}`)
  await page.waitForLoadState("networkidle")
  await page.waitForTimeout(800)
  mouse = { x: VIEW.width * 0.55, y: VIEW.height * 0.7 }
  await page.mouse.move(mouse.x, mouse.y)
  shots = []

  const frames: { data: Buffer; at: number }[] = []
  const cdp = await context.newCDPSession(page)
  cdp.on("Page.screencastFrame", (f: { data: string; sessionId: number; metadata: { timestamp?: number } }) => {
    frames.push({ data: Buffer.from(f.data, "base64"), at: f.metadata.timestamp ?? Date.now() / 1000 })
    void cdp.send("Page.screencastFrameAck", { sessionId: f.sessionId })
  })
  await cdp.send("Page.startScreencast", { format: "jpeg", quality: 95, maxWidth: VIEW.width * 3, maxHeight: VIEW.height * 3, everyNthFrame: 1 })
  const start = Date.now() / 1000
  await page.waitForTimeout(250)
  await act(page)
  await page.waitForTimeout(700)
  const end = Date.now() / 1000
  await cdp.send("Page.stopScreencast")
  await page.screenshot({ path: join(OUT, `${name}.png`) })

  // Constant frame rate: each tick takes the latest frame captured by then, cropped to the camera's
  // framing and scaled to the output size on a canvas in a blank page, all into one MJPEG file.
  mkdirSync(OUT, { recursive: true })
  const lab = await context.newPage()
  await lab.setContent(`<canvas width=${String(OUT_W)} height=${String(OUT_H)}></canvas>`)
  const raw = join(OUT, `${name}.mjpeg`)
  const file = createWriteStream(raw)
  let i = 0
  for (let t = Math.max(start, frames[0]?.at ?? start); t <= end; t += 1 / FPS) {
    while (i + 1 < frames.length && (frames[i + 1]?.at ?? Infinity) <= t) i++
    const f = frames[i]
    if (!f) continue
    const c = crop(framingAt(t))
    const jpeg = await lab.evaluate(
      async ({ src, c }) => {
        const img = new Image()
        img.src = src
        await img.decode()
        const canvas = document.querySelector("canvas") as HTMLCanvasElement
        const ctx = canvas.getContext("2d") as CanvasRenderingContext2D
        ctx.imageSmoothingQuality = "high"
        const k = img.width / 1280
        ctx.drawImage(img, c.x * k, c.y * k, c.w * k, c.h * k, 0, 0, canvas.width, canvas.height)
        return canvas.toDataURL("image/jpeg", 0.95).split(",")[1] ?? ""
      },
      { src: `data:image/jpeg;base64,${f.data.toString("base64")}`, c },
    )
    if (!file.write(Buffer.from(jpeg, "base64"))) await new Promise<void>((r) => file.once("drain", () => r()))
  }
  await new Promise<void>((r) => file.end(r))
  await browser.close()
  const ff = spawn(ffmpegPath(), [
    "-y", "-loglevel", "error", "-f", "image2pipe", "-framerate", String(FPS), "-c:v", "mjpeg", "-i", raw,
    "-c:v", "libvpx-vp9", "-b:v", "0", "-crf", "28", "-row-mt", "1", "-deadline", "good", "-cpu-used", "4",
    "-pix_fmt", "yuv420p", join(OUT, `${name}.webm`),
  ], { stdio: "inherit" })
  await new Promise<void>((ok, fail) => ff.on("close", (code) => (code === 0 ? ok() : fail(new Error(`ffmpeg ${String(code)}`)))))
  rmSync(raw)
  console.log(`${name}: ${String(frames.length)} frames over ${(end - start).toFixed(1)} s`)
}

const clips: Record<string, () => Promise<void>> = {
  /** Leave a comment: the pin follows the mouse, lands, you write. */
  place: () =>
    record("place", "/build?fresh", async (page) => {
      const add = "role=toolbar >> role=button[name='Add comment']"
      await focus(page, add, 1.8)
      await page.waitForTimeout(330)
      await click(page, await centreOf(page, add), 460)
      await page.waitForTimeout(110)
      const spot = await centreOf(page, ".hv-live", 0.62, 0.4)
      await focus(page, spot, 1.5)
      await glide(page, await centreOf(page, ".hv-live", 0.58, 0.44), 720)
      await page.waitForTimeout(160)
      await click(page, spot, 260)
      await page.waitForTimeout(220)
      await focus(page, "role=dialog", 1.7)
      await page.waitForTimeout(390)
      await type(page, "Bigger sprinkles? They get lost here.")
      await page.waitForTimeout(160)
      await click(page, await centreOf(page, "role=dialog >> role=button[name='Post']"), 390)
      await page.waitForTimeout(280)
      wide()
      await page.waitForTimeout(500)
    }),

  /** Reply and resolve: the conversation happens on the spot, then the pin goes. */
  resolve: () =>
    record("resolve", "/", async (page) => {
      const pin = "[aria-label^='Comment by Ana Lima']"
      const spot = await centreOf(page, pin)
      await focus(page, pin, 1.6)
      await page.waitForTimeout(280)
      await click(page, await centreOf(page, pin), 520)
      await page.waitForTimeout(220)
      await focus(page, "role=dialog", 1.7)
      await page.waitForTimeout(500)
      await type(page, "Changed it to “Start building” 🍩")
      await page.waitForTimeout(140)
      await click(page, await centreOf(page, "role=dialog >> role=button[name='Reply']"), 390)
      await page.waitForTimeout(500)
      await click(page, await centreOf(page, "role=dialog >> role=button[name='Resolve']"), 390)
      // Close in while the pin takes its leave, then back to the page without it.
      await focus(page, spot, 1.9)
      await page.waitForTimeout(1350)
      wide()
      await page.waitForTimeout(500)
    }),

  /** Move a pin: drag it, it swings from its point and settles on the new spot. */
  move: () =>
    record("move", "/build", async (page) => {
      const pin = "[aria-label^='Comment by Ana Lima']"
      const from = await centreOf(page, pin)
      const to = await centreOf(page, ".hv-live", 0.35, 0.62)
      await focus(page, { x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 }, 1.6)
      await glide(page, from, 560)
      await page.waitForTimeout(140)
      await page.mouse.down()
      await glide(page, to, 900)
      await page.waitForTimeout(140)
      await page.mouse.up()
      await page.waitForTimeout(390)
      wide()
      await page.waitForTimeout(390)
    }),

  /** Every comment on the page in one list. */
  list: () =>
    record("list", "/build", async (page) => {
      const button = "role=toolbar >> role=button[name=/Comments on this page/]"
      await focus(page, button, 1.8)
      await page.waitForTimeout(330)
      await click(page, await centreOf(page, button), 460)
      await page.waitForTimeout(390)
      // The list is tall and mostly empty below the first comments: look at its top.
      await focus(page, await centreOf(page, "role=complementary", 0.5, 0.2), 1.7)
      await page.waitForTimeout(990)
      wide()
      await page.waitForTimeout(330)
    }),
}

const pick = process.argv.slice(2)
for (const [name, run] of Object.entries(clips)) if (!pick.length || pick.includes(name)) await run()
