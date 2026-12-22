// Non-null assertions (!) below: the fixture elements are written in beforeEach.
import { beforeEach, describe, expect, it } from "vitest"
import { anchorAt, resolveAnchor, selectorsFor } from "./dom.js"

beforeEach(() => {
  document.body.innerHTML = `
    <main id="app">
      <section data-comment-target="summary"><p>One</p><p data-testid="second">Two</p></section>
      <div data-comment-private><span id="secret">Customer name</span></div>
      <ul><li>a</li><li>b</li></ul>
    </main>
    <div data-rc-root><button>overlay</button></div>`
})

describe("selectorsFor", () => {
  it("puts the element's own stable hook first", () => {
    const el = document.querySelector('[data-comment-target="summary"]')!
    const { selectors, stable } = selectorsFor(el)
    expect(stable).toBe(true)
    expect(selectors[0]).toBe('[data-comment-target="summary"]')
  })

  it("uses data-testid when unique", () => {
    const el = document.querySelector('[data-testid="second"]')!
    expect(selectorsFor(el).selectors[0]).toBe('[data-testid="second"]')
  })

  it("builds a path from the nearest hooked ancestor, then from body", () => {
    const el = document.querySelectorAll("li")[1]!
    const { selectors, stable } = selectorsFor(el)
    expect(stable).toBe(false)
    expect(selectors).toEqual(["#app > ul:nth-child(3) > li:nth-child(2)", "body > main:nth-child(1) > ul:nth-child(3) > li:nth-child(2)"])
    for (const s of selectors) expect(document.querySelector(s)).toBe(el)
  })

  it("keeps only selectors that match exactly one element", () => {
    document.body.insertAdjacentHTML("beforeend", '<i data-testid="dup"></i><i data-testid="dup"></i>')
    const el = document.querySelector('[data-testid="dup"]')!
    expect(selectorsFor(el).selectors.some((s) => s.includes("dup"))).toBe(false)
  })
})

describe("anchorAt", () => {
  it("skips the label inside data-comment-private", () => {
    const el = document.getElementById("secret")!
    expect(anchorAt(el, 0, 0).label).toBeUndefined()
  })
  it("records the page position as a fallback", () => {
    const el = document.querySelector("li")!
    const a = anchorAt(el, 30, 40)
    expect([a.pageX, a.pageY]).toEqual([30, 40])
    expect(a.label).toBe("a")
  })
})

describe("resolveAnchor", () => {
  it("falls back to the stored position when nothing matches", () => {
    const pos = resolveAnchor({ selectors: ["#gone", "%%bad"], stable: false, x: 0.5, y: 0.5, pageX: 12, pageY: 34, viewportWidth: 1000 })
    expect(pos).toEqual({ x: 12, y: 34, detached: true })
  })
})
