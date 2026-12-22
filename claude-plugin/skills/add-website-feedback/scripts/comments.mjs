#!/usr/bin/env node
/*
 * Checks a site's Open Website Feedback setup, and reads, answers and
 * resolves its comments. Needs Node 20+, nothing to install.
 * Run with no arguments for the commands.
 *
 * Settings come from website-feedback.json in the current folder. A project
 * with a passcode also needs it in RC_PASSCODE, or in a git-ignored file
 * called .website-feedback-passcode next to website-feedback.json.
 */
import { spawnSync } from "node:child_process"
import { createHash } from "node:crypto"
import { mkdirSync, readFileSync, writeFileSync } from "node:fs"
import { dirname, join, resolve } from "node:path"
import { parseArgs } from "node:util"

const HELP = `Commands:
  entry --name <name> --key pk_<key> --site <address> [--site …] [--passcode]
                                                                   print the entry for RC_PROJECTS
  check                                                            check the setup
  list [--all] [--page <path>] [--pictures <folder>]               print comment threads, one JSON object per line
  reply <page> <thread> --as <name> --text-file <file>             "-" reads the words from standard input
  resolve <page> <thread> --as <name>
  reopen <page> <thread> --as <name>

All but "entry" read website-feedback.json (or --config <file>).`

class Problem extends Error {}

const TIMEOUT = 15_000
const get = (url, init = {}) => fetch(url, { ...init, signal: AbortSignal.timeout(TIMEOUT) })

function toOrigin(address) {
  let url
  try {
    url = new URL(address)
  } catch {
    throw new Problem(`"${address}" isn't an address. Use one like https://example.com`)
  }
  if (!/^https?:$/.test(url.protocol)) throw new Problem(`"${address}" must start with http:// or https://`)
  return url.origin
}

const isLocal = (origin) => /^(localhost|127\.0\.0\.1|\[::1\]|.*\.localhost)$/.test(new URL(origin).hostname)

/**
 * The page key the overlay uses: the browser's path, so accents and spaces are
 * percent-encoded, with no query, hash or trailing slash. Takes a path or a full
 * address. The service answers an unknown page with "no comments", so a wrong
 * path has to be caught here.
 */
function pageKey(page) {
  if (typeof page !== "string" || !page.trim()) throw new Problem('A page must be a path such as "/menu"')
  if (/^[a-z]:[\\/]/i.test(page)) throw new Problem(`"${page}" is a file path. If you typed "/…" in Git Bash, set MSYS_NO_PATHCONV=1 first.`)
  const url = /^https?:\/\//i.test(page) ? new URL(page) : new URL(`http://x/${page.trim().replace(/^\/+/, "")}`)
  return url.pathname.replace(/\/+$/, "") || "/"
}

function checkKey(key) {
  if (!/^pk_[\w-]{1,64}$/.test(key ?? "")) throw new Problem("The key must be pk_ and up to 64 letters, digits, - or _")
  if (key === "pk_demo") throw new Problem("pk_demo is the service's own demo page. Choose another key.")
  return key
}

function readConfig(file) {
  let text
  try {
    text = readFileSync(file, "utf8")
  } catch {
    throw new Problem(`Can't find ${file}. Run this from the project's folder, or pass --config <file>.`)
  }
  let data
  try {
    data = JSON.parse(text)
  } catch (err) {
    throw new Problem(`${file} isn't valid JSON: ${err.message}`)
  }
  const { service, key, sites, pages } = data
  if (typeof service !== "string") throw new Problem(`${file} needs "service", the address of the comment service`)
  if (!Array.isArray(sites) || !sites.length) throw new Problem(`${file} needs "sites", a list of addresses`)
  if (!Array.isArray(pages) || !pages.length) throw new Problem(`${file} needs "pages", a list of paths such as "/"`)
  return { file, service: toOrigin(service), key: checkKey(key), sites: sites.map(toOrigin), pages: [...new Set(pages.map(pageKey))] }
}

/** The passcode, from the environment or a local file that git ignores. */
function readPasscode(configFile) {
  if (process.env.RC_PASSCODE) return process.env.RC_PASSCODE
  const folder = dirname(resolve(configFile))
  const name = ".website-feedback-passcode"
  let text
  try {
    text = readFileSync(join(folder, name), "utf8").trim()
  } catch {
    throw new Problem(`This project has a passcode. Put it in a file called ${name} next to website-feedback.json, and add ${name} to .gitignore.`)
  }
  const git = (...args) => spawnSync("git", ["-C", folder, ...args], { stdio: "ignore" }).status
  if (git("rev-parse") === 0 && git("check-ignore", "-q", name) !== 0)
    throw new Problem(`Add ${name} to .gitignore first, so the passcode isn't shared with the code.`)
  return text
}

/** Calls the API as the project's first site, which is on its allowlist. */
function createClient({ service, key, sites, file }, author = "") {
  const headers = {
    Origin: sites[0],
    // One steady id per name and project, so rate limits count this script as one person.
    "X-Guest-Id": `guest_${createHash("sha256").update(`${key}:${author}`).digest("hex").slice(0, 32)}`,
  }
  const url = (path, page) => {
    const u = new URL(`/api/v1${path}`, service)
    u.searchParams.set("key", key)
    if (page) u.searchParams.set("page", page)
    return u
  }

  async function send(path, { page, method = "GET", body } = {}) {
    for (let attempt = 1; ; attempt++) {
      const res = await get(url(path, page), {
        method,
        headers: { ...headers, ...(body ? { "Content-Type": "application/json" } : {}) },
        body: body && JSON.stringify(body),
      })
      if (res.ok) return res
      const wait = Number(res.headers.get("retry-after")) || attempt * 2
      if ((res.status === 429 || res.status === 503) && attempt < 3 && wait <= 60) {
        await res.body?.cancel()
        await new Promise((done) => setTimeout(done, wait * 1000))
        continue
      }
      const message = await res.json().then((j) => j.error?.message, () => undefined)
      throw Object.assign(new Problem(`${message ?? "The service refused"} (${res.status})`), { status: res.status })
    }
  }

  async function signIn() {
    const config = await (await send("/config")).json()
    if (!config.requiresPasscode) return
    const passcode = readPasscode(file)
    const { token } = await (await send("/session", { method: "POST", body: { passcode } })).json()
    headers.Authorization = `Bearer ${token}`
  }

  return { send, signIn }
}

function entry({ name, key, site = [], passcode }) {
  if (!name || !site.length) throw new Problem("entry needs --name, --key and at least one --site")
  checkKey(key)
  const id = key.slice(3)
  const project = { id, publicKey: key, name, allowedOrigins: [...new Set(site.map(toOrigin))] }
  // The service's build refuses this placeholder, so a site can't go live without its passcode by mistake.
  if (passcode) Object.assign(project, { requiresPasscode: true, passcodeHash: "PASTE_THE_scrypt$_VALUE_HERE" })
  console.log(JSON.stringify([project], null, 2))
  console.error("\nFirst site: this is the whole value of RC_PROJECTS. Otherwise add the part inside [ ] to the list already there. Then redeploy the service.")
  if (site.map(toOrigin).every(isLocal)) console.error("Only local addresses: reviewers can't open these. Add the shared address before registering.")
}

/** Whether a page has the script tag for this service and key: "yes", "no", or "unsure" when only a browser can tell. */
function findTag(html, { service, key }) {
  const text = html.replace(/<!--[\s\S]*?-->/g, "").replaceAll("\\/", "/")
  const hasKey = new RegExp(`${key}(?![\\w-])`).test(text)
  if (hasKey && text.includes(`${service}/v1/open-website-feedback.js`)) return "yes"
  // Next.js can add the tag in the browser, so it isn't always in the page the server sends.
  return !hasKey && text.includes("/_next/") ? "unsure" : "no"
}

async function check(config) {
  const count = { "✗": 0, "–": 0 }
  const say = (state, text) => {
    if (state in count) count[state]++
    console.log(`${state} ${text}`)
  }

  const script = `${config.service}/v1/open-website-feedback.js`
  try {
    const res = await get(script)
    const type = res.headers.get("content-type") ?? ""
    await res.body?.cancel()
    if (res.ok && type.includes("javascript")) say("✓", "The service serves the comment script")
    else say("✗", `${script} doesn't return the script (${res.status}, ${type || "no type"}). Is the address right, and open without a login?`)
  } catch (err) {
    say("✗", `Can't reach ${config.service}: ${err.message}`)
  }

  for (const site of config.sites) {
    if (site.startsWith("https:") && config.service.startsWith("http:") && !isLocal(config.service))
      say("✗", `${site} is https, so browsers block a service on http`)
    try {
      const client = createClient({ ...config, sites: [site] })
      const { name, requiresPasscode } = await (await client.send("/config")).json()
      say("✓", `${site} is allowed (${name}, ${requiresPasscode ? "with a passcode" : "no passcode"})`)
      // Reading a page shows whether storage works. With a passcode, "list" does that.
      if (!requiresPasscode) await client.send("/threads", { page: config.pages[0] })
    } catch (err) {
      say("✗", err.status === 403 ? `${site} isn't allowed with ${config.key}` : `Couldn't ask the service about ${site}: ${err.message}`)
    }
    for (const page of config.pages) {
      const address = `${site}${page}`
      let res, html
      try {
        res = await get(address, { headers: { Accept: "text/html" } })
        html = await res.text()
      } catch (err) {
        if (isLocal(site)) {
          say("–", `${site} isn't running, so its pages weren't checked`)
          break
        }
        say("✗", `Can't open ${address}: ${err.message}`)
        continue
      }
      const tag = findTag(html, config)
      if (!res.ok) say("✗", `${address} returns ${res.status}`)
      else if (tag === "yes") say("✓", `${address} has the comment tag`)
      else if (tag === "unsure") say("–", `${address}: can't tell from here whether it has the tag. Look for the comment button in a browser`)
      else say("✗", `${address} doesn't have the tag for ${config.service} with ${config.key}`)
    }
  }
  if (isLocal(config.service)) say("–", "The service is only on this computer, so nobody else can use the comments yet")
  if (config.sites.every(isLocal)) say("–", "Every site address is local, so reviewers can't open the site yet")

  if (count["✗"]) process.exitCode = 1
  console.log(count["✗"] ? `\n${count["✗"]} to fix` : count["–"] ? `\nNo errors, but ${count["–"]} not confirmed or not ready` : "\nAll good")
}

const EXTENSION = { "image/webp": "webp", "image/png": "png", "image/jpeg": "jpg" }

async function list(config, { all, page, pictures }) {
  const client = createClient(config)
  await client.signIn()
  if (pictures) mkdirSync(pictures, { recursive: true })
  let count = 0
  const unread = []
  if (page && !config.pages.includes(pageKey(page))) console.error(`Note: ${pageKey(page)} isn't in "pages" in ${config.file}. Check the spelling.`)
  for (const path of page ? [pageKey(page)] : config.pages) {
    let threads
    try {
      ;({ threads } = await (await client.send("/threads", { page: path })).json())
    } catch (err) {
      unread.push(path)
      console.error(`Couldn't read ${path}: ${err.message}`)
      continue
    }
    for (const t of threads) {
      if (t.resolved && !all) continue
      count++
      const comments = []
      for (const c of t.comments) {
        const images = []
        for (const image of c.images ?? []) {
          const item = { alt: image.alt }
          // The id becomes a file name, so only the service's own format is accepted.
          if (pictures && /^img_[0-9a-f]{32}$/.test(image.id)) {
            try {
              const res = await client.send(`/images/${image.id}`)
              item.file = join(pictures, `${image.id}.${EXTENSION[image.type] ?? "bin"}`)
              writeFileSync(item.file, Buffer.from(await res.arrayBuffer()))
            } catch (err) {
              delete item.file
              item.error = err.message
            }
          }
          images.push(item)
        }
        comments.push({ author: c.author.name, at: c.createdAt, text: c.body, ...(images.length ? { pictures: images } : {}) })
      }
      console.log(
        JSON.stringify({
          page: path,
          thread: t.id,
          resolved: t.resolved,
          ...(t.resolvedBy ? { resolvedBy: t.resolvedBy } : {}),
          pin: { label: t.anchor.label, selector: t.anchor.selectors[0], screenWidth: t.anchor.viewportWidth },
          comments,
        })
      )
    }
  }
  console.error(`${count} ${all ? "" : "open "}thread${count === 1 ? "" : "s"}`)
  if (unread.length) {
    console.error(`Not complete: couldn't read ${unread.join(", ")}.`)
    process.exitCode = 1
  }
}

async function write(command, config, [page, thread], { as, "text-file": textFile }) {
  if (!page || !thread) throw new Problem(`${command} needs a page and a thread, as printed by "list"`)
  if (!as?.trim()) throw new Problem(`${command} needs --as, the name of the person this is from`)
  let text
  if (command === "reply") {
    if (!textFile) throw new Problem("reply needs --text-file, a file with the words to send")
    // From a file, never an argument: a shell would change "$50" and run anything in backticks.
    text = readFileSync(textFile === "-" ? 0 : textFile, "utf8").trim()
    if (!text) throw new Problem("The reply is empty")
  }
  const client = createClient(config, as)
  await client.signIn()
  const path = `/threads/${encodeURIComponent(thread)}`
  if (command === "reply") {
    const res = await client.send(`${path}/comments`, { page: pageKey(page), method: "POST", body: { body: text, authorName: as } })
    const { comment } = await res.json()
    console.log(`Replied as ${comment.author.name}:\n${comment.body}`)
    return
  }
  await client.send(path, { page: pageKey(page), method: "PATCH", body: { resolved: command === "resolve", authorName: as } })
  console.log(`${command === "resolve" ? "Resolved" : "Reopened"} as ${as}`)
}

try {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      config: { type: "string", default: "website-feedback.json" },
      name: { type: "string" },
      key: { type: "string" },
      site: { type: "string", multiple: true },
      all: { type: "boolean" },
      page: { type: "string" },
      pictures: { type: "string" },
      as: { type: "string" },
      "text-file": { type: "string" },
      passcode: { type: "boolean" },
    },
  })
  const [command, ...rest] = positionals
  if (command === "entry") entry(values)
  else if (command === "check") await check(readConfig(values.config))
  else if (command === "list") await list(readConfig(values.config), values)
  else if (["reply", "resolve", "reopen"].includes(command)) await write(command, readConfig(values.config), rest, values)
  else {
    console.error(HELP)
    process.exitCode = 1
  }
} catch (err) {
  console.error(err instanceof Problem || err.code?.startsWith("ERR_PARSE_ARGS") ? err.message : `Something went wrong: ${err.message}`)
  process.exitCode = 1
}
