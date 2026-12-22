import { describe, expect, it } from "vitest"
import { splitLinks } from "./links.js"

describe("splitLinks", () => {
  it("keeps plain text as one part", () => {
    expect(splitLinks("No links here.")).toEqual([{ type: "text", text: "No links here." }])
  })

  it("finds http and https addresses and leaves the sentence's punctuation out", () => {
    expect(splitLinks("See https://example.com/a?b=1, then http://x.test.")).toEqual([
      { type: "text", text: "See " },
      { type: "link", text: "https://example.com/a?b=1", href: "https://example.com/a?b=1" },
      { type: "text", text: ", then " },
      { type: "link", text: "http://x.test", href: "http://x.test" },
      { type: "text", text: "." },
    ])
  })

  it("keeps a balanced closing bracket and drops an unbalanced one", () => {
    expect(splitLinks("(https://en.wikipedia.org/wiki/Pin_(tool))").map((p) => p.text)).toEqual([
      "(",
      "https://en.wikipedia.org/wiki/Pin_(tool)",
      ")",
    ])
  })

  it("never makes a link of other schemes", () => {
    expect(splitLinks("javascript:alert(1) data:text/html,x")).toEqual([
      { type: "text", text: "javascript:alert(1) data:text/html,x" },
    ])
  })
})
