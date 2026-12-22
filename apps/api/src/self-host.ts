import { createHash } from "node:crypto"
import { readdirSync, readFileSync } from "node:fs"
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http"
import { extname, join, relative, resolve, sep } from "node:path"
import { DEMO_KEY, parseProjects, withDemo } from "./config.js"
import { createDiskFiles } from "./file-store.js"
import { createMemoryFiles } from "./files.js"
import { createHandler } from "./handler.js"
import { answer } from "./node-http.js"
import { createStore, storedSessionSecret, writeRegistry, type Project } from "./store.js"

/*
 * The whole service as one Node program, for any server that keeps its disk:
 * the API, the script tag's files and the demo page. Comments and pictures
 * are files in one folder. README, "Run it on your own server".
 *
 * Unlike on Vercel, projects.json is the truth: change it and restart, and
 * the change counts, for a new address or passcode too.
 *
 * Run ONE instance per folder. Writes are kept in order within one process
 * (file-store.ts), not between two.
 */

type Env = Record<string, string | undefined>

export interface Settings {
  port: number
  host: string
  dataDir: string
  publicUrl: string
  /** How many proxies of your own stand in front, each adding to X-Forwarded-For. */
  proxies: number
  projects: Project[]
  demo: Project | null
  sessionSecret?: string
}

function whole(env: Env, name: string, fallback: number, max: number): number {
  const text = env[name]?.trim()
  if (!text) return fallback
  const n = Number(text)
  if (!Number.isInteger(n) || n < 0 || n > max) throw new Error(`${name} must be a whole number from 0 to ${String(max)}`)
  return n
}

function readProjects(env: Env): Project[] {
  if (env.RC_PROJECTS?.trim()) return parseProjects(env.RC_PROJECTS)
  const file = resolve(env.RC_PROJECTS_FILE ?? "projects.json")
  let text: string
  try {
    text = readFileSync(file, "utf8")
  } catch (err) {
    const { code } = err as NodeJS.ErrnoException
    // No file yet is fine: the demo page works without one. A file you named has to be there.
    if (code === "ENOENT" && !env.RC_PROJECTS_FILE) return []
    if (code === "ENOENT") throw new Error(`There's no ${file} (RC_PROJECTS_FILE)`)
    // Docker makes a folder when the file it should mount isn't there.
    if (code === "EISDIR") throw new Error(`${file} is a folder. Delete it, create the file, and start again`)
    throw err
  }
  return parseProjects(text, file)
}

/** Reads and checks the settings, so a mistake stops the start with a message that names it. */
export function readSettings(env: Env): Settings {
  const port = whole(env, "PORT", 8080, 65_535)
  const projects = readProjects(env)
  for (const field of ["id", "publicKey"] as const) {
    const seen = new Set<string>()
    for (const p of projects) {
      // Ids are folder names, and some disks don't tell capitals apart.
      const value = field === "id" ? p.id.toLowerCase() : p.publicKey
      if (field === "id" && value === "demo") throw new Error('The id "demo" belongs to the demo page; choose another')
      if (seen.has(value)) throw new Error(`Two projects have the same ${field}: ${p[field]}`)
      seen.add(value)
    }
  }
  const apart = projects.find((p) => p.settings?.blobStore)
  if (apart) throw new Error(`${apart.id}: settings.blobStore is only for Vercel. Remove it`)

  let publicUrl: string
  try {
    const url = new URL(env.RC_PUBLIC_URL?.trim() || `http://localhost:${String(port)}`)
    if (url.protocol !== "https:" && url.protocol !== "http:") throw new Error("not a web address")
    publicUrl = url.origin
  } catch {
    throw new Error('RC_PUBLIC_URL must be the address people use, such as "https://comments.example.com"')
  }
  return {
    port,
    host: env.HOST?.trim() || "0.0.0.0",
    dataDir: resolve(env.RC_DATA_DIR?.trim() || "data"),
    publicUrl,
    proxies: whole(env, "RC_PROXIES", 0, 10),
    projects,
    demo:
      env.RC_DEMO === "off"
        ? null
        : { id: "demo", publicKey: DEMO_KEY, name: "Demo page", allowedOrigins: [publicUrl], requiresPasscode: false },
    sessionSecret: env.RC_SESSION_SECRET?.trim() || undefined,
  }
}

const TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".webp": "image/webp",
  ".woff2": "font/woff2",
  ".txt": "text/plain; charset=utf-8",
}

/** Serves the built files. They're read once at the start, so an address can never lead outside the folder. */
function serveFiles(folder: string, demo: boolean) {
  const files = new Map<string, { bytes: Buffer; type: string; etag: string; hashed: boolean }>()
  for (const entry of readdirSync(folder, { recursive: true, withFileTypes: true })) {
    if (!entry.isFile()) continue
    const file = join(entry.parentPath, entry.name)
    const path = `/${relative(folder, file).split(sep).join("/")}`
    // Without the demo, only what the script tag needs.
    if (!demo && !path.startsWith("/v1/")) continue
    const bytes = readFileSync(file)
    files.set(path === "/index.html" ? "/" : path, {
      bytes,
      type: TYPES[extname(file)] ?? "application/octet-stream",
      etag: `"${createHash("sha256").update(bytes).digest("base64url").slice(0, 27)}"`,
      hashed: path.startsWith("/assets/"),
    })
  }
  return (path: string, req: IncomingMessage, res: ServerResponse) => {
    if (req.method !== "GET" && req.method !== "HEAD") {
      res.writeHead(405, { Allow: "GET, HEAD" }).end()
      return
    }
    // Any other page address shows the demo page too, so comments can be tried on several.
    const file = files.get(path) ?? (/^\/(assets|v1)\//.test(path) ? undefined : files.get("/"))
    if (!file) {
      res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" }).end("Not found")
      return
    }
    const headers = {
      ETag: file.etag,
      // The script keeps its name between versions, so browsers ask each time and mostly hear "unchanged".
      "Cache-Control": file.hashed ? "public, max-age=31536000, immutable" : "no-cache",
      // Other sites load the script and its fonts.
      "Access-Control-Allow-Origin": "*",
      "Cross-Origin-Resource-Policy": "cross-origin",
      "X-Content-Type-Options": "nosniff",
      "X-Robots-Tag": "noindex, nofollow",
    }
    if (req.headers["if-none-match"] === file.etag) {
      res.writeHead(304, headers).end()
      return
    }
    res.writeHead(200, { ...headers, "Content-Type": file.type, "Content-Length": file.bytes.length })
    res.end(req.method === "HEAD" ? undefined : file.bytes)
  }
}

/**
 * Who is asking, for the rate limits. X-Forwarded-For can be made up by the
 * visitor, so only the part added by your own proxies counts: with one proxy,
 * the last address in the list. With none, it's the connection itself.
 */
export function clientAddress(forwarded: string | string[] | undefined, socket: string | undefined, proxies: number): string {
  const list = String(forwarded ?? "")
    .split(",")
    .map((a) => a.trim())
    .filter(Boolean)
  return (proxies > 0 ? list.at(-proxies) : undefined) ?? socket ?? "unknown"
}

/** The server, ready to listen. `folder` holds the built files. */
export async function createSelfHosted(settings: Settings, folder: string): Promise<Server> {
  const disk = createDiskFiles(settings.dataDir)
  const registry = createMemoryFiles()
  await writeRegistry(registry, settings.projects)
  // Created now, so a folder that can't be written to stops the start instead of the first comment.
  const secret = settings.sessionSecret ?? (await storedSessionSecret(disk)())
  const handle = createHandler({
    store: withDemo(createStore({ registry, filesFor: () => disk }), settings.demo),
    sessionSecret: secret,
  })
  const page = serveFiles(folder, settings.demo !== null)
  const here = new URL(settings.publicUrl)
  let warned = false

  const server = createServer((req, res) => {
    const path = (req.url ?? "/").split("?")[0] ?? "/"
    if (path === "/healthz") {
      res.writeHead(200, { "Content-Type": "text/plain" }).end("ok")
      return
    }
    if (!path.startsWith("/api/v1/")) {
      page(path, req, res)
      return
    }
    if (!warned && settings.proxies === 0 && req.headers["x-forwarded-for"]) {
      warned = true
      console.warn("Requests come through a proxy, so all visitors share one rate limit. Set RC_PROXIES=1 (or how many there are).")
    }
    answer(req, res, handle, (headers) => {
      headers.set("x-forwarded-for", clientAddress(req.headers["x-forwarded-for"], req.socket.remoteAddress, settings.proxies))
      // This server's own address is set by you, never by the request.
      headers.set("x-forwarded-host", here.host)
      headers.set("x-forwarded-proto", here.protocol.replace(":", ""))
    }).catch((err: unknown) => {
      if (!req.destroyed) console.error(err)
      if (res.headersSent) res.destroy()
      else res.writeHead(500).end()
    })
  })
  // A slow sender can't hold a connection open for long.
  server.headersTimeout = 15_000
  server.requestTimeout = 60_000
  return server
}
