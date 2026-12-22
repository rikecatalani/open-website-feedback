import { createHmac, randomBytes, scrypt as scryptCb, timingSafeEqual } from "node:crypto"
import { promisify } from "node:util"

/*
 * Optional passcode per project (docs/design.md, sections 4 and 7). The
 * registry keeps a salted scrypt hash. A right passcode gets a signed
 * session token (HMAC-SHA256 with RC_SESSION_SECRET, 7 days), which the
 * browser sends as `Authorization: Bearer <token>`.
 */

const scrypt = promisify(scryptCb) as (pw: string, salt: Buffer, len: number) => Promise<Buffer>
export const SESSION_DAYS = 7

export async function hashPasscode(passcode: string): Promise<string> {
  const salt = randomBytes(16)
  const hash = await scrypt(passcode, salt, 32)
  return `scrypt$${salt.toString("base64url")}$${hash.toString("base64url")}`
}

export async function verifyPasscode(passcode: string, stored: string | undefined): Promise<boolean> {
  const [kind, salt, hash] = (stored ?? "").split("$")
  if (kind !== "scrypt" || !salt || !hash) return false
  const expected = Buffer.from(hash, "base64url")
  const actual = await scrypt(passcode, Buffer.from(salt, "base64url"), expected.length)
  return actual.length === expected.length && timingSafeEqual(actual, expected)
}

function sign(payload: string, secret: string): string {
  return createHmac("sha256", secret).update(payload).digest("base64url")
}

/** A short fingerprint of the passcode hash: changing the passcode ends every session made with the old one. */
function passcodeVersion(passcodeHash: string | undefined): string {
  return createHmac("sha256", "rc-session-version").update(passcodeHash ?? "").digest("base64url").slice(0, 12)
}

export function createSessionToken(
  projectId: string,
  secret: string,
  passcodeHash?: string,
  now = Date.now()
): { token: string; expiresAt: string } {
  const exp = now + SESSION_DAYS * 24 * 60 * 60_000
  const payload = Buffer.from(JSON.stringify({ p: projectId, v: passcodeVersion(passcodeHash), exp })).toString("base64url")
  return { token: `${payload}.${sign(payload, secret)}`, expiresAt: new Date(exp).toISOString() }
}

export function verifySessionToken(token: string, projectId: string, secret: string, passcodeHash?: string, now = Date.now()): boolean {
  const [payload, sig] = token.split(".")
  if (!payload || !sig) return false
  const expected = Buffer.from(sign(payload, secret))
  const actual = Buffer.from(sig)
  if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) return false
  try {
    const data = JSON.parse(Buffer.from(payload, "base64url").toString()) as { p?: string; v?: string; exp?: number }
    return data.p === projectId && data.v === passcodeVersion(passcodeHash) && typeof data.exp === "number" && data.exp > now
  } catch {
    return false
  }
}
