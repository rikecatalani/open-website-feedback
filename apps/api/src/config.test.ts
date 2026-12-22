import { describe, expect, it } from "vitest"
import { configuredProjects, DEMO_KEY, demoProject, parseProjects, withDemo } from "./config.js"
import { createUnconfiguredStore } from "./store.js"

const site = { id: "site", publicKey: "pk_site", allowedOrigins: ["https://site.example"] }

describe("project config", () => {
  it("reads an array or { projects } and fills in defaults", () => {
    expect(parseProjects(JSON.stringify([site]))).toEqual([{ ...site, name: "site", requiresPasscode: false }])
    expect(parseProjects(JSON.stringify({ projects: [{ ...site, name: "Site" }] }))[0]?.name).toBe("Site")
  })

  it("rejects config that would fail later, naming the field", () => {
    expect(() => parseProjects("{")).toThrow("isn't valid JSON")
    expect(() => parseProjects("{}")).toThrow("must be an array")
    expect(() => parseProjects(JSON.stringify([{ ...site, publicKey: "site" }]))).toThrow("RC_PROJECTS[0].publicKey")
    expect(() => parseProjects(JSON.stringify([{ ...site, allowedOrigins: ["https://site.example/"] }]))).toThrow("allowedOrigins")
    expect(() => parseProjects(JSON.stringify([{ ...site, allowedOrigins: "https://site.example" }]))).toThrow("allowedOrigins")
    expect(() => parseProjects(JSON.stringify([{ ...site, requiresPasscode: true }]))).toThrow("passcodeHash")
    const placeholder = "scrypt$REPLACE_WITH_OUTPUT_OF_pnpm_hash-passcode"
    expect(() => parseProjects(JSON.stringify([{ ...site, requiresPasscode: true, passcodeHash: placeholder }]))).toThrow("passcodeHash")
    expect(() => parseProjects(JSON.stringify([{ ...site, publicKey: DEMO_KEY }]))).toThrow("built-in demo")
  })

  it("reads nothing when RC_PROJECTS isn't set", () => {
    expect(configuredProjects({})).toEqual([])
    expect(configuredProjects({ RC_PROJECTS: JSON.stringify([site]) }).map((p) => p.publicKey)).toEqual(["pk_site"])
  })

  it("answers the demo project for the deployment's own addresses only, and not with RC_DEMO=off", async () => {
    const env = { VERCEL_PROJECT_PRODUCTION_URL: "comments.example", VERCEL_URL: "comments-abc.vercel.example" }
    const demo = demoProject(env)
    expect(demo?.allowedOrigins).toEqual(["https://comments.example", "https://comments-abc.vercel.example"])
    expect(demoProject({ ...env, RC_DEMO: "off" })).toBeNull()
    expect(demoProject({})).toBeNull()
    const store = withDemo(createUnconfiguredStore(), demo)
    expect(await store.projectByKey(DEMO_KEY)).toBe(demo)
  })
})
