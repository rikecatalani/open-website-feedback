import type { Author } from "./types.js"
import { validateName } from "./validate.js"

/*
 * Guest identity without a login: a random id and a typed display name,
 * kept in the browser. Takes a Storage-like object so core needs no DOM;
 * the React package passes `window.localStorage` (or nothing when blocked).
 */

export interface KeyValueStorage {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
}

const GUEST_ID_KEY = "rc:guest-id"
const NAME_KEY = "rc:name"

interface CryptoLike {
  getRandomValues<T extends Uint8Array>(array: T): T
}

/** A random id like `rc_3f9a…` (128 bits). Uses Web Crypto, available in browsers and Node 20+. */
export function randomId(prefix = "rc"): string {
  const crypto = (globalThis as { crypto?: CryptoLike }).crypto
  const bytes = new Uint8Array(16)
  if (crypto) crypto.getRandomValues(bytes)
  else for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256)
  let hex = ""
  for (const b of bytes) hex += b.toString(16).padStart(2, "0")
  return `${prefix}_${hex}`
}

function safeGet(storage: KeyValueStorage | undefined, key: string): string | null {
  try {
    return storage?.getItem(key) ?? null
  } catch {
    return null
  }
}

function safeSet(storage: KeyValueStorage | undefined, key: string, value: string) {
  try {
    storage?.setItem(key, value)
  } catch {
    // Storage blocked (private mode): the value lasts until reload.
  }
}

let memoryGuestId: string | undefined

/** This browser's guest id; created on first use. */
export function getGuestId(storage?: KeyValueStorage): string {
  const stored = safeGet(storage, GUEST_ID_KEY)
  if (stored && /^guest_[0-9a-f]{32}$/.test(stored)) return stored
  const id = memoryGuestId ?? randomId("guest")
  memoryGuestId = id
  safeSet(storage, GUEST_ID_KEY, id)
  return id
}

/** The saved display name, or null if the person hasn't given one yet. */
export function getAuthorName(storage?: KeyValueStorage): string | null {
  const stored = safeGet(storage, NAME_KEY)
  if (!stored) return null
  try {
    return validateName(stored)
  } catch {
    return null
  }
}

/** Saves a display name (validated) and returns it. */
export function setAuthorName(storage: KeyValueStorage | undefined, name: string): string {
  const clean = validateName(name)
  safeSet(storage, NAME_KEY, clean)
  return clean
}

/** The current author, or null when no name is saved yet. */
export function getAuthor(storage?: KeyValueStorage): Author | null {
  const name = getAuthorName(storage)
  return name ? { id: getGuestId(storage), name } : null
}

/**
 * Initials for a pin or list badge: the first letter of the first and last
 * words of a name ("Ana Silva" → "AS", "Ana" → "A"). Bracketed parts,
 * emoji and other non-letters are ignored ("Claude (test)" → "C"). A name
 * with no letters at all gives "?". Initials, not a number:
 * a number on a pin reads as "how many comments".
 */
export function initials(name: string): string {
  const words = name
    .normalize("NFC")
    // Bracketed parts, closed or not: "Claude (test)" and "Claude (test" are both C.
    .replace(/\([^)]*\)?|\[[^\]]*\]?|\{[^}]*\}?/g, " ")
    .split(/\s+/)
    .map((w) => /\p{L}/u.exec(w)?.[0])
    .filter((c): c is string => Boolean(c))
  const first = words[0]
  if (!first) return "?"
  const last = words.length > 1 ? words[words.length - 1] : undefined
  return (first + (last ?? "")).toLocaleUpperCase()
}

/** How many pin colours there are. The overlay defines `--rc-pin-1` to `--rc-pin-8`. */
export const PIN_COLORS = 8

/**
 * The pin colour for a person: a number from 1 to {@link PIN_COLORS}, always the
 * same for the same author id, on every page and every visit. Two people can
 * share a colour, so pins also show initials: colour is never the only cue.
 */
export function pinColor(authorId: string): number {
  // FNV-1a: small, fast and spreads short ids evenly.
  let hash = 0x811c9dc5
  for (let i = 0; i < authorId.length; i++) {
    hash ^= authorId.charCodeAt(i)
    hash = Math.imul(hash, 0x01000193)
  }
  // Final mix (from MurmurHash3): FNV's low bits barely change between ids,
  // and the colour comes from the low bits.
  hash ^= hash >>> 16
  hash = Math.imul(hash, 0x85ebca6b)
  hash ^= hash >>> 13
  hash = Math.imul(hash, 0xc2b2ae35)
  hash ^= hash >>> 16
  return ((hash >>> 0) % PIN_COLORS) + 1
}
