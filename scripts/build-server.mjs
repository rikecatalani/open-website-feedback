// Builds the self-hosted service into apps/api/dist: one folder that runs with `node server.js`, nothing to install.
//   pnpm build:server
import { execFileSync } from "node:child_process"
import { cpSync, rmSync } from "node:fs"
import { createRequire } from "node:module"
import { fileURLToPath } from "node:url"

const root = fileURLToPath(new URL("..", import.meta.url))
const out = `${root}apps/api/dist`
const run = (args, env = {}) => execFileSync("pnpm", args, { cwd: root, stdio: "inherit", env: { ...process.env, ...env } })

rmSync(out, { recursive: true, force: true })
run(["--filter", "open-website-feedback...", "build"])
// The demo page, talking to this server, and the script tag's file.
const demo = ["--filter", "open-website-feedback-demo", "exec", "vite", "build", "--emptyOutDir"]
run([...demo, "--outDir", `${out}/public`], { VITE_RC_API: "/api/v1", VITE_RC_KEY: "pk_demo", VITE_RC_POLL_MS: "5000" })
rmSync(`${out}/public/hosts`, { recursive: true, force: true })
run([...demo, "-c", "vite.embed.config.ts", "--outDir", `${out}/public/v1`])
cpSync(`${root}packages/react/src/fonts`, `${out}/public/v1/fonts`, { recursive: true })

const { build } = createRequire(`${root}apps/api/package.json`)("esbuild")
await build({
  entryPoints: [`${root}apps/api/src/server.ts`],
  outfile: `${out}/server.js`,
  bundle: true,
  platform: "node",
  format: "esm",
  target: "node20",
})
cpSync(`${root}apps/api/deploy/server-package.json`, `${out}/package.json`)
cpSync(`${root}LICENSE`, `${out}/LICENSE`)
cpSync(`${root}LICENSES`, `${out}/LICENSES`, { recursive: true })
console.log(`Ready: ${out}`)
