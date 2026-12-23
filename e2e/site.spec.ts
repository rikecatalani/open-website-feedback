import AxeBuilder from "@axe-core/playwright"
import { expect, test } from "@playwright/test"
import { placeComment } from "./helpers.js"
import { GUIDES } from "../apps/site/src/guide-list.js"

/* The website (apps/site), as built: prerendered, with the tool running on it. */

test.skip(Boolean(process.env.RC_E2E_BASE_URL), "the site is tested from its local build")
const SITE = "http://localhost:5183/"

test.describe("without JavaScript", () => {
  test.use({ javaScriptEnabled: false })
  test("the whole page is there to read", async ({ page }) => {
    await page.goto(SITE)
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Comment here")
    for (const name of ["How it works", "It looks like your site", "Ask your AI to add it", "FAQ"])
      await expect(page.getByRole("heading", { level: 2, name })).toBeVisible()
    await expect(page.getByText("npx skills add")).toBeVisible()
  })
  for (const guide of GUIDES)
    test(`the ${guide.slug} guide is there to read, at its own address`, async ({ page }) => {
      await page.goto(`${SITE}guides/${guide.slug}/`)
      await expect(page).toHaveTitle(guide.title)
      await expect(page.getByRole("heading", { level: 1 })).toHaveText(guide.heading)
      await expect(page.getByRole("link", { name: guide.link, exact: true })).toHaveAttribute("aria-current", "page")
    })
})

for (const [name, width, height] of [
  ["desktop", 1440, 900],
  ["tablet", 900, 1100],
  ["phone", 375, 812],
  ["zoomed in", 320, 640],
] as const)
  test(`${name}: loads cleanly, fits the screen and passes axe`, async ({ page }) => {
    const problems: string[] = []
    page.on("pageerror", (e) => problems.push(e.message))
    page.on("console", (m) => {
      if (m.type() === "error") problems.push(m.text())
    })
    page.on("response", (r) => {
      if (r.status() >= 400) problems.push(`${String(r.status())} ${r.url()}`)
    })
    await page.emulateMedia({ reducedMotion: "reduce" })
    await page.setViewportSize({ width, height })
    await page.goto(SITE)
    // Not expect().toBeVisible(): when that polls before the tool is there, Playwright's Firefox 159 crashes in axe,
    // whatever is on the page.
    await page.getByRole("toolbar", { name: "Review comments" }).waitFor()
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0)
    const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze()
    expect(violations.map((v) => `${v.id}: ${v.nodes.map((node) => node.target.join(" ")).join(", ")}`)).toEqual([])
    // Pictures load as they come into view.
    await page.locator("#style img").last().scrollIntoViewIfNeeded()
    await expect.poll(() => page.locator("#style img").last().evaluate((el: HTMLImageElement) => el.naturalWidth)).toBeGreaterThan(0)
    expect(problems).toEqual([])
    await page.evaluate(() => {
      window.scrollTo(0, 0)
    })
    await page.screenshot({ path: `test-results/site-${name.replace(" ", "-")}.png`, fullPage: true })
  })

test("a visitor's comment stays after a reload, and a clip can be paused", async ({ page }) => {
  await page.goto(SITE)
  await placeComment(page, page.getByText("Let your clients pin comments"), "Trying it out", { name: "Sam Rivera" })
  await page.reload()
  await expect(page.getByRole("button", { name: /^Comment by Sam Rivera/ })).toBeVisible()

  const clip = page.locator("#how video").first()
  await clip.scrollIntoViewIfNeeded()
  await expect.poll(() => clip.evaluate((v: HTMLVideoElement) => !v.paused && v.currentTime > 0)).toBe(true)
  await page.locator("#how").getByRole("button", { name: "Pause: Leave a comment" }).click()
  // Scrolling away and back doesn't start it again.
  await page.evaluate(() => {
    window.scrollTo(0, 0)
  })
  await page.waitForTimeout(300)
  await clip.scrollIntoViewIfNeeded()
  await page.waitForTimeout(500)
  expect(await clip.evaluate((v: HTMLVideoElement) => v.paused)).toBe(true)
})

test("the page stays when the tool can't load or its saved comments are broken", async ({ page }) => {
  await page.route(/live-comments.*\.js/, (route) => route.abort())
  await page.goto(SITE)
  await page.waitForTimeout(500)
  await expect(page.getByRole("toolbar", { name: "Review comments" })).toHaveCount(0)
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible()
  await page.unroute(/live-comments.*\.js/)
  for (const saved of ["{}", "5", "[null]", "not json"]) {
    await page.evaluate((value) => {
      localStorage.setItem("owf-site:comments:2", value)
    }, saved)
    await page.reload()
    await expect(page.getByRole("button", { name: /^Comment by Ana Lima/ })).toBeVisible()
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible()
  }
})

test("?comments=off hides the tool", async ({ page }) => {
  await page.goto(`${SITE}?comments=off`)
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible()
  await page.waitForTimeout(500)
  await expect(page.getByRole("toolbar", { name: "Review comments" })).toHaveCount(0)
})

test("the hero scene plays once, replays, and rests with reduced motion", async ({ page }) => {
  test.setTimeout(60_000)
  const step = () => page.locator(".together").getAttribute("data-step")
  await page.goto(SITE)
  // Watched all the time: some steps last less than a second.
  const reaches = (name: string) => page.waitForSelector(`.together[data-step="${name}"]`, { timeout: 16_000 })
  const again = page.getByRole("button", { name: "Replay the animation" })
  // Some test machines have no 3D graphics: there the scene goes on without it, as it should.
  const has3d = await page.evaluate(() => document.createElement("canvas").getContext("webgl2") !== null)
  test.info().annotations.push({ type: "3D graphics", description: has3d ? "yes" : "no" })
  if (has3d) await reaches("3d")
  else await reaches("agreed")
  await expect(again).toHaveCount(0)
  await reaches("love")
  // It stays there until someone replays it.
  await page.waitForTimeout(3000)
  expect(await step()).toBe("love")
  await again.press("Enter")
  await reaches("pink")
  await expect(again).toBeFocused()

  await page.emulateMedia({ reducedMotion: "reduce" })
  await page.reload()
  await page.waitForTimeout(3500)
  expect(await step()).toBe("stars")
  await expect(again).toHaveCount(0)
})

test("without WebGL, the hero scene ends with the stars", async ({ page }) => {
  await page.addInitScript(() => {
    HTMLCanvasElement.prototype.getContext = () => null
  })
  const problems: string[] = []
  page.on("pageerror", (e) => problems.push(e.message))
  await page.goto(SITE)
  await expect.poll(() => page.locator(".together").getAttribute("data-step"), { timeout: 12_000 }).toBe("love")
  await expect(page.locator(".together").getByText("Make it 3D!")).toHaveCount(0)
  expect(problems).toEqual([])
})

for (const width of [1440, 375])
  test(`the guides work at ${width} px: no errors, no accessibility problems, nothing too wide`, async ({ page }) => {
    const errors: string[] = []
    page.on("console", (m) => m.type() === "error" && errors.push(m.text()))
    page.on("pageerror", (e) => errors.push(e.message))
    await page.setViewportSize({ width, height: 900 })
    for (const { slug } of GUIDES) {
      await page.goto(`${SITE}guides/${slug}/`, { waitUntil: "networkidle" })
      expect((await new AxeBuilder({ page }).analyze()).violations, slug).toEqual([])
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), slug).toBe(true)
    }
    expect(errors).toEqual([])
  })
