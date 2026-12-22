import { expect, test } from "@playwright/test"
import { anchor, API, guestId, ORIGIN, PASSCODE, REMOTE, uniquePath, WRITE_LIMIT } from "./helpers.js"

test("a website not on the project's list is refused", async ({ page, request }) => {
  // In the browser: the demo's origin isn't allowed for pk_elsewhere. The API answers 403.
  // Cross-origin (local run), without CORS headers the browser hides the reason and the tool
  // shows its general error. Same-origin (preview), the tool can read the 403 and says so.
  const isThreads = (url: string) => url.startsWith(`${API}/threads`) && url.includes("key=pk_elsewhere")
  const blocked = REMOTE
    ? page.waitForResponse((r) => isThreads(r.url()) && r.status() === 403)
    : page.waitForEvent("requestfailed", (r) => isThreads(r.url()))
  await page.goto(`${uniquePath("origin")}?rc-key=pk_elsewhere`)
  await blocked
  await expect(page.getByRole("alert")).toContainText(REMOTE ? "This website isn't set up for comments." : "Comments couldn't load.")

  // At the API: wrong origin, missing origin and unknown key all get 403 and no CORS header.
  for (const [key, origin] of [
    ["pk_demo", "https://evil.example"],
    ["pk_demo", undefined],
    ["pk_nope", ORIGIN],
  ] as const) {
    const res = await request.get(`${API}/threads?key=${key}&page=/`, { headers: origin ? { Origin: origin } : {} })
    expect(res.status()).toBe(403)
    expect(res.headers()["access-control-allow-origin"]).toBeUndefined()
  }
})

test("a wrong passcode is refused; the right one shows the comments", async ({ page, request }) => {
  await page.goto(`${uniquePath("passcode")}?rc-key=pk_passcode`)
  await page.getByRole("button", { name: "Enter passcode" }).click()
  const field = page.getByLabel("Passcode")
  await field.fill("not-it")
  await page.getByRole("button", { name: "Show comments" }).click()
  await expect(page.getByText("That passcode isn't right. Check it with the person who shared this page.")).toBeVisible()
  await expect(field).toBeFocused()

  await field.fill(PASSCODE)
  await page.getByRole("button", { name: "Show comments" }).click()
  await expect(page.getByText(/No comments on this page yet/)).toBeVisible()

  // At the API: no token, or a forged one, is 401.
  const headers = { Origin: ORIGIN }
  expect((await request.get(`${API}/threads?key=pk_passcode&page=/`, { headers })).status()).toBe(401)
  const forged = await request.get(`${API}/threads?key=pk_passcode&page=/`, { headers: { ...headers, Authorization: "Bearer abc.def" } })
  expect(forged.status()).toBe(401)
})

test("writing too fast returns 429 with Retry-After", async ({ request, page }) => {
  const headers = { Origin: ORIGIN, "X-Guest-Id": guestId(), "Content-Type": "application/json" }
  const statuses: number[] = []
  let retryAfter: string | undefined
  for (let i = 0; i <= WRITE_LIMIT; i++) {
    const res = await request.post(`${API}/threads?key=pk_ratelimit`, {
      headers,
      data: { pageKey: "/rate", anchor, body: `n${String(i)}`, authorName: "Fast" },
    })
    statuses.push(res.status())
    retryAfter = res.headers()["retry-after"]
  }
  expect(statuses).toEqual([...Array<number>(WRITE_LIMIT).fill(201), 429])
  expect(Number(retryAfter)).toBeGreaterThan(0)

  // In the browser, the composer explains it and keeps the text.
  await page.goto(`${uniquePath("rate")}?rc-key=pk_ratelimit`)
  for (let i = 0; i <= WRITE_LIMIT; i++) {
    await page.getByRole("button", { name: "Add comment" }).click()
    await page.getByRole("heading", { name: "Overview" }).click()
    const dialog = page.getByRole("dialog", { name: "New comment" })
    const name = dialog.getByLabel("Your name")
    if (await name.count()) await name.fill("Fast")
    await dialog.getByLabel("Comment", { exact: true }).fill(`Comment ${String(i)}`)
    await dialog.getByRole("button", { name: "Post" }).click()
    if (i < WRITE_LIMIT) {
      await page.getByRole("dialog", { name: /^Comment by / }).getByRole("button", { name: "Close" }).click()
    } else {
      await expect(dialog.getByRole("alert")).toHaveText("You're posting very quickly. Wait a minute, then try again.")
    }
  }
})
