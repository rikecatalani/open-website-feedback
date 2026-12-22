import type { Files } from "./files.js"
import { REGISTRY_PATH, type Project } from "./store.js"
import { WriteConflictError } from "./files.js"

/*
 * Seeds the project registry from the deployment's config (config.ts), so
 * projects can be added without copying a store token to a laptop.
 *
 * - No registry yet: writes every project.
 * - A registry already there: adds only projects whose id and public key
 *   aren't in it yet. It never changes or removes a project that's there, so
 *   an admin's later edits (origins, passcodes, limits) always win.
 */
export async function seedRegistry(files: Files, projects: Project[]): Promise<boolean> {
  if (projects.length === 0) return false
  for (let attempt = 0; attempt < 5; attempt++) {
    const current = await files.read(REGISTRY_PATH)
    const existing = current && !current.notModified ? ((JSON.parse(current.text) as { projects?: Project[] }).projects ?? []) : []
    const ids = new Set(existing.map((p) => p.id))
    const keys = new Set(existing.map((p) => p.publicKey))
    const added: Project[] = []
    for (const p of projects) {
      if (ids.has(p.id) || keys.has(p.publicKey)) continue
      ids.add(p.id)
      keys.add(p.publicKey)
      added.push(p)
    }
    if (added.length === 0) return false
    try {
      await files.write(REGISTRY_PATH, JSON.stringify({ projects: [...existing, ...added] }, null, 2), {
        ifMatch: current && !current.notModified ? current.etag : null,
      })
      return true
    } catch (err) {
      // Another instance wrote first: read again.
      if (!(err instanceof WriteConflictError)) throw err
    }
  }
  return false
}
