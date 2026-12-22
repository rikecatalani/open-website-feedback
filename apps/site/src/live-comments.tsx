import "open-website-feedback/styles.css"
import { ReviewComments, createMemoryAdapter, type Thread } from "open-website-feedback"

/*
 * The tool itself, on its own page. Comments stay in this browser: they start
 * with a few examples from made-up people and are saved in localStorage.
 */
const KEY = "owf-site:comments:2"
const PEOPLE = { ana: ["Ana Lima", 1], tom: ["Tom Becker", 2], mei: ["Mei Chen", 3] } as const

const ago = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString()
const pad = (n: number) => String(n).padStart(23, "0")

let count = 0
function example(target: string, x: number, y: number, label: string, comments: [keyof typeof PEOPLE, string, number][]): Thread {
  const n = ++count
  const id = `thr_example${pad(n)}`
  return {
    id,
    pageKey: "/",
    pageUrl: `${window.location.origin}/`,
    resolved: false,
    createdAt: ago(comments[0]?.[2] ?? 0),
    updatedAt: ago(comments.at(-1)?.[2] ?? 0),
    anchor: { selectors: [`[data-comment-target="${target}"]`], stable: true, x, y, pageX: 0, pageY: 0, viewportWidth: 1440, label },
    comments: comments.map(([who, body, minutes], i) => ({
      id: `cmt_example${pad(n * 10 + i)}`,
      threadId: id,
      body,
      createdAt: ago(minutes),
      author: { id: `guest_a${String(PEOPLE[who][1]).padStart(31, "0")}`, name: PEOPLE[who][0] },
    })),
  }
}

/** Saved by an earlier visit, or changed by hand: only use what the tool can show. */
function isThread(t: Partial<Thread> | null): t is Thread {
  return (
    typeof t?.id === "string" &&
    typeof t.createdAt === "string" &&
    Array.isArray(t.anchor?.selectors) &&
    Array.isArray(t.comments) &&
    t.comments.length > 0 &&
    t.comments.every((c) => typeof c?.body === "string" && typeof c.author?.name === "string")
  )
}

function start(): Thread[] {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(KEY) ?? "null")
    if (Array.isArray(saved) && saved.every(isThread))
      // Pictures live in memory only, so after a reload a comment keeps its words.
      return saved.map((t) => ({ ...t, comments: t.comments.map(({ images: _, ...c }) => c) }))
  } catch {
    // Blocked or broken storage: start from the examples.
  }
  return [
    example("how", 0.92, 0.9, "How it works", [
      ["ana", "Love the doughnuts. Is this the real tool in the clips?", 40],
      ["tom", "Yes, all four are recorded with it.", 25],
    ]),
    example("tokens", 0.95, 0.7, "Have a design system?", [["tom", "We have tokens for all four of these. Adding them today.", 55]]),
    example("ask", 0.94, 0.72, "What to ask", [["mei", "I tried this on my portfolio and sent the link to two friends.", 18]]),
  ]
}

const adapter = createMemoryAdapter({
  latencyMs: 120,
  initial: start(),
  onChange(threads) {
    try {
      localStorage.setItem(KEY, JSON.stringify(threads))
    } catch {
      // Storage full or blocked: comments last until reload.
    }
  },
})

export default function LiveComments() {
  return <ReviewComments adapter={adapter} pageKey="/" />
}
