import { readFile, rm } from "node:fs/promises"
import { createServer } from "node:http"
import { dirname, join, resolve } from "node:path"
import { fileURLToPath } from "node:url"
import { createHandler } from "./handler.js"
import { answer } from "./node-http.js"
import { hashPasscode } from "./passcode.js"
import { createDiskStore, writeRegistry, type Project } from "./store.js"

/*
 * The API on a laptop, against the local-file store: no Vercel, no Blob.
 *   pnpm --filter open-website-feedback-api dev
 * Env: RC_API_PORT (8787), RC_DATA_DIR (apps/api/.data/dev), RC_RESET=1 to
 * start empty, RC_PROJECTS_FILE (apps/api/dev/projects.json), RC_LOG_CONFLICTS=1.
 */

const here = dirname(fileURLToPath(import.meta.url))
const port = Number(process.env.RC_API_PORT ?? 8787)
const dataDir = resolve(process.env.RC_DATA_DIR ?? join(here, "../.data/dev"))
const projectsFile = resolve(process.env.RC_PROJECTS_FILE ?? join(here, "../dev/projects.json"))
const sessionSecret = process.env.RC_SESSION_SECRET ?? "local-dev-only-secret"

type DevProject = Project & { devPasscode?: string }

async function main() {
  if (process.env.RC_RESET === "1") await rm(dataDir, { recursive: true, force: true })
  // RC_LOG_CONFLICTS=1 prints each ETag conflict (the concurrency script counts them).
  const store = createDiskStore(
    dataDir,
    process.env.RC_LOG_CONFLICTS === "1"
      ? {
          onConflict: (path, attempt) => {
            console.log(`conflict ${path} attempt ${String(attempt)}`)
          },
        }
      : undefined
  )
  const { projects } = JSON.parse(await readFile(projectsFile, "utf8")) as { projects: DevProject[] }
  const registry: Project[] = await Promise.all(
    projects.map(async ({ devPasscode, ...p }) => (devPasscode ? { ...p, passcodeHash: await hashPasscode(devPasscode) } : p))
  )
  await writeRegistry(store.files, registry)
  const handle = createHandler({ store, sessionSecret })

  const server = createServer((req, res) => {
    // Local runs: the socket address stands in for Vercel's x-forwarded-for.
    answer(req, res, handle, (headers) => {
      if (!headers.has("x-forwarded-for")) headers.set("x-forwarded-for", req.socket.remoteAddress ?? "local")
    }).catch((err: unknown) => {
      console.error(err)
      res.writeHead(500).end()
    })
  })
  // Loopback only: the dev secret is public, so nobody else on the network may reach this.
  server.listen(port, "127.0.0.1", () => {
    console.log(`Comments API (local files in ${dataDir}) on http://localhost:${String(port)}/api/v1`)
  })
}

void main()
