/*
 * Starts the self-hosted service (self-host.ts). Built into one folder by
 * `pnpm build:server`:
 *
 *   node server.js                  starts it
 *   node server.js hash-passcode    prints a passcodeHash for projects.json
 */
import { fileURLToPath } from "node:url"
import { askPasscodeHash } from "./ask-passcode.js"
import { createSelfHosted, readSettings } from "./self-host.js"

async function start() {
  // Comments and the session secret are for this user's eyes only.
  process.umask(0o077)
  const settings = readSettings(process.env)
  const server = await createSelfHosted(settings, fileURLToPath(new URL("./public", import.meta.url)))
  server.on("error", (err) => {
    console.error(err.message)
    process.exit(1)
  })
  server.listen(settings.port, settings.host, () => {
    console.log(`Open Website Feedback is on ${settings.publicUrl} (port ${String(settings.port)})`)
    console.log(`Comments are kept in ${settings.dataDir}`)
    if (settings.projects.length === 0) console.log("No sites yet: add them to projects.json and restart.")
    for (const p of settings.projects)
      console.log(`- ${p.name}: ${p.allowedOrigins.join(", ")}${p.requiresPasscode ? " (passcode)" : ""}`)
  })
  // Lets requests under way finish before a restart.
  const stop = () => {
    server.close(() => process.exit(0))
    server.closeIdleConnections()
    setTimeout(() => process.exit(0), 8000).unref()
  }
  process.on("SIGTERM", stop)
  process.on("SIGINT", stop)
}

async function main() {
  if (process.argv[2] === "hash-passcode") {
    const hash = await askPasscodeHash()
    if (!hash) throw new Error("Use a passcode of at least 8 characters.")
    console.log(hash)
    return
  }
  await start()
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : err)
  process.exit(1)
})
