import {
  combineTransports,
  createBrowserPollingTransport,
  createMemoryAdapter,
  type Anchor,
  type CommentsAdapter,
  type Thread,
  type UpdatesTransport,
} from "open-website-feedback"

/*
 * The showcase's comments: the memory adapter, saved in this browser, starting
 * with a few examples from a made-up team. ?fresh=1 starts with none, for
 * recording a first comment.
 */
const KEY = "owf-showcase:donuts"
const fresh = new URLSearchParams(window.location.search).has("fresh")

const people = {
  ana: { id: "guest_a0000000000000000000000000000001", name: "Ana Lima" },
  tom: { id: "guest_a0000000000000000000000000000002", name: "Tom Becker" },
  mei: { id: "guest_a0000000000000000000000000000003", name: "Mei Chen" },
}

function ago(minutes: number): string {
  return new Date(Date.now() - minutes * 60_000).toISOString()
}

function at(target: string, x: number, y: number, label: string, pageX: number, pageY: number): Anchor {
  return { selectors: [`[data-comment-target="${target}"]`], stable: true, x, y, pageX, pageY, viewportWidth: 1280, label }
}

let n = 0
function thread(
  pageKey: string,
  anchor: Anchor,
  comments: [keyof typeof people, string, number][],
  resolved?: { by: keyof typeof people; minutes: number }
): Thread {
  n++
  const id = `thr_example${String(n).padStart(23, "0")}`
  const list = comments.map(([who, body, minutes], i) => ({
    id: `cmt_example${String(n * 10 + i).padStart(23, "0")}`,
    threadId: id,
    author: people[who],
    body,
    createdAt: ago(minutes),
  }))
  const created = list[0]?.createdAt ?? ago(0)
  const updated = resolved ? ago(resolved.minutes) : (list[list.length - 1]?.createdAt ?? created)
  return {
    id,
    pageKey,
    pageUrl: `${window.location.origin}${pageKey}`,
    anchor,
    comments: list,
    resolved: Boolean(resolved),
    ...(resolved ? { resolvedAt: ago(resolved.minutes), resolvedBy: people[resolved.by].name } : {}),
    createdAt: created,
    updatedAt: updated,
  }
}

export function examples(): Thread[] {
  n = 0
  return [
    thread("/", at("hero-cta", 0.9, 0.5, "Build your donut", 330, 420), [
      ["ana", "Could this button say what happens next, like “Start building”? “Build your donut” reads like the heading.", 180],
      ["tom", "Agreed. Let's try “Start building” in the next round.", 150],
    ]),
    thread("/", at("price-double", 0.5, 0.5, "€4.50", 560, 860), [
      ["mei", "Should the favourites show “from €4.50” now that extras cost more?", 95],
    ]),
    thread("/build", at("preview", 0.62, 0.44, "Preview", 420, 360), [
      ["ana", "The preview updating as you pick is the best part. Can it wobble a little when a topping lands?", 70],
    ]),
    thread("/build", at("step-toppings", 0.25, 0.2, "Toppings", 760, 560), [
      ["tom", "When two toppings are picked the others go grey with no reason given. Add “Up to 2: remove one to swap”?", 60],
      ["ana", "Done: the hint now changes when you reach two.", 30],
    ], { by: "ana", minutes: 25 }),
    // /share: the share picture's donut, with three people on it.
    thread("/share", at("share-donut", 0.84, 0.42, "Donut", 560, 300), [
      ["ana", "Love the chunky sprinkles. Can we try a few more on the inside edge?", 40],
      ["tom", "On it. I'll send two versions this afternoon.", 25],
      ["mei", "Could the glaze drip a little lower on this side?", 12],
    ]),
    thread("/share", at("share-donut", 0.24, 0.3, "Donut", 760, 310), [
      ["tom", "Is the dough colour final? It reads more orange than our menu.", 30],
    ]),
    thread("/share", at("share-donut", 0.42, 0.8, "Donut", 680, 470), [
      ["mei", "This angle is perfect for the menu card.", 8],
    ]),
    thread("/bag", at("pay", 0.85, 0.5, "Pay", 1000, 560), [
      ["mei", "Love that the button says the amount. 👍", 12],
    ]),
  ]
}

function load(): Thread[] {
  if (fresh) return []
  try {
    const raw = localStorage.getItem(KEY)
    return raw ? (JSON.parse(raw) as Thread[]) : examples()
  } catch {
    return examples()
  }
}

function makeShowcase(): { adapter: CommentsAdapter; transport: UpdatesTransport } {
  const memory = createMemoryAdapter({
    initial: load(),
    latencyMs: 120,
    onChange(threads) {
      if (fresh) return
      try {
        localStorage.setItem(KEY, JSON.stringify(threads))
      } catch {
        // Storage full or blocked: comments last until reload.
      }
    },
  })
  return { adapter: memory, transport: combineTransports(memory.transport, createBrowserPollingTransport(20_000)) }
}

export const showcase = makeShowcase()

export function resetShowcase() {
  try {
    localStorage.removeItem(KEY)
  } catch {
    // ignore
  }
  window.location.reload()
}
