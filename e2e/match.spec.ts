import AxeBuilder from "@axe-core/playwright"
import { expect, test, type Page } from "@playwright/test"
import { placeComment } from "./helpers.js"

/* data-theme="auto": the script-tag build takes its look from the page it's on. */

test.skip(Boolean(process.env.RC_E2E_BASE_URL), "host pages are dev-only")

let n = 0
const host = (file: string) => `/hosts/${file}?rc-page=${encodeURIComponent(`/match/${file}#${String(Date.now())}-${String(++n)}`)}`

/** Colours as the browser paints them, 0 to 255, whatever notation they're in. */
async function look(page: Page, selector: string) {
  return page.locator(selector).first().evaluate((el) => {
    const ctx = document.createElement("canvas").getContext("2d", { willReadFrequently: true })
    const rgb = (value: string) => {
      if (!ctx) throw new Error("no canvas")
      ctx.clearRect(0, 0, 1, 1)
      ctx.fillStyle = value
      ctx.fillRect(0, 0, 1, 1)
      return [...ctx.getImageData(0, 0, 1, 1).data.slice(0, 3)]
    }
    const s = getComputedStyle(el)
    return { bg: rgb(s.backgroundColor), fg: rgb(s.color), font: s.fontFamily, size: parseFloat(s.fontSize), radius: parseFloat(s.borderTopLeftRadius) }
  })
}

function near(a: number[], b: number[]) {
  a.forEach((v, i) => {
    expect(Math.abs(v - (b[i] ?? 0)), `${String(a)} is not near ${String(b)}`).toBeLessThanOrEqual(3)
  })
}

async function checkContrast(page: Page) {
  // Measured after the comment has faded in.
  await page.evaluate(() =>
    Promise.all(
      [...(document.querySelector("[data-rc-host]")?.shadowRoot?.querySelectorAll("*") ?? [])]
        .flatMap((el) => el.getAnimations())
        .map((a) => a.finished.catch(() => undefined))
    )
  )
  const { violations } = await new AxeBuilder({ page }).include("[data-rc-host]").withRules(["color-contrast"]).analyze()
  expect(violations.flatMap((v) => v.nodes.map((node) => `${node.target.join(" ")}: ${node.failureSummary ?? ""}`))).toEqual([])
}

test("a design system: takes the wrapper's background, font and main button, and follows light and dark", async ({ page }) => {
  await page.goto(host("match-design-system.html"))
  await expect(page.locator(".rc-toolbar")).toBeVisible()
  for (const mode of ["light", "dark"]) {
    if (mode === "dark") await page.locator("#dark").click()
    await expect
      .poll(async () => (await look(page, ".rc-toolbar")).bg.join(), { message: `${mode} background` })
      .toBe((await settled(page)).join())
  }
  const wrapper = await look(page, ".app")
  const toolbar = await look(page, ".rc-toolbar")
  expect(toolbar.font).toContain("Georgia")
  // html is set to 62.5%: rem sizes would come out at 8.75px.
  expect(toolbar.size).toBeGreaterThanOrEqual(14)
  near(toolbar.bg, wrapper.bg)

  await placeComment(page, page.locator("#intro"), "Looks at home here")
  near((await look(page, ".rc-button-primary")).bg, (await look(page, ".button")).bg)
  await checkContrast(page)
  await page.locator(".rc-button-primary").hover()
  await checkContrast(page)
  await page.screenshot({ path: "test-results/look-design-system-dark.png" })
  await page.locator("#dark").click()
  await page.waitForTimeout(900)
  await checkContrast(page)
  await page.screenshot({ path: "test-results/look-design-system-light.png" })
})

/** The wrapper's background once its transition is over. */
async function settled(page: Page) {
  await page.waitForTimeout(300)
  return (await look(page, ".app")).bg
}

test("plain CSS: dark page, square corners, and a readable label where the page's own isn't", async ({ page }) => {
  await page.goto(host("match-plain-css.html"))
  await expect(page.locator(".rc-toolbar")).toBeVisible()
  await expect.poll(async () => (await look(page, ".rc-toolbar")).bg.join()).toBe("20,33,61")
  const toolbar = await look(page, ".rc-toolbar")
  expect(toolbar.font).toContain("Courier New")
  expect(toolbar.radius).toBe(0)
  await placeComment(page, page.locator("#intro"), "On a dark page")
  const button = await look(page, ".rc-button-primary")
  near(button.bg, [252, 163, 17])
  // White on that orange is 2:1, so the tool uses black.
  near(button.fg, [0, 0, 0])
  await checkContrast(page)
  await page.screenshot({ path: "test-results/look-plain-css.png" })
})

test("own tokens win over what's read from the page", async ({ page }) => {
  await page.goto(host("match-own-tokens.html"))
  await expect(page.locator(".rc-toolbar")).toBeVisible()
  await expect.poll(async () => (await look(page, ".rc-toolbar")).font).toContain("Verdana")
  expect((await look(page, ".rc-toolbar")).radius).toBe(3)
  await placeComment(page, page.locator("#intro"), "In our own colour")
  near((await look(page, ".rc-button-primary")).bg, [122, 31, 162])
  await checkContrast(page)
})

test("an unstyled page keeps the quiet look", async ({ page }) => {
  await page.route("**/hosts/plain.html*", async (route) => {
    const html = (await (await route.fetch()).text()).replace(/<style>[\s\S]*?<\/style>/, "").replace("data-project-key", 'data-theme="auto" data-project-key')
    await route.fulfill({ contentType: "text/html", body: html })
  })
  await page.goto(host("plain.html"))
  await expect.poll(async () => (await look(page, ".rc-toolbar")).bg.join()).toBe("255,255,255")
  expect((await look(page, ".rc-toolbar")).radius).toBe(8)
})

test("an unseen full-screen menu isn't taken for the page, and other libraries' dark switches are noticed", async ({ page }) => {
  await page.route("**/hosts/match-own-tokens.html*", async (route) => {
    const html = (await (await route.fetch()).text())
      .replace("</style>", "[data-mantine-color-scheme='dark'] body { background: #101418; color: #eeeeee; }</style>")
      .replace("<h1>", '<div style="position:absolute;inset:0;background:#c00;visibility:hidden">Menu</div><h1>')
    await route.fulfill({ contentType: "text/html", body: html })
  })
  await page.goto(host("match-own-tokens.html"))
  await expect.poll(async () => (await look(page, ".rc-toolbar")).font).toContain("Verdana")
  expect((await look(page, ".rc-toolbar")).bg).toEqual([255, 255, 255])
  await page.evaluate(() => {
    document.documentElement.dataset.mantineColorScheme = "dark"
  })
  await expect.poll(async () => (await look(page, ".rc-toolbar")).bg.join()).toBe("16,20,24")
})
