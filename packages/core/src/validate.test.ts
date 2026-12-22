import { describe, expect, it } from "vitest"
import { isAiName, LIMITS, validateAnchor, validateBody, validateImageInputs, validateName } from "./validate.js"

const anchor = { selectors: ["#a"], stable: true, x: 0.5, y: 0.5, pageX: 10, pageY: 20, viewportWidth: 1440 }

describe("validateBody", () => {
  it("trims and normalises line endings", () => {
    expect(validateBody("  hi\r\nthere \r ")).toBe("hi\nthere")
  })
  it("drops control characters but keeps tabs and newlines", () => {
    expect(validateBody("a\u0000b\tc\nd\u0007")).toBe("ab\tc\nd")
  })
  it("rejects empty, non-text and too long", () => {
    expect(() => validateBody("   ")).toThrow(/empty/)
    expect(() => validateBody(42)).toThrow(/text/)
    expect(() => validateBody("x".repeat(LIMITS.bodyMax + 1))).toThrow(/longer/)
  })
  it("keeps HTML as plain text (rendering never parses it)", () => {
    expect(validateBody("<img src=x onerror=alert(1)>")).toBe("<img src=x onerror=alert(1)>")
  })
})

describe("validateName", () => {
  it("collapses whitespace to one line", () => {
    expect(validateName("  Ana \n  Lima ")).toBe("Ana Lima")
  })
  it("rejects empty and too long", () => {
    expect(() => validateName("")).toThrow()
    expect(() => validateName("x".repeat(LIMITS.nameMax + 1))).toThrow()
  })
})

describe("validateAnchor", () => {
  it("clamps x/y into 0–1", () => {
    const a = validateAnchor({ ...anchor, x: 1.4, y: -0.2 })
    expect([a.x, a.y]).toEqual([1, 0])
  })
  it("trims the label", () => {
    expect(validateAnchor({ ...anchor, label: `  ${"word ".repeat(40)}` }).label).toHaveLength(LIMITS.labelMax)
  })
  it("rejects bad selectors and numbers", () => {
    expect(() => validateAnchor({ ...anchor, selectors: "#a" })).toThrow()
    expect(() => validateAnchor({ ...anchor, selectors: Array(6).fill("#a") })).toThrow()
    expect(() => validateAnchor({ ...anchor, pageX: Number.NaN })).toThrow()
    expect(() => validateAnchor(null)).toThrow()
  })
  it("drops unknown fields", () => {
    expect(validateAnchor({ ...anchor, evil: "x" })).not.toHaveProperty("evil")
  })
})

describe("pictures", () => {
  const id = (c: string) => `img_${c.repeat(32)}`

  it("lets a comment with pictures have no text", () => {
    expect(validateBody("   ", { allowEmpty: true })).toBe("")
    expect(validateBody(undefined, { allowEmpty: true })).toBe("")
    expect(() => validateBody("   ")).toThrow(/empty/)
  })

  it("checks picture ids and trims descriptions", () => {
    expect(validateImageInputs(undefined)).toEqual([])
    expect(validateImageInputs([{ id: id("a"), alt: "  The\nheader  " }, { id: id("b"), alt: " " }])).toEqual([
      { id: id("a"), alt: "The header" },
      { id: id("b") },
    ])
    expect(() => validateImageInputs([{ id: "img_../../x" }])).toThrow(/Invalid picture/)
    expect(() => validateImageInputs([{ id: id("a") }, { id: id("a") }])).toThrow(/Invalid picture/)
    expect(() => validateImageInputs("img")).toThrow(/Invalid pictures/)
  })

  it("allows up to 4 pictures and 200-character descriptions", () => {
    expect(LIMITS).toMatchObject({ imagesMax: 4, imageBytesMax: 2 * 1024 * 1024, altMax: 200 })
    expect(() => validateImageInputs(["a", "b", "c", "d", "e"].map((c) => ({ id: id(c) })))).toThrow(/up to 4/)
    expect(() => validateImageInputs([{ id: id("a"), alt: "x".repeat(201) }])).toThrow(expect.objectContaining({ code: "too_long" }))
  })
})

describe("isAiName", () => {
  it("refuses AI assistants, bots and agents signing as themselves", () => {
    for (const name of [
      "Claude",
      "claude",
      "Claude (for Ana)",
      "Claude for Ana",
      "Claude Code",
      "Claude Opus 5.5",
      "Ana's Claude",
      "via Claude",
      "ChatGPT",
      "GPT-5",
      "Copilot",
      "Gemini",
      "Review bot",
      "AI assistant",
      "AI",
      "Codex agent",
      "Ben (for Ana)",
      "Assistant on behalf of Ana",
    ])
      expect(isAiName(name), name).toBe(true)
  })
  it("lets people through, Claudes and Ais included", () => {
    for (const name of ["Ana", "Ana Souza", "Claude Monet", "Jean-Claude", "Marie Claude Roy", "Ai Tanaka", "Priya Reddy", "Kate"])
      expect(isAiName(name), name).toBe(false)
  })
  it("makes validateName throw ai_name with what to do instead", () => {
    expect(() => validateName("Claude (for Ana)")).toThrow(/person you're working for/)
  })
})
