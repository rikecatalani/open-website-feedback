import { expect, type Locator, type Page } from "@playwright/test"

/**
 * Local by default. RC_E2E_BASE_URL runs the suite against a deployed preview
 * instead (the demo and the API on one origin); see playwright.config.ts.
 */
export const REMOTE = process.env.RC_E2E_BASE_URL?.replace(/\/+$/, "")
export const API = REMOTE ? `${REMOTE}/api/v1` : "http://localhost:8787/api/v1"
export const ORIGIN = REMOTE ?? "http://localhost:5178"
/** The pk_passcode project's passcode: the dev value locally, RC_E2E_PASSCODE on a preview. */
export const PASSCODE = process.env.RC_E2E_PASSCODE ?? "letmein-dev"
/** Writes a minute per guest for pk_ratelimit: 3 locally (project override), the Firewall rule's number on a preview. */
export const WRITE_LIMIT = Number(process.env.RC_E2E_WRITE_LIMIT ?? 3)

let n = 0
/** A page key no other test uses, so tests don't see each other's comments. */
export function uniquePath(name: string): string {
  return `/t/${name}-${String(Date.now())}-${String(++n)}`
}

/** A random guest id in the API's format. */
export function guestId(): string {
  let hex = ""
  for (let i = 0; i < 32; i++) hex += Math.floor(Math.random() * 16).toString(16)
  return `guest_${hex}`
}

export const anchor = { selectors: ["#x"], stable: true, x: 0.5, y: 0.5, pageX: 10, pageY: 10, viewportWidth: 1000 }

/** Adds a comment by clicking `target` at its centre (or at `position`). */
export async function placeComment(
  page: Page,
  target: Locator,
  text: string,
  { name = "Ana", position }: { name?: string; position?: { x: number; y: number } } = {}
) {
  await page.getByRole("button", { name: "Add comment" }).click()
  await target.click(position ? { position } : undefined)
  const dialog = page.getByRole("dialog", { name: "New comment" })
  await expect(dialog).toBeVisible()
  const nameField = dialog.getByLabel("Your name")
  if (await nameField.count()) await nameField.fill(name)
  await dialog.getByLabel("Comment", { exact: true }).fill(text)
  await dialog.getByRole("button", { name: "Post" }).click()
  await expect(dialog).toBeHidden()
}

/** The spot a pin marks: the centre of its point (the small square under the head), in viewport coordinates. */
export async function pinPoint(pin: Locator): Promise<{ x: number; y: number }> {
  const box = await pin.locator("xpath=following-sibling::*[contains(@class, 'rc-pin-point')]").boundingBox()
  if (!box) throw new Error("pin not visible")
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 }
}

/** The centre of an element in viewport coordinates. */
export async function centre(el: Locator): Promise<{ x: number; y: number }> {
  const box = await el.boundingBox()
  if (!box) throw new Error("element not visible")
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 }
}

/** Asserts the pin's point sits on the spot (within `tolerance` px). */
export async function expectPinAt(pin: Locator, point: { x: number; y: number }, tolerance = 4) {
  await expect
    .poll(async () => {
      const p = await pinPoint(pin)
      return Math.max(Math.abs(p.x - point.x), Math.abs(p.y - point.y))
    })
    .toBeLessThanOrEqual(tolerance)
}
