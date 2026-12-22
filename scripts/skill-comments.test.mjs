/*
 * The Claude skill's helper script (claude-plugin/…/comments.mjs), run as a
 * command against a small fake service.
 */
import assert from "node:assert/strict"
import { spawn } from "node:child_process"
import { mkdtempSync, writeFileSync } from "node:fs"
import { createServer } from "node:http"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { after, before, test } from "node:test"

const SCRIPT = join(import.meta.dirname, "../claude-plugin/skills/add-website-feedback/scripts/comments.mjs")
const KEY = "pk_shop"
const folder = mkdtempSync(join(tmpdir(), "owf-skill-"))
let service, base, status, html, passcode
const posted = []

before(async () => {
  service = createServer((req, res) => {
    const url = new URL(req.url, "http://x")
    const json = (code, data) => res.writeHead(code, { "content-type": "application/json" }).end(JSON.stringify(data))
    if (url.pathname.startsWith("/v1/")) return res.writeHead(200, { "content-type": "text/javascript" }).end("")
    if (!url.pathname.startsWith("/api/")) return res.writeHead(200, { "content-type": "text/html" }).end(html)
    if (status) return json(status, { error: { message: "No" } })
    if (url.pathname.endsWith("/config")) return json(200, { name: "Shop", requiresPasscode: passcode })
    if (req.method === "GET") {
      const anchor = { label: "Hi", selectors: ["#hi"], viewportWidth: 1440 }
      const comments = [{ author: { name: "Joe" }, createdAt: "2026-01-01", body: "Hello" }]
      const threads = url.searchParams.get("page") === "/caf%C3%A9" ? [{ id: "thr_1", resolved: false, anchor, comments }] : []
      return json(200, { threads })
    }
    let body = ""
    req.on("data", (c) => (body += c)).on("end", () => {
      const data = JSON.parse(body)
      posted.push({ page: url.searchParams.get("page"), ...data })
      json(201, { comment: { author: { name: data.authorName }, body: data.body } })
    })
  })
  await new Promise((done) => service.listen(0, "127.0.0.1", done))
  base = `http://127.0.0.1:${service.address().port}`
  config({})
})
after(() => service.close())

function config(extra) {
  status = 0
  passcode = false
  html = `<script src="${base}/v1/open-website-feedback.js" data-project-key="${KEY}" defer></script>`
  writeFileSync(join(folder, "website-feedback.json"), JSON.stringify({ service: base, key: KEY, sites: [base], pages: ["/", "/café"], ...extra }))
}

function run(...args) {
  return new Promise((done) => {
    const env = { ...process.env, RC_PASSCODE: "" }
    const child = spawn(process.execPath, [SCRIPT, ...args], { cwd: folder, env })
    let out = ""
    child.stdout.on("data", (c) => (out += c))
    child.stderr.on("data", (c) => (out += c))
    child.on("close", (code) => done({ code, out }))
  })
}

test("list finds comments on paths with accents, as a path or a full address", async () => {
  config({})
  assert.match((await run("list")).out, /"text":"Hello"[\s\S]*1 open thread/)
  assert.match((await run("list", "--page", "https://a.example/café?x=1")).out, /1 open thread/)
})

test("list says when a page isn't in the settings, and when one can't be read", async () => {
  config({})
  assert.match((await run("list", "--page", "/typo")).out, /isn't in "pages"/)
  status = 403
  const { code, out } = await run("list")
  assert.equal(code, 1)
  assert.doesNotMatch(out, /0 open threads\s*$/)
})

test("reply sends the file's words unchanged", async () => {
  config({})
  const words = "It costs $50. You wrote `rm $(x)`."
  writeFileSync(join(folder, "reply.txt"), words)
  const { code, out } = await run("reply", "/café", "thr_1", "--as", "Ana", "--text-file", "reply.txt")
  assert.equal(code, 0, out)
  assert.deepEqual(posted.at(-1), { page: "/caf%C3%A9", body: words, authorName: "Ana" })
  assert.ok(out.includes(words))
})

test("check wants the exact key, on a tag that isn't commented out", async () => {
  config({})
  assert.equal((await run("check")).code, 0)
  const good = html
  html = good.replace(KEY, `${KEY}_2`)
  assert.equal((await run("check")).code, 1)
  html = `<!-- ${good} -->`
  assert.equal((await run("check")).code, 1)
  html = '<script src="/_next/x.js"></script>'
  assert.match((await run("check")).out, /can't tell from here/)
})

test("check says so when only this computer can reach the site, and names the real error", async () => {
  config({})
  assert.match((await run("check")).out, /nobody else can use[\s\S]*reviewers can't open/)
  status = 500
  const { code, out } = await run("check")
  assert.equal(code, 1)
  assert.doesNotMatch(out, /isn't allowed/)
})

test("check fails when a shared site can't be opened", async () => {
  config({ sites: ["https://nothing-here.invalid"] })
  const { code, out } = await run("check")
  assert.equal(code, 1)
  assert.match(out, /Can't open/)
})

test("a project with a passcode asks for the local file", async () => {
  config({})
  passcode = true
  const { code, out } = await run("list")
  assert.equal(code, 1)
  assert.match(out, /\.website-feedback-passcode/)
})

test("entry prints a list, ready for RC_PROJECTS", async () => {
  const { out } = await run("entry", "--name", "Shop", "--key", KEY, "--site", "https://a.example/x", "--passcode")
  const [project] = JSON.parse(out.slice(0, out.indexOf("\n]") + 2))
  assert.deepEqual(project.allowedOrigins, ["https://a.example"])
  assert.equal(project.requiresPasscode, true)
})
