/*
 * Swaps the placeholder package scope and product name everywhere, in one go:
 *
 *   pnpm rename @your-scope/your-name "Your Name"
 *
 * Replaces "open-website-feedback" (and its -core, -api, -demo
 * packages) and the product name "Open Website Feedback" in every text file under
 * git, then run `pnpm install` to refresh the lockfile.
 */
import { execFileSync } from "node:child_process"
import { readFileSync, writeFileSync } from "node:fs"

const FROM_PACKAGE = "open-website-feedback"
const FROM_NAME = "Open Website Feedback"
const [toPackage, toName] = process.argv.slice(2)
if (!toPackage || !/^(@[a-z0-9-~][a-z0-9-._~]*\/)?[a-z0-9-~][a-z0-9-._~]*$/.test(toPackage) || !toName) {
  console.error('Usage: pnpm rename @scope/name "Product Name"')
  process.exit(1)
}

const files = execFileSync("git", ["ls-files", "--cached", "--others", "--exclude-standard"], { encoding: "utf8" })
  .split("\n")
  .filter((f) => f && !f.endsWith("pnpm-lock.yaml") && !/\.(png|jpe?g|gif|webp|ico|woff2?)$/.test(f))
let changed = 0
for (const file of files) {
  const before = readFileSync(file, "utf8")
  const after = before.split(FROM_PACKAGE).join(toPackage).split(FROM_NAME).join(toName)
  if (after !== before) {
    writeFileSync(file, after)
    changed++
  }
}
console.log(`Renamed in ${String(changed)} file(s). Now run: pnpm install`)
