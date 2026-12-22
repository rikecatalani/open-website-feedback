import { expect, test } from "@playwright/test"
import { placeComment, uniquePath } from "./helpers.js"

test("place a pin, comment, reply, resolve and undo", async ({ page }) => {
  await page.goto(uniquePath("flow"))
  const card = page.locator('[data-comment-target="card-visitors"]')
  await placeComment(page, card, "Is this number right?")

  // The new thread opens on its pin.
  const thread = page.getByRole("dialog", { name: /^Comment by / })
  await expect(thread.getByText("Is this number right?")).toBeVisible()
  await thread.getByLabel("Reply").fill("Checked, it is.")
  await thread.getByRole("button", { name: "Reply" }).click()
  await expect(thread.getByText("Checked, it is.")).toBeVisible()

  await thread.getByRole("button", { name: "Resolve" }).click()
  await expect(page.getByRole("status").filter({ hasText: "Comment resolved." })).toBeVisible()
  await expect(page.getByRole("button", { name: /^Comment by Ana/ })).toBeHidden()
  await expect(page.getByRole("button", { name: /Comments on this page, 0 open/ })).toBeVisible()

  await page.getByRole("button", { name: "Undo" }).click()
  await expect(page.getByRole("button", { name: /^Comment by Ana: .*, 1 reply$/ })).toBeVisible()

  // Survives a reload: it's on the server.
  await page.reload()
  await expect(page.getByRole("button", { name: /^Comment by Ana: .*, 1 reply$/ })).toBeVisible()
})

test("a second reviewer sees the first one's comment by polling", async ({ browser }) => {
  const path = uniquePath("two")
  const a = await (await browser.newContext()).newPage()
  const b = await (await browser.newContext()).newPage()
  await a.goto(path)
  await b.goto(path)
  await expect(b.getByRole("button", { name: /Comments on this page, 0 open/ })).toBeVisible()

  await placeComment(a, a.locator('[data-comment-target="card-sign-ups"]'), "From reviewer A", { name: "Reviewer A" })
  // No reload in B: polling (1 s in tests, 20 s by default) brings it in.
  const pin = b.getByRole("button", { name: /^Comment by Reviewer A/ })
  await expect(pin).toBeVisible({ timeout: 6_000 })
  // Others' new pins pulse once.
  await expect(pin).toHaveAttribute("data-fresh", "true")
  await b.context().close()
  await a.context().close()
})

test("a send that fails offline keeps the text and retries in place", async ({ page, context }) => {
  await page.goto(uniquePath("offline"))
  await page.getByRole("button", { name: "Add comment" }).click()
  await page.getByRole("heading", { name: "Overview" }).click()
  const dialog = page.getByRole("dialog", { name: "New comment" })
  await dialog.getByLabel("Your name").fill("Ana")
  await dialog.getByLabel("Comment", { exact: true }).fill("Written on a train")

  await context.setOffline(true)
  await dialog.getByRole("button", { name: "Post" }).click()
  await expect(dialog.getByRole("alert")).toHaveText("Couldn't post your comment. Check your connection and try again.")
  await expect(dialog.getByLabel("Comment", { exact: true })).toHaveValue("Written on a train")

  await context.setOffline(false)
  await dialog.getByRole("button", { name: "Try again" }).click()
  await expect(page.getByRole("dialog", { name: /^Comment by / }).getByText("Written on a train")).toBeVisible()
})

test("comments move to the new page on a client-side route change", async ({ page }) => {
  await page.goto("/")
  await page.goto(uniquePath("spa"))
  await placeComment(page, page.getByRole("heading", { name: "Overview" }), "On the overview")
  await page.getByRole("button", { name: "Close" }).click()
  await page.getByRole("link", { name: "Reports" }).click()
  await expect(page.getByRole("heading", { name: "Reports" })).toBeVisible()
  await expect(page.getByRole("button", { name: /^Comment by/ })).toBeHidden()
  await page.goBack()
  await expect(page.getByRole("button", { name: /^Comment by Ana/ })).toBeVisible()
})
