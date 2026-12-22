import { createMemoryAdapter } from "open-website-feedback-core"
import { act, cleanup, render } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"
import { contrast, parseColor, readPageStyle } from "./match-page.js"
import { ReviewComments } from "./ReviewComments.js"

/* jsdom has no layout or canvas: how pages really look is tested in e2e/match.spec.ts. */

afterEach(() => {
  cleanup()
  document.body.removeAttribute("style")
  document.documentElement.removeAttribute("class")
  document.head.querySelectorAll("style").forEach((s) => {
    s.remove()
  })
  document.body.innerHTML = ""
  vi.useRealTimers()
})

function rgb(value: string | undefined) {
  const c = parseColor((value ?? "").replace(/rgb\((\d+) (\d+) (\d+)\)/, "rgb($1, $2, $3)"))
  if (!c) throw new Error(`not a colour: ${String(value)}`)
  return c.rgb
}

describe("readPageStyle", () => {
  it("reads both rgb notations, with alpha", () => {
    expect(parseColor("rgba(1, 2, 3, 0.5)")).toEqual({ rgb: [1, 2, 3], alpha: 0.5 })
    expect(parseColor("rgb(1 2 3 / 50%)")).toEqual({ rgb: [1, 2, 3], alpha: 0.5 })
    expect(parseColor("transparent")).toBeNull()
  })

  it.each([
    ["light", "#fffdf8", "#222222"],
    ["dark", "#101418", "#eeeeee"],
    ["low contrast", "#777777", "#888888"],
  ])("gives readable text on a %s page", (_name, background, color) => {
    document.body.style.cssText = `background-color:${background};color:${color}`
    document.body.innerHTML = "<p>Some text to read</p>"
    const v = readPageStyle()
    const bg = rgb(v["--rc-bg"])
    for (const name of ["--rc-fg", "--rc-link"]) expect(contrast(rgb(v[name]), bg), name).toBeGreaterThanOrEqual(4.5)
    for (const name of ["--rc-border-strong", "--rc-focus"]) expect(contrast(rgb(v[name]), bg), name).toBeGreaterThanOrEqual(3)
    expect(contrast(rgb(v["--rc-accent-fg"]), rgb(v["--rc-accent"]))).toBeGreaterThanOrEqual(4.5)
  })

  it("takes a dark page's tone from its text when the background is a picture", () => {
    document.body.style.cssText = "color:#ffffff"
    document.body.innerHTML = "<p>White text on a photo</p>"
    expect(contrast(rgb(readPageStyle()["--rc-bg"]), [255, 255, 255])).toBeGreaterThan(7)
  })
})

describe('theme="auto"', () => {
  it("styles the overlay in the page, and reads again when the page's class changes", () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] })
    document.head.insertAdjacentHTML("beforeend", "<style>body{background-color:#ffffff;color:#111111} html.dark body{background-color:#111111;color:#ffffff}</style>")
    render(<ReviewComments adapter={createMemoryAdapter()} theme="auto" />)
    const style = () => document.querySelector(".rc-root > style")?.textContent ?? ""
    expect(style()).toContain("--rc-bg:rgb(255 255 255)")
    act(() => {
      vi.advanceTimersByTime(2000)
    })
    document.documentElement.className = "dark"
    return Promise.resolve().then(() => {
      act(() => {
        vi.advanceTimersByTime(500)
      })
      expect(style()).toContain("--rc-bg:rgb(17 17 17)")
    })
  })

  it("reads nothing with the other themes", () => {
    render(<ReviewComments adapter={createMemoryAdapter()} theme="neutral" />)
    expect(document.querySelector(".rc-root > style")).toBeNull()
  })
})
