import { describe, expect, it } from "vitest"
import { getAuthor, getGuestId, initials, PIN_COLORS, pinColor, setAuthorName, type KeyValueStorage } from "./identity.js"
import { pageKeyFromPath } from "./page.js"

function storage(): KeyValueStorage & { data: Map<string, string> } {
  const data = new Map<string, string>()
  return { data, getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v) }
}

describe("identity", () => {
  it("keeps one guest id per browser", () => {
    const s = storage()
    const id = getGuestId(s)
    expect(id).toMatch(/^guest_[0-9a-f]{32}$/)
    expect(getGuestId(s)).toBe(id)
  })
  it("has no author until a name is saved", () => {
    const s = storage()
    expect(getAuthor(s)).toBeNull()
    setAuthorName(s, "  Ana  ")
    expect(getAuthor(s)?.name).toBe("Ana")
  })
  it("survives blocked storage", () => {
    const blocked: KeyValueStorage = {
      getItem() { throw new Error("blocked") },
      setItem() { throw new Error("blocked") },
    }
    expect(getGuestId(blocked)).toMatch(/^guest_/)
  })
})

describe("pageKeyFromPath", () => {
  it("drops trailing slashes, query and hash", () => {
    expect(pageKeyFromPath("/products/12/")).toBe("/products/12")
    expect(pageKeyFromPath("/a?x=1#y")).toBe("/a")
    expect(pageKeyFromPath("/")).toBe("/")
    expect(pageKeyFromPath("")).toBe("/")
  })
})

describe("initials", () => {
  it("takes the first letters of the first and last words", () => {
    expect(initials("Ana Silva")).toBe("AS")
    expect(initials("Ludwig van Beethoven")).toBe("LB")
    expect(initials("anne-marie smith")).toBe("AS")
    expect(initials("  Ana  ")).toBe("A")
  })

  it("ignores brackets, emoji and other non-letters", () => {
    expect(initials("Claude (test)")).toBe("C")
    expect(initials("Claude (test")).toBe("C")
    expect(initials("E\u0301lodie Ørsted")).toBe("ÉØ")
    expect(initials("🎉 Sam [PM] Lee 🚀")).toBe("SL")
    expect(initials("Élodie Ørsted")).toBe("ÉØ")
    expect(initials("123 🚀")).toBe("?")
    expect(initials("")).toBe("?")
  })
})

describe("pinColor", () => {
  it("is always the same for the same person, and between 1 and 8", () => {
    for (const id of ["g_1", "g_abc", "", "g_" + "x".repeat(40)]) {
      const c = pinColor(id)
      expect(c).toBe(pinColor(id))
      expect(c).toBeGreaterThanOrEqual(1)
      expect(c).toBeLessThanOrEqual(PIN_COLORS)
    }
  })

  it("spreads people over all the colours", () => {
    const used = new Set(Array.from({ length: 200 }, (_, i) => pinColor(`g_${String(i)}`)))
    expect(used.size).toBe(PIN_COLORS)
  })

  it("gives ids that differ only slightly different colours", () => {
    const ids = ["a1", "b2", "c3", "d4", "e5"].map((h) => "guest_" + h.repeat(16))
    expect(new Set(ids.map(pinColor)).size).toBeGreaterThan(2)
  })
})
