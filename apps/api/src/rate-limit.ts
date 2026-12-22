/*
 * Rate limiting behind one small interface (docs/design.md, section 7).
 * Production uses Vercel Firewall (`checkRateLimit` from @vercel/firewall),
 * with one Firewall rule per limit below. The in-memory limiter is for
 * tests, local runs and your own server: it limits within one process.
 */

export interface Limits {
  writesPerGuestPerMinute: number
  writesPerGuestPerDay: number
  writesPerIpPerMinute: number
  readsPerIpPerMinute: number
  /** Picture uploads, on top of the write limits: they're bigger and fill the store. */
  uploadsPerGuestPerDay: number
  uploadsPerIpPerMinute: number
  /** Picture loads, apart from polling: one open thread can show several pictures. */
  imageReadsPerIpPerMinute: number
  /** Passcode tries, against guessing. */
  sessionsPerIpPerMinute: number
}

export type LimitName = keyof Limits

export const DEFAULT_LIMITS: Limits = {
  writesPerGuestPerMinute: 10,
  writesPerGuestPerDay: 200,
  writesPerIpPerMinute: 30,
  readsPerIpPerMinute: 120,
  uploadsPerGuestPerDay: 40,
  uploadsPerIpPerMinute: 10,
  imageReadsPerIpPerMinute: 600,
  sessionsPerIpPerMinute: 5,
}

const WINDOW_MS: Record<LimitName, number> = {
  writesPerGuestPerMinute: 60_000,
  writesPerGuestPerDay: 24 * 60 * 60_000,
  writesPerIpPerMinute: 60_000,
  readsPerIpPerMinute: 60_000,
  uploadsPerGuestPerDay: 24 * 60 * 60_000,
  uploadsPerIpPerMinute: 60_000,
  imageReadsPerIpPerMinute: 60_000,
  sessionsPerIpPerMinute: 60_000,
}

export interface RateLimitCheck {
  limit: LimitName
  /** What is counted: a guest id or an IP, scoped to the project. */
  key: string
  /** The project's limits (defaults plus overrides). */
  limits: Limits
  request: Request
}

export interface RateLimiter {
  /** Records a hit. Returns seconds to wait when over the limit, else 0. */
  check(c: RateLimitCheck): Promise<number>
}

export function createMemoryRateLimiter(now: () => number = Date.now): RateLimiter {
  const hits = new Map<string, { at: number[]; windowMs: number }>()
  let swept = now()
  /** Forgets visitors whose hits have all expired, so a server that runs for months doesn't fill up. */
  function sweep(t: number) {
    if (t - swept < 60_000) return
    swept = t
    for (const [id, h] of hits) if ((h.at.at(-1) ?? 0) <= t - h.windowMs) hits.delete(id)
  }
  return {
    check({ limit, key, limits }) {
      const max = limits[limit]
      const windowMs = WINDOW_MS[limit]
      const id = `${limit}:${key}`
      const t = now()
      sweep(t)
      const recent = (hits.get(id)?.at ?? []).filter((at) => at > t - windowMs)
      if (recent.length >= max) {
        hits.set(id, { at: recent, windowMs })
        const oldest = recent[0] ?? t
        return Promise.resolve(Math.max(1, Math.ceil((oldest + windowMs - t) / 1000)))
      }
      recent.push(t)
      hits.set(id, { at: recent, windowMs })
      return Promise.resolve(0)
    },
  }
}

/** The shape of @vercel/firewall's checkRateLimit, injected so tests don't call Vercel. */
export type CheckRateLimit = (
  rateLimitId: string,
  options: { request: Request; rateLimitKey?: string }
) => Promise<{ rateLimited: boolean; error?: string }>

/** Firewall rule ids, set up in the Vercel dashboard with the numbers in DEFAULT_LIMITS. */
export const FIREWALL_RULES: Record<LimitName, string> = {
  writesPerGuestPerMinute: "rc-writes-guest-minute",
  writesPerGuestPerDay: "rc-writes-guest-day",
  writesPerIpPerMinute: "rc-writes-ip-minute",
  readsPerIpPerMinute: "rc-reads-ip-minute",
  uploadsPerGuestPerDay: "rc-uploads-guest-day",
  uploadsPerIpPerMinute: "rc-uploads-ip-minute",
  imageReadsPerIpPerMinute: "rc-image-reads-ip-minute",
  sessionsPerIpPerMinute: "rc-sessions-ip-minute",
}

/**
 * Vercel Firewall, never failing open: if a Firewall check errors (rule
 * missing or misnamed, outside Vercel), the per-instance memory limiter
 * decides instead. Passcode tries are always also counted in memory, so
 * guessing stays limited even if the Firewall rule is wrong. Per-project
 * `settings.limits` overrides only change the memory limiter's numbers.
 */
export function createFirewallRateLimiter(checkRateLimit: CheckRateLimit, fallback: RateLimiter = createMemoryRateLimiter()): RateLimiter {
  return {
    async check(c) {
      const { limit, key, request } = c
      let firewall: number | null
      try {
        const { rateLimited, error } = await checkRateLimit(FIREWALL_RULES[limit], { request, rateLimitKey: key })
        if (error) {
          console.warn(`Firewall rate limit ${FIREWALL_RULES[limit]}: ${error}`)
          firewall = null
        } else firewall = rateLimited ? 60 : 0
      } catch (err) {
        console.warn("Firewall rate limit check failed", err)
        firewall = null
      }
      if (firewall === null || limit === "sessionsPerIpPerMinute") {
        const local = await fallback.check(c)
        return Math.max(local, firewall ?? 0)
      }
      return firewall
    },
  }
}
