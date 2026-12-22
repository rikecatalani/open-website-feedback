/*
 * Replaces the project registry (registry/projects.json) in a Vercel Blob
 * store. Use it to change projects that are already there; new projects are
 * easier through RC_PROJECTS. Usage:
 *
 *   BLOB_READ_WRITE_TOKEN=… [RC_SEED_PASSCODE=…] pnpm seed:registry <projects.json>
 *
 * The file has the shape of RC_PROJECTS (apps/api/deploy/projects.example.json):
 * an array or { "projects": [...] }. A project that requires a passcode keeps
 * its passcodeHash; one without a hash gets it from RC_SEED_PASSCODE, so no
 * passcode is ever stored in a file. `devPasscode` fields are ignored.
 */
import { readFileSync } from "node:fs"
import { createBlobFiles } from "../apps/api/src/blob-files.js"
import { parseProjects } from "../apps/api/src/config.js"
import { hashPasscode } from "../apps/api/src/passcode.js"
import { writeRegistry } from "../apps/api/src/store.js"

const file = process.argv[2]
const token = process.env.BLOB_READ_WRITE_TOKEN
if (!file || !token) {
  console.error("Usage: BLOB_READ_WRITE_TOKEN=… pnpm seed:registry <projects.json>")
  process.exit(1)
}

const data = JSON.parse(readFileSync(file, "utf8")) as unknown
const list = (Array.isArray(data) ? data : (data as { projects?: unknown }).projects) as Record<string, unknown>[] | undefined
if (!Array.isArray(list)) throw new Error('The file must hold an array of projects or { "projects": [...] }')
const passcode = process.env.RC_SEED_PASSCODE
const hash = passcode ? await hashPasscode(passcode) : undefined
const prepared = list.map(({ devPasscode: _ignored, ...p }) => {
  if (p.requiresPasscode === true && typeof p.passcodeHash !== "string") {
    if (!hash) throw new Error(`${String(p.id)} needs a passcode: add passcodeHash or set RC_SEED_PASSCODE`)
    return { ...p, passcodeHash: hash }
  }
  return p
})
const projects = parseProjects(JSON.stringify(prepared))
await writeRegistry(createBlobFiles(token), projects)
console.log(`Wrote ${projects.length} project(s): ${projects.map((p) => `${p.id} (${p.allowedOrigins.join(", ")})`).join("; ")}`)
