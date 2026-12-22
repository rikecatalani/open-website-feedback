/*
 * Concurrency check: about 50 people comment on the same page at the same
 * moment, against the local API (local-file store, ETag read-modify-write).
 * Proves no comment is lost or duplicated. Starts its own API on port 8788
 * with an empty data folder, unless RC_API points at a running one.
 *
 *   pnpm load            # 50 new threads + 50 replies on one thread
 *   pnpm load -- 100     # another count
 *
 * Against a deployed preview: RC_API=https://…/api/v1 RC_ORIGIN=https://…
 * [RC_BYPASS=<Vercel protection-bypass secret>]. ETag conflicts are then only
 * in the function logs, so the script reports them as unknown.
 */
import { spawn, type ChildProcess } from "node:child_process"
import { mkdtemp } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"

const COUNT = Number(process.argv[2] ?? 50)
const ORIGIN = process.env.RC_ORIGIN ?? "http://localhost:5178"
const BYPASS: Record<string, string> = process.env.RC_BYPASS ? { "x-vercel-protection-bypass": process.env.RC_BYPASS } : {}
const KEY = "pk_load"
const anchor = { selectors: ["#busy"], stable: true, x: 0.5, y: 0.5, pageX: 100, pageY: 100, viewportWidth: 1440 }

function guestId(): string {
  let hex = ""
  for (let i = 0; i < 32; i++) hex += Math.floor(Math.random() * 16).toString(16)
  return `guest_${hex}`
}

async function startApi(): Promise<{ base: string; server?: ChildProcess; conflicts: () => number }> {
  if (process.env.RC_API) return { base: process.env.RC_API, conflicts: () => NaN }
  const dataDir = await mkdtemp(join(tmpdir(), "rc-load-"))
  let conflicts = 0
  const server = spawn("pnpm", ["--filter", "open-website-feedback-api", "dev"], {
    env: { ...process.env, RC_API_PORT: "8788", RC_DATA_DIR: dataDir, RC_LOG_CONFLICTS: "1" },
    stdio: ["ignore", "pipe", "inherit"],
  })
  await new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("API didn't start in 20 s")), 20_000)
    server.stdout?.on("data", (chunk: Buffer) => {
      const text = chunk.toString()
      conflicts += text.split("\n").filter((l) => l.startsWith("conflict ")).length
      if (text.includes("Comments API")) {
        clearTimeout(timer)
        resolve()
      }
    })
  })
  return { base: "http://localhost:8788/api/v1", server, conflicts: () => conflicts }
}

/** One request, retried like the browser's "Try again" if the service says it's busy (503). */
async function send(url: string, body: unknown, guest: string): Promise<{ status: number; data: unknown; tries: number }> {
  for (let tries = 1; ; tries++) {
    const res = await fetch(url, {
      method: "POST",
      headers: { ...BYPASS, Origin: ORIGIN, "X-Guest-Id": guest, "Content-Type": "application/json" },
      body: JSON.stringify(body),
    })
    if (res.status !== 503 || tries >= 5) return { status: res.status, data: await res.json(), tries }
    await new Promise((r) => setTimeout(r, 50 * tries))
  }
}

async function main() {
  const { base, server, conflicts } = await startApi()
  const page = `/load-${String(Date.now())}`
  try {
    // 1. COUNT new threads on one page, all at once.
    const started = Date.now()
    const bodies = Array.from({ length: COUNT }, (_, i) => `parallel comment ${String(i)}`)
    const created = await Promise.all(
      bodies.map((body, i) => send(`${base}/threads?key=${KEY}`, { pageKey: page, anchor, body, authorName: `Reviewer ${String(i)}` }, guestId()))
    )
    const threadMs = Date.now() - started
    const firstId = (created[0]?.data as { thread?: { id: string } }).thread?.id ?? ""

    // 2. COUNT replies to one thread, all at once.
    const replies = Array.from({ length: COUNT }, (_, i) => `parallel reply ${String(i)}`)
    const replied = await Promise.all(
      replies.map((body, i) =>
        send(`${base}/threads/${firstId}/comments?key=${KEY}&page=${encodeURIComponent(page)}`, { body, authorName: `Replier ${String(i)}` }, guestId())
      )
    )

    // 3. Read the page back and compare.
    const res = await fetch(`${base}/threads?key=${KEY}&page=${encodeURIComponent(page)}`, { headers: { ...BYPASS, Origin: ORIGIN } })
    const { threads } = (await res.json()) as { threads: { id: string; comments: { body: string }[] }[] }
    const firstBodies = threads.map((t) => t.comments[0]?.body ?? "")
    const replyBodies = threads.find((t) => t.id === firstId)?.comments.slice(1).map((c) => c.body) ?? []

    const missing = bodies.filter((b) => !firstBodies.includes(b))
    const dupes = firstBodies.length - new Set(firstBodies).size
    const missingReplies = replies.filter((b) => !replyBodies.includes(b))
    const failed = [...created, ...replied].filter((r) => r.status !== 201)
    const retried = [...created, ...replied].filter((r) => r.tries > 1).length

    console.log(`Page ${page}`)
    console.log(`Threads: sent ${String(COUNT)}, stored ${String(threads.length)}, missing ${String(missing.length)}, duplicated ${String(dupes)} (${String(threadMs)} ms)`)
    console.log(`Replies: sent ${String(COUNT)}, stored ${String(replyBodies.length)}, missing ${String(missingReplies.length)}`)
    console.log(`Server-side ETag conflicts retried: ${String(conflicts())}`)
    console.log(`Requests the client had to retry after a 503: ${String(retried)}; failed for good: ${String(failed.length)}`)
    const ok = missing.length === 0 && dupes === 0 && missingReplies.length === 0 && failed.length === 0 && threads.length === COUNT
    console.log(ok ? "PASS: nothing lost, nothing duplicated." : "FAIL")
    process.exitCode = ok ? 0 : 1
  } finally {
    server?.kill()
  }
}

void main()
