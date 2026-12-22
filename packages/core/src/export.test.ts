import { describe, expect, it } from "vitest"
import { exportThreads } from "./export.js"
import type { Thread } from "./types.js"

const base: Thread = {
  id: "thr_1",
  pageKey: "/products/12",
  pageUrl: "https://example.test/products/12",
  anchor: { selectors: ["#chart"], stable: true, x: 0.12345, y: 0.5, pageX: 0, pageY: 0, viewportWidth: 1440, label: "Activity" },
  comments: [
    { id: "c1", threadId: "thr_1", author: { id: "g", name: "Ana" }, body: "Legend *overlaps*\nsecond line", createdAt: "2026-12-02T10:00:00.000Z" },
  ],
  resolved: false,
  createdAt: "2026-12-02T10:00:00.000Z",
  updatedAt: "2026-12-02T10:00:00.000Z",
}

describe("exportThreads", () => {
  it("writes JSON lines in the comments:pull shape", () => {
    const line = JSON.parse(exportThreads([base], { format: "json" }).trim())
    expect(line).toEqual({
      page: "/products/12",
      url: "https://example.test/products/12",
      threadId: "thr_1",
      created: "2026-12-02T10:00:00.000Z",
      resolved: false,
      pin: { x: 0.123, y: 0.5, label: "Activity", selector: "#chart" },
      comments: [{ author: "Ana", at: "2026-12-02T10:00:00.000Z", text: "Legend *overlaps*\nsecond line" }],
    })
  })

  it("skips resolved threads unless asked", () => {
    const resolved = { ...base, id: "thr_2", resolved: true, resolvedBy: "Ben" }
    expect(exportThreads([base, resolved], { format: "json" }).trim().split("\n")).toHaveLength(1)
    expect(exportThreads([base, resolved], { format: "json", includeResolved: true }).trim().split("\n")).toHaveLength(2)
  })

  it("writes Markdown grouped by page with escaped text", () => {
    const md = exportThreads([base], { format: "markdown", title: "Prototype" })
    expect(md).toContain("# Prototype")
    expect(md).toContain("## /products/12")
    expect(md).toContain('### [Thread](https://example.test/products/12) on "Activity"')
    expect(md).toContain("> Legend \\*overlaps\\*\n> second line")
  })

  it("says when there's nothing", () => {
    expect(exportThreads([], { format: "markdown" })).toContain("No comments.")
  })

  it("counts pictures per comment, without links (pictures are private)", () => {
    const img = (id: string) => ({ id, type: "image/webp" as const, width: 10, height: 10, bytes: 100 })
    const withPictures: Thread = {
      ...base,
      comments: [
        { id: "c1", threadId: "thr_1", author: { id: "g", name: "Ana" }, body: "", createdAt: "2026-12-02T10:00:00.000Z", images: [img("img_1")] },
        { id: "c2", threadId: "thr_1", author: { id: "g", name: "Ben" }, body: "See these", createdAt: "2026-12-02T11:00:00.000Z", images: [img("img_2"), img("img_3")] },
      ],
    }
    const md = exportThreads([withPictures], { format: "markdown" })
    expect(md).toContain("**Ana**, 2026-12-02 10:00 UTC (1 picture)\n\n**Ben**")
    expect(md).toContain("**Ben**, 2026-12-02 11:00 UTC (2 pictures)\n\n> See these")
    expect(md).not.toContain("img_")
    const line = JSON.parse(exportThreads([withPictures], { format: "json" }).trim())
    expect(line.comments.map((c: { pictures?: number }) => c.pictures)).toEqual([1, 2])
  })
})
