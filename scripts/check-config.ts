/*
 * Fails the build when RC_PROJECTS is set but wrong, so a typo shows up in
 * the deploy log instead of as missing comments. Run by `vercel-build`.
 */
import { configuredProjects } from "../apps/api/src/config.js"

try {
  const projects = configuredProjects(process.env)
  console.log(`RC_PROJECTS: ${projects.length ? projects.map((p) => p.id).join(", ") : "not set"}`)
} catch (err) {
  console.error(err instanceof Error ? err.message : err)
  process.exit(1)
}
