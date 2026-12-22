import type { Project, Store } from "./store.js"

/*
 * Projects come from the deployer's own config, never from this repo:
 *
 * - RC_PROJECTS: JSON, either `{ "projects": [...] }` or a bare array, in the
 *   shape of apps/api/deploy/projects.example.json. Set it as an environment
 *   variable of the Vercel project.
 *
 * The API adds these to the registry in the store once (seed.ts). Projects
 * already in the registry are never changed, so edits made in the store win.
 *
 * The demo project (`pk_demo`) is not stored: it is answered per request for
 * the deployment's own addresses (production, this deployment and its branch
 * URL, from Vercel's system env vars), so the demo page works straight after
 * "Deploy", follows a new domain, and RC_DEMO=off removes it at once.
 */

export const DEMO_KEY = "pk_demo"

/** Reads and checks a list of projects. `source` is where it came from, for the messages. Throws with a message that names the field at fault. */
export function parseProjects(text: string, source = "RC_PROJECTS"): Project[] {
  let data: unknown
  try {
    data = JSON.parse(text)
  } catch {
    throw new Error(`${source} isn't valid JSON`)
  }
  const list = Array.isArray(data) ? data : isObject(data) ? data.projects : undefined
  if (!Array.isArray(list)) throw new Error(`${source} must be an array of projects or { "projects": [...] }`)
  return list.map((p: unknown, i) => checkProject(p, `${source}[${String(i)}]`))
}

type Env = Record<string, string | undefined>

/** The projects to add to the registry: RC_PROJECTS, or none when it isn't set. */
export function configuredProjects(env: Env): Project[] {
  return env.RC_PROJECTS?.trim() ? parseProjects(env.RC_PROJECTS) : []
}

/** The demo project for this deployment's own addresses, or null with RC_DEMO=off or outside Vercel. */
export function demoProject(env: Env): Project | null {
  if (env.RC_DEMO === "off") return null
  const hosts = [env.VERCEL_PROJECT_PRODUCTION_URL, env.VERCEL_URL, env.VERCEL_BRANCH_URL].filter((h): h is string => Boolean(h))
  if (hosts.length === 0) return null
  return {
    id: "demo",
    publicKey: DEMO_KEY,
    name: "Demo page",
    allowedOrigins: [...new Set(hosts.map((h) => `https://${h}`))],
    requiresPasscode: false,
  }
}

/** A store that also answers the demo project, ahead of the registry. */
export function withDemo(store: Store, demo: Project | null): Store {
  if (!demo) return store
  return {
    projectByKey: (key) => (key === demo.publicKey ? Promise.resolve(demo) : store.projectByKey(key)),
    pages: (project) => store.pages(project),
    images: (project) => store.images(project),
  }
}

function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v)
}

function checkProject(p: unknown, at: string): Project {
  if (!isObject(p)) throw new Error(`${at} must be an object`)
  const { id, publicKey, name, allowedOrigins, requiresPasscode, passcodeHash, settings } = p
  if (typeof id !== "string" || !/^[\w-]{1,64}$/.test(id)) throw new Error(`${at}.id must be 1–64 letters, digits, - or _`)
  if (typeof publicKey !== "string" || !/^pk_[\w-]{1,64}$/.test(publicKey)) throw new Error(`${at}.publicKey must start with pk_`)
  if (publicKey === DEMO_KEY) throw new Error(`${at}.publicKey: ${DEMO_KEY} is the built-in demo project; choose another key`)
  if (name !== undefined && typeof name !== "string") throw new Error(`${at}.name must be text`)
  if (!Array.isArray(allowedOrigins) || !allowedOrigins.every(isOrigin)) {
    throw new Error(`${at}.allowedOrigins must list origins such as "https://example.com" (no path, no trailing slash)`)
  }
  if (requiresPasscode !== undefined && typeof requiresPasscode !== "boolean") throw new Error(`${at}.requiresPasscode must be true or false`)
  if (requiresPasscode === true && (typeof passcodeHash !== "string" || !/^scrypt\$[\w-]{8,}\$[\w-]{16,}$/.test(passcodeHash))) {
    throw new Error(`${at} requires a passcode: add passcodeHash (pnpm hash:passcode)`)
  }
  if (settings !== undefined && !isObject(settings)) throw new Error(`${at}.settings must be an object`)
  return {
    id,
    publicKey,
    name: name ?? id,
    allowedOrigins,
    requiresPasscode: requiresPasscode ?? false,
    ...(typeof passcodeHash === "string" ? { passcodeHash } : {}),
    ...(settings ? { settings: settings as Project["settings"] } : {}),
  }
}

function isOrigin(v: unknown): v is string {
  if (typeof v !== "string") return false
  try {
    return new URL(v).origin === v
  } catch {
    return false
  }
}
