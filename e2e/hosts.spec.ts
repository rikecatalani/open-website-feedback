import { expect, test, type Page } from "@playwright/test"
import { centre, expectPinAt, placeComment, pinPoint } from "./helpers.js"

/*
 * The script-tag build on host pages that tend to break embedded tools.
 * Each test uses its own page key (?rc-page=) so they don't share pins.
 */

let n = 0
const host = (file: string) => `/hosts/${file}?rc-page=${encodeURIComponent(`/hosts/${file}#${String(Date.now())}-${String(++n)}`)}`
// Pins render oldest first, so the nth pin is the nth comment placed.
const pin = (page: Page, number = 1) => page.getByRole("button", { name: /^Comment by / }).nth(number - 1)

async function closeThread(page: Page) {
  await page.getByRole("dialog", { name: /^Comment by / }).getByRole("button", { name: "Close" }).click()
}

test("plain HTML with the script tag: pins stay on their element, and fall back to x/y when it's deleted", async ({ page }) => {
  await page.goto(host("plain.html"))
  const cardA = page.locator("#card-a h2")
  const cardB = page.locator("#card-b h2")
  await placeComment(page, cardA, "On card A")
  await closeThread(page)
  await placeComment(page, cardB, "On card B")
  await closeThread(page)
  await expectPinAt(pin(page, 1), await centre(cardA))

  // Narrower window: the text reflows, the pins follow their elements.
  await page.setViewportSize({ width: 700, height: 900 })
  await expectPinAt(pin(page, 1), await centre(cardA))
  await expectPinAt(pin(page, 2), await centre(cardB))
  const before = await pinPoint(pin(page, 2))

  // Delete card B: its pin stays where it was placed, dashed, and says so.
  await page.getByRole("button", { name: "Remove card B" }).click()
  const detachedFrame = page.locator(".rc-pin-frame[data-detached]")
  await expect(detachedFrame).toHaveCount(1)
  // The stored x/y is from the 1440 px layout; it's still a sensible spot on the page.
  // Placed at x ≈ 720 in the 1440 px layout: kept inside the 700 px window so it stays reachable.
  const after = await pinPoint(pin(page, 2))
  // The point is kept half a pin (20 px) in from each edge, so the whole pin shows.
  expect(after.x).toBeGreaterThanOrEqual(16)
  expect(after.x).toBeLessThanOrEqual(700 - 16)
  expect(after).not.toEqual(before)
  await pin(page, 2).click()
  await expect(page.getByText("This part of the page has changed.")).toBeVisible()
  // Card A's pin is still on card A.
  await expectPinAt(pin(page, 1), await centre(cardA))
})

test("aggressive global CSS: the tool keeps its own look and stays usable", async ({ page }) => {
  await page.goto(host("aggressive.html"))
  const toolbar = page.locator(".rc-toolbar")
  await expect(toolbar).toBeVisible()
  const style = await toolbar.evaluate((el) => {
    const s = getComputedStyle(el)
    return { font: s.fontFamily, color: s.color, transform: s.textTransform, size: s.fontSize, position: s.position }
  })
  expect(style.font).not.toContain("Comic Sans")
  expect(style.color).not.toBe("rgb(255, 0, 0)")
  expect(style.transform).toBe("none")
  expect(style.position).toBe("fixed")
  // Host rules (transform, contain, display: none) don't move or hide the toolbar: still bottom right.
  const box = await toolbar.boundingBox()
  const vp = page.viewportSize()
  expect(box && vp && Math.abs(box.x + box.width - (vp.width - 16)) <= 1 && Math.abs(box.y + box.height - (vp.height - 16)) <= 1).toBe(true)

  // The page's z-index 2147483647 sections: is the toolbar still on top where it sits?
  const add = page.getByRole("button", { name: "Add comment" })
  const c = await centre(add)
  const topmost = await page.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.closest("[data-rc-host]") !== null, c)
  expect(topmost, "toolbar covered by the page's z-index 2147483647 sections").toBe(true)

  // A positioned <body> with a 37 px margin: pins still land on the click.
  const target = page.locator("#target-1 h2")
  await placeComment(page, target, "Pinned despite the CSS")
  await closeThread(page)
  await expectPinAt(pin(page), await centre(target))
  await page.setViewportSize({ width: 900, height: 900 })
  await expectPinAt(pin(page), await centre(target))
})

test("sticky header and scrolling containers", async ({ page }) => {
  await page.goto(host("sticky.html"))
  const header = page.locator("#site-header strong")
  const row = page.locator("#row-3")
  await placeComment(page, header, "On the sticky header")
  await closeThread(page)
  await placeComment(page, row, "On row 3")
  await closeThread(page)

  // Scroll the window: the header sticks, its pin with it.
  await page.evaluate(() => {
    window.scrollTo(0, 600)
  })
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(500)
  await expectPinAt(pin(page, 1), await centre(header))

  // Scroll the box: row 3's pin follows, then hides when the row leaves the box.
  await page.evaluate(() => {
    window.scrollTo(0, 0)
  })
  await page.locator("#scroller").evaluate((el) => {
    el.scrollTop = 60
  })
  await expectPinAt(pin(page, 2), await centre(row))
  await page.locator("#scroller").evaluate((el) => {
    el.scrollTop = 400
  })
  await expect(pin(page, 2)).toBeHidden()
  await page.locator("#scroller").evaluate((el) => {
    el.scrollTop = 0
  })
  await expectPinAt(pin(page, 2), await centre(row))
})

test("client-side route change in a plain-JS single-page app", async ({ page }) => {
  // No ?rc-page here: the page key follows the path, as on a real site.
  const stamp = String(Date.now())
  await page.goto("/hosts/spa/one")
  const before = await page.getByRole("button", { name: /Comments on this page, \d+ open/ }).textContent()
  const openBefore = Number(/(\d+)/.exec(before ?? "0")?.[1] ?? 0)

  await placeComment(page, page.locator("#title-one"), `On page one ${stamp}`)
  await closeThread(page)
  await expect(page.getByRole("button", { name: new RegExp(`Comments on this page, ${String(openBefore + 1)} open`) })).toBeVisible()

  await page.getByRole("link", { name: "Page two" }).click()
  await expect(page.locator("#title-two")).toBeVisible()
  await expect(page.getByRole("button", { name: /Comments on this page, 0 open/ })).toBeVisible()

  await page.goBack()
  await expect(page.getByRole("button", { name: new RegExp(`Comments on this page, ${String(openBefore + 1)} open`) })).toBeVisible()
})

for (const width of [1440, 375]) {
  test(`responsive layout at ${String(width)} px: pins stay on tiles when the layout changes`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 })
    await page.goto(host("responsive.html"))
    const tile = page.locator("#tile-4 h2")
    await tile.scrollIntoViewIfNeeded()
    await placeComment(page, tile, `Tile 4 at ${String(width)}`)
    await closeThread(page)
    await expectPinAt(pin(page), await centre(tile))

    // Cross the 700 px breakpoint the other way: the grid changes shape.
    await page.setViewportSize({ width: width === 1440 ? 375 : 1440, height: 900 })
    await tile.scrollIntoViewIfNeeded()
    await expectPinAt(pin(page), await centre(tile))

    // No sideways scrolling caused by the tool.
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
  })
}
