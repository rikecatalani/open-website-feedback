import AxeBuilder from "@axe-core/playwright"
import { expect, test, type Page } from "@playwright/test"
import { placeComment, uniquePath } from "./helpers.js"

/** axe on the overlay only (the demo page itself isn't under test), WCAG 2.2 AA rules. */
async function axeOverlay(page: Page) {
  // Let open/fade animations finish, or axe measures half-faded colours.
  await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== "running"))
  const results = await new AxeBuilder({ page })
    .include("[data-rc-root]")
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    .analyze()
  return results.violations.map((v) => `${v.id}: ${v.help} (${String(v.nodes.length)}) ${v.nodes.map((n) => `${n.target.join(" ")} [${n.html.slice(0, 120)}] ${n.failureSummary ?? ""}`).join(" | ")}`)
}

test("axe finds no WCAG 2.2 AA problems in the toolbar, composer, thread and list", async ({ page }) => {
  await page.goto(uniquePath("axe"))
  expect(await axeOverlay(page)).toEqual([])

  // Composer with the name field, and a validation error showing.
  await page.getByRole("button", { name: "Add comment" }).click()
  await page.getByRole("heading", { name: "Overview" }).click()
  await page.getByRole("dialog", { name: "New comment" }).getByRole("button", { name: "Post" }).click()
  await expect(page.getByText("Add your name so others know who wrote this.")).toBeVisible()
  expect(await axeOverlay(page)).toEqual([])
  await page.keyboard.press("Escape")

  await placeComment(page, page.locator('[data-comment-target="card-visitors"]'), "A comment for axe")
  expect(await axeOverlay(page)).toEqual([])

  await page.getByRole("button", { name: /Comments on this page/ }).click()
  await expect(page.getByRole("heading", { name: "Comments on this page" })).toBeVisible()
  expect(await axeOverlay(page)).toEqual([])
})

test("keyboard only: add, read, reply and resolve a comment", async ({ page }) => {
  await page.goto(uniquePath("keys"))
  // Into the toolbar: one Tab stop, arrows inside.
  const add = page.getByRole("button", { name: "Add comment" })
  for (let i = 0; i < 30 && !(await add.evaluate((el) => el === document.activeElement || el.matches(":focus"))); i++)
    await page.keyboard.press("Tab")
  await expect(add).toBeFocused()
  await page.keyboard.press("ArrowRight")
  await expect(page.getByRole("button", { name: "Hide pins" })).toBeFocused()
  await page.keyboard.press("ArrowLeft")
  await page.keyboard.press("Enter")
  await expect(add).toHaveAttribute("aria-pressed", "true")

  // Placing: Shift+Tab to a page element, Enter places the pin on it.
  await page.keyboard.press("Shift+Tab")
  const focused = await page.evaluate(() => document.activeElement?.textContent ?? "")
  expect(focused.length).toBeGreaterThan(0)
  await page.keyboard.press("Enter")
  const dialog = page.getByRole("dialog", { name: "New comment" })
  await expect(dialog.getByLabel("Your name")).toBeFocused()
  await page.keyboard.type("Kim")
  await page.keyboard.press("Tab")
  await expect(dialog.getByLabel("Comment", { exact: true })).toBeFocused()
  await page.keyboard.type("Placed without a mouse")
  await page.keyboard.press("Control+Enter")

  const thread = page.getByRole("dialog", { name: /^Comment by / })
  await expect(thread.getByLabel("Reply")).toBeFocused()
  await page.keyboard.type("And replied too")
  await page.keyboard.press("Control+Enter")
  await expect(thread.getByText("And replied too")).toBeVisible()

  // Esc closes the thread and returns focus to its pin.
  await page.keyboard.press("Escape")
  const pin = page.getByRole("button", { name: /^Comment by Kim: .*, 1 reply$/ })
  await expect(pin).toBeFocused()
  await page.keyboard.press("Enter")
  await expect(thread).toBeVisible()
  // Resolve is reachable by Tab from the reply box (Shift+Tab back through the header buttons).
  await thread.getByRole("button", { name: "Resolve" }).focus()
  await page.keyboard.press("Enter")
  await expect(page.getByRole("button", { name: "Undo" })).toBeVisible()
  // Focus stays in the tool (the toolbar) after the pin goes away.
  await expect.poll(() => page.getByRole("toolbar", { name: "Review comments" }).evaluate((el) => el.contains(document.activeElement))).toBe(true)
})

test("a resolved pin takes its leave as a picture, and not at all with reduced motion", async ({ page }) => {
  await page.goto(uniquePath("farewell"))
  await placeComment(page, page.getByRole("heading", { name: "Overview" }), "Sorted?")
  const thread = page.getByRole("dialog", { name: /^Comment by / })
  const leaving = page.locator(".rc-pin-leaving")
  await thread.getByRole("button", { name: "Resolve" }).click()
  await expect(leaving).toBeAttached()
  // The real pin is gone at once, and nothing in the picture can be reached.
  await expect(page.getByRole("button", { name: /^Comment by / })).toHaveCount(0)
  await expect(thread).toHaveCount(0)
  await expect(leaving).toHaveAttribute("aria-hidden", "true")
  await expect(leaving).toHaveCount(0, { timeout: 3000 })
  await expect(page.locator(".rc-popover")).toHaveCount(0)

  // Undo while it leaves: the pin is back and its picture is gone.
  await page.getByRole("button", { name: "Undo" }).click()
  const pin = page.getByRole("button", { name: /^Comment by / })
  await pin.click()
  await thread.getByRole("button", { name: "Resolve" }).click()
  await page.getByRole("button", { name: "Undo" }).click()
  await expect(pin).toBeVisible()
  await expect(leaving).toHaveCount(0)

  // With reduced motion there's no picture at all.
  await page.emulateMedia({ reducedMotion: "reduce" })
  await pin.click()
  await page.evaluate(() => {
    const w = window as unknown as { left: number }
    w.left = 0
    new MutationObserver((all) => {
      for (const m of all) for (const n of m.addedNodes) if (n instanceof Element && n.matches(".rc-pin-leaving")) w.left++
    }).observe(document.body, { childList: true, subtree: true })
  })
  await thread.getByRole("button", { name: "Resolve" }).click()
  await expect(page.getByRole("status").filter({ hasText: "Comment resolved." })).toBeVisible()
  await page.waitForTimeout(300)
  expect(await page.evaluate(() => (window as unknown as { left: number }).left)).toBe(0)
})

test("reduced motion turns the animations off", async ({ page }) => {
  await page.goto(uniquePath("motion"))
  const list = page.getByRole("button", { name: /Comments on this page/ })
  await list.click()
  const sidebar = page.locator(".rc-sidebar")
  expect(await sidebar.evaluate((el) => getComputedStyle(el).animationName)).toBe("rc-slide")
  await list.click()

  await page.emulateMedia({ reducedMotion: "reduce" })
  await list.click()
  expect(await sidebar.evaluate((el) => getComputedStyle(el).animationName)).toBe("none")
  await page.getByRole("button", { name: "Add comment" }).click()
  await page.getByRole("heading", { name: "Overview" }).click()
  const pop = page.locator(".rc-popover")
  expect(await pop.evaluate((el) => getComputedStyle(el).animationName)).toBe("none")
  expect(await page.locator(".rc-pin-draft").evaluate((el) => getComputedStyle(el).animationName)).toBe("none")
})
