/*
 * Vercel Function entry: every /api/v1/* request goes to one handler.
 * Storage: Vercel Blob (private): the default store, plus a store of its
 * own for any project that names one (docs/design.md, section 3). Rate
 * limits: Vercel Firewall rules (rate-limit.ts). Until BLOB_READ_WRITE_TOKEN
 * exists, project requests answer 503.
 */
import { checkRateLimit } from "@vercel/firewall"
import { createHandler } from "../../src/handler.js"
import { createFirewallRateLimiter } from "../../src/rate-limit.js"
import { configuredProjects, demoProject, withDemo } from "../../src/config.js"
import { seedRegistry } from "../../src/seed.js"
import { createBlobStore, createUnconfiguredStore, defaultBlobFiles, storedSessionSecret } from "../../src/store.js"

const registryFiles = defaultBlobFiles(process.env)

const handler = createHandler({
  store: withDemo(process.env.BLOB_READ_WRITE_TOKEN ? createBlobStore(process.env) : createUnconfiguredStore(), demoProject(process.env)),
  rateLimiter: createFirewallRateLimiter(checkRateLimit),
  // RC_SESSION_SECRET if set; otherwise a generated secret kept in the private default store.
  sessionSecret: process.env.RC_SESSION_SECRET ?? (registryFiles ? storedSessionSecret(registryFiles) : undefined),
})

// Each instance adds the configured projects missing from the registry once, before the first request reads it
// (config.ts, seed.ts). The build checks RC_PROJECTS first (scripts/check-config.ts), so a bad value fails the deploy.
let seeded: Promise<unknown> | null = null
async function handle(request: Request): Promise<Response> {
  if (registryFiles) {
    seeded ??= Promise.resolve()
      .then(() => seedRegistry(registryFiles, configuredProjects(process.env)))
      .catch((err: unknown) => {
        console.error("Registry seed failed", err)
        seeded = null
      })
    await seeded
  }
  return handler(request)
}

export const GET = handle
export const POST = handle
export const PATCH = handle
export const DELETE = handle
export const OPTIONS = handle
