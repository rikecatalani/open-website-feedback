import { mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from "node:fs"
import { request, type Server } from "node:http"
import type { AddressInfo } from "node:net"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { afterEach, describe, expect, it } from "vitest"
import { hashPasscode } from "./passcode.js"
import { createMemoryRateLimiter, DEFAULT_LIMITS } from "./rate-limit.js"
import { clientAddress, createSelfHosted, readSettings } from "./self-host.js"

const SITE = "https://shop.example"
const shop = { id: "shop", publicKey: "pk_shop", name: "Shop", allowedOrigins: [SITE] }
const guest = { "X-Guest-Id": `guest_${"a".repeat(32)}`, Origin: SITE, "Content-Type": "application/json" }
const thread = (body = "Bigger, please") =>
  JSON.stringify({
    pageKey: "/",
    pageUrl: `${SITE}/`,
    body,
    authorName: "Ana",
    anchor: { selectors: ["#a"], label: "a", tag: "div", x: 0.5, y: 0.5, pageX: 0.5, pageY: 10, viewportWidth: 1440 },
  })

const running: Server[] = []
afterEach(() => {
  for (const s of running.splice(0)) {
    s.closeAllConnections()
    s.close()
  }
})

function folder() {
  const root = mkdtempSync(join(tmpdir(), "owf-"))
  mkdirSync(join(root, "public/v1"), { recursive: true })
  mkdirSync(join(root, "public/assets"))
  writeFileSync(join(root, "public/index.html"), "demo page")
  writeFileSync(join(root, "public/v1/open-website-feedback.js"), "script()")
  writeFileSync(join(root, "secret.txt"), "private")
  return root
}

async function start(root: string, env: Record<string, string> = {}, projects: unknown[] = [shop]) {
  const settings = readSettings({ RC_DATA_DIR: join(root, "data"), RC_PROJECTS: JSON.stringify(projects), ...env })
  const server = await createSelfHosted(settings, join(root, "public"))
  running.push(server)
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done))
  const base = `http://127.0.0.1:${String((server.address() as AddressInfo).port)}`
  return { base, api: (path: string) => `${base}/api/v1${path}${path.includes("?") ? "&" : "?"}key=pk_shop` }
}

describe("the self-hosted server", () => {
  it("keeps comments on disk, across a restart", async () => {
    const root = folder()
    const first = await start(root)
    const made = await fetch(first.api("/threads"), { method: "POST", headers: guest, body: thread() })
    expect(made.status, await made.clone().text()).toBe(201)
    const second = await start(root)
    const read = await fetch(second.api("/threads?page=/"), { headers: { Origin: SITE } })
    expect(((await read.json()) as { threads: unknown[] }).threads).toHaveLength(1)
    expect(read.headers.get("access-control-allow-origin")).toBe(SITE)
  })

  it("loses no comment when many arrive at once", async () => {
    const root = folder()
    const { api } = await start(root, {}, [{ ...shop, settings: { limits: { writesPerGuestPerMinute: 99, writesPerIpPerMinute: 99 } } }])
    const all = await Promise.all(
      Array.from({ length: 25 }, (_, i) => fetch(api("/threads"), { method: "POST", headers: guest, body: thread(`No. ${String(i)}`) }))
    )
    const made = all.filter((r) => r.status === 201).length
    const read = await fetch(api("/threads?page=/"), { headers: { Origin: SITE } })
    expect(((await read.json()) as { threads: unknown[] }).threads).toHaveLength(made)
    expect(made).toBe(25)
    expect(readdirSync(join(root, "data"), { recursive: true }).filter((f) => String(f).endsWith(".tmp"))).toEqual([])
  })

  it("follows projects.json after a restart: a new address and a passcode", async () => {
    const root = folder()
    await start(root)
    const passcodeHash = await hashPasscode("open sesame")
    const { api } = await start(root, {}, [{ ...shop, allowedOrigins: ["https://new.example"], requiresPasscode: true, passcodeHash }])
    expect((await fetch(api("/config"), { headers: { Origin: SITE } })).status).toBe(403)
    const headers = { Origin: "https://new.example" }
    expect((await fetch(api("/threads?page=/"), { headers })).status).toBe(401)
    const session = await fetch(api("/session"), { method: "POST", headers, body: JSON.stringify({ passcode: "open sesame" }) })
    const { token } = (await session.json()) as { token: string }
    expect((await fetch(api("/threads?page=/"), { headers: { ...headers, Authorization: `Bearer ${token}` } })).status).toBe(200)
  })

  it("serves the script to other sites and the demo page, and nothing outside its folder", async () => {
    const root = folder()
    const { base } = await start(root)
    const script = await fetch(`${base}/v1/open-website-feedback.js`)
    expect(await script.text()).toBe("script()")
    expect(script.headers.get("access-control-allow-origin")).toBe("*")
    const again = await fetch(`${base}/v1/open-website-feedback.js`, { headers: { "If-None-Match": script.headers.get("etag") ?? "" } })
    expect(again.status).toBe(304)
    expect(await (await fetch(`${base}/some/page`)).text()).toBe("demo page")
    // Sent as typed: fetch would tidy these up first.
    for (const path of ["/../secret.txt", "/v1/../../secret.txt", "/v1/%2e%2e/%2e%2e/secret.txt", "//secret.txt", "/v1/..\\..\\secret.txt"]) {
      const text = await new Promise<string>((done, fail) => {
        request(base, { path }, (res) => {
          let t = ""
          res.on("data", (c: Buffer) => (t += c.toString())).on("end", () => {
            done(t)
          })
        })
          .on("error", fail)
          .end()
      })
      expect(text, path).not.toContain("private")
    }
  })

  it("without the demo, serves only the script", async () => {
    const { base } = await start(folder(), { RC_DEMO: "off" })
    expect((await fetch(`${base}/`)).status).toBe(404)
    expect((await fetch(`${base}/v1/open-website-feedback.js`)).status).toBe(200)
    expect((await fetch(`${base}/api/v1/config?key=pk_demo`, { headers: { Origin: "http://localhost:8080" } })).status).toBe(403)
  })

  it("refuses bodies larger than any picture", async () => {
    const { api } = await start(folder())
    const res = await fetch(api("/images"), { method: "POST", headers: guest, body: new Uint8Array(3 * 1024 * 1024) }).catch(() => null)
    // The answer, or a closed connection while still sending: never accepted.
    expect(res?.status ?? 413).toBe(413)
    expect((await fetch(api("/config"), { headers: { Origin: SITE } })).status).toBe(200)
  })

  it("counts visitors by an address they can't make up", async () => {
    expect(clientAddress("1.1.1.1, 2.2.2.2", "9.9.9.9", 0)).toBe("9.9.9.9")
    expect(clientAddress("1.1.1.1, 2.2.2.2", "9.9.9.9", 1)).toBe("2.2.2.2")
    expect(clientAddress("1.1.1.1, 2.2.2.2", "9.9.9.9", 2)).toBe("1.1.1.1")
    expect(clientAddress(undefined, "9.9.9.9", 1)).toBe("9.9.9.9")
    const { api } = await start(folder())
    const tries = []
    for (let i = 0; i < 7; i++)
      tries.push(
        (await fetch(api("/session"), { method: "POST", headers: { Origin: SITE, "X-Forwarded-For": `10.0.0.${String(i)}` }, body: "{}" })).status
      )
    expect(tries).toContain(429)
  })
})

describe("the settings", () => {
  const read = (projects: unknown[], env = {}) => readSettings({ RC_PROJECTS: JSON.stringify(projects), ...env })
  it("says what's wrong", () => {
    expect(() => read([shop, { ...shop, id: "SHOP", publicKey: "pk_b" }])).toThrow("same id")
    expect(() => read([shop, { ...shop, id: "b" }])).toThrow("same publicKey")
    expect(() => read([{ ...shop, id: "Demo" }])).toThrow("demo")
    expect(() => read([{ ...shop, settings: { blobStore: "ACME" } }])).toThrow("only for Vercel")
    expect(() => read([shop], { PORT: "eighty" })).toThrow("PORT")
    expect(() => read([shop], { RC_PUBLIC_URL: "comments.example.com" })).toThrow("RC_PUBLIC_URL")
    expect(() => readSettings({ RC_PROJECTS_FILE: "/nowhere/projects.json" })).toThrow("RC_PROJECTS_FILE")
    expect(() => readSettings({ RC_PROJECTS_FILE: tmpdir() })).toThrow("is a folder")
  })
  it("accepts the example file, apart from its placeholder", () => {
    const text = readFileSync(new URL("../deploy/projects.example.json", import.meta.url), "utf8")
    expect(() => readSettings({ RC_PROJECTS: text })).toThrow("passcodeHash")
  })
})

it("the memory limiter still counts after it forgets old visitors", async () => {
  let t = 0
  const limiter = createMemoryRateLimiter(() => t)
  const hit = (key: string) => limiter.check({ limit: "sessionsPerIpPerMinute", key, limits: DEFAULT_LIMITS, request: new Request("http://x") })
  await hit("old")
  t = 50_000
  for (let i = 0; i < 5; i++) await hit("busy")
  t = 70_000
  expect(await hit("busy")).toBeGreaterThan(0)
  expect(await hit("old")).toBe(0)
})
