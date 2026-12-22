import { resolve } from "node:path"
import { defineConfig, devices, type PlaywrightTestConfig } from "@playwright/test"

/*
 * End-to-end tests: the demo (apps/demo, Vite on 5178) against the local
 * API (apps/api, local-file store on 8787, emptied at start). Run:
 *   pnpm e2e
 * One worker: tests share the API and its rate limits.
 *
 * Against a deployed preview instead (no local servers; host pages and the website skipped,
 * as they're dev-only):
 *   RC_E2E_BASE_URL=https://… RC_E2E_PASSCODE=… [RC_E2E_BYPASS=…] [RC_E2E_WRITE_LIMIT=10] pnpm exec playwright test
 * RC_E2E_BYPASS is a Vercel protection-bypass secret for automation.
 */
const remote = process.env.RC_E2E_BASE_URL
const bypass = process.env.RC_E2E_BYPASS

/** RC_E2E_BROWSER=firefox or webkit (Safari's engine) runs the same tests there. */
const DEVICES = { chromium: "Desktop Chrome", firefox: "Desktop Firefox", webkit: "Desktop Safari" } as const
const asked = process.env.RC_E2E_BROWSER ?? "chromium"
if (!(asked in DEVICES)) throw new Error(`RC_E2E_BROWSER must be one of ${Object.keys(DEVICES).join(", ")}`)
const browser = asked as keyof typeof DEVICES

const localServers: PlaywrightTestConfig["webServer"] = [
  {
    command: "pnpm --filter open-website-feedback-api dev",
    url: "http://localhost:8787/api/v1/config",
    env: { RC_RESET: "1", RC_DATA_DIR: resolve(import.meta.dirname, "apps/api/.data/e2e"), RC_API_PORT: "8787" },
    // /config without a key answers 403, which still means "up".
    ignoreHTTPSErrors: true,
    reuseExistingServer: false,
    timeout: 30_000,
  },
  {
    command: "pnpm --filter open-website-feedback-demo exec vite --port 5178 --strictPort",
    url: "http://localhost:5178",
    env: { VITE_RC_API: "http://localhost:8787/api/v1", VITE_RC_POLL_MS: "1000" },
    reuseExistingServer: false,
    timeout: 60_000,
  },
  {
    // The website, from its build (`pnpm e2e` builds first).
    command: "pnpm --filter open-website-feedback-site exec vite preview --port 5183 --strictPort",
    url: "http://localhost:5183",
    reuseExistingServer: false,
    timeout: 30_000,
  },
]

export default defineConfig({
  testDir: "e2e",
  workers: 1,
  timeout: 30_000,
  // A preview polls every 5 s (1 s locally), so allow for a poll or two.
  expect: { timeout: remote ? 15_000 : 7_000 },
  testIgnore: remote ? ["hosts.spec.ts", "site.spec.ts"] : [],
  reporter: [["list"], ["html", { open: "never" }]],
  use: {
    baseURL: remote ?? "http://localhost:5178",
    extraHTTPHeaders: bypass ? { "x-vercel-protection-bypass": bypass, "x-vercel-set-bypass-cookie": "true" } : undefined,
    viewport: { width: 1440, height: 900 },
    trace: "retain-on-failure",
    actionTimeout: 5_000,
  },
  projects: [{ name: browser, use: { ...devices[DEVICES[browser]], viewport: { width: 1440, height: 900 } } }],
  webServer: remote ? undefined : localServers,
})
