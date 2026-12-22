import { CommentsError } from "./adapter.js"
import type { Anchor } from "./types.js"

/** Limits shared by every adapter and the API, so they reject the same input. */
export const LIMITS = {
  bodyMax: 2000,
  nameMax: 60,
  pageKeyMax: 300,
  pageUrlMax: 2000,
  selectorsMax: 5,
  selectorLengthMax: 500,
  labelMax: 80,
  /** Pictures per comment. */
  imagesMax: 4,
  /** Bytes per picture (2 MB). The browser downscales before uploading, so most are far smaller. */
  imageBytesMax: 2 * 1024 * 1024,
  /** Pixels on either side of a picture. */
  imageSideMax: 8000,
  /** Characters in a picture's description. */
  altMax: 200,
} as const

/*
 * Control characters other than tab and newline. Built from a string so the
 * source file itself stays plain text.
 */
const CONTROL = new RegExp("[\\u0000-\\u0008\\u000B\\u000C\\u000E-\\u001F\\u007F]", "g")

/**
 * Trims, normalises line endings and drops control characters. Throws when
 * too long, or when empty unless `allowEmpty` (a comment with pictures).
 */
export function validateBody(raw: unknown, options: { allowEmpty?: boolean } = {}): string {
  if (options.allowEmpty && (raw === undefined || raw === null)) return ""
  if (typeof raw !== "string") throw new CommentsError("invalid", "Comment must be text")
  const body = raw.replace(/\r\n?/g, "\n").replace(CONTROL, "").trim()
  if (!body && !options.allowEmpty) throw new CommentsError("invalid", "Comment is empty")
  if (body.length > LIMITS.bodyMax)
    throw new CommentsError(
      "too_long",
      `Comment is longer than ${String(LIMITS.bodyMax)} characters`
    )
  return body
}

/*
 * Comments are signed by people. An AI agent that comments, replies, resolves
 * or moves a pin for someone signs with that person's name, never its own,
 * because a person stands behind each answer. So names of AI assistants, bots
 * and agents are refused.
 */
/** Words that only name an AI, a bot or an agent (case ignored). */
const AI_WORDS =
  /\b(?:chat\s?gpt|gpt(?:[-\s]?\d[\w.]*)?|openai|anthropic|claude\s?(?:code|ai|opus|sonnet|haiku|fable)|copilot|gemini|bard|codex|llama|mistral|perplexity|deepseek|grok|llm|chat\s?bot|bot|assistant|agent)\b/i
/** Signing for someone else: "X (for Ana)", "X for Ana", "on behalf of Ana". */
const ON_BEHALF = /\(\s*for\b|\bon behalf of\b|^\S+\s+for\s+\S/i

/**
 * True when a name is an AI's, not a person's: "Claude", "Claude (for Ana)",
 * "ChatGPT", "Review bot", "AI". A person called Claude ("Claude Monet",
 * "Jean-Claude") passes; so does "Ai" in a name ("Ai Tanaka"), since only
 * capital "AI" counts.
 */
export function isAiName(name: string): boolean {
  const n = name.trim()
  if (AI_WORDS.test(n) || ON_BEHALF.test(n)) return true
  if (/\bAI\b|\bA\.I\./.test(n)) return true
  // "Claude" alone, followed by brackets, or as someone's ("Ana's Claude", "via Claude").
  // A person called Claude has more to their name ("Claude Monet", "Jean-Claude", "Marie Claude Roy").
  if (/^\W*claude\W*$/i.test(n) || /\bclaude\s*[([]|['’]s\s+claude\b|\b(?:via|by)\s+claude\b/i.test(n)) return true
  return false
}

/** What an AI-name refusal says: to the agent that sent it, and to a person who typed one. */
export const AI_NAME_MESSAGE =
  "Sign with a person's name, not an AI assistant's. If you're an AI agent, use the name of the person you're working for. If your name is Claude, add your surname."

/** A display name on one line. Throws when empty, too long or an AI's. */
export function validateName(raw: unknown): string {
  if (typeof raw !== "string") throw new CommentsError("invalid", "Name must be text")
  const name = raw.replace(CONTROL, "").replace(/\s+/g, " ").trim()
  if (!name) throw new CommentsError("invalid", "Name is empty")
  if (name.length > LIMITS.nameMax)
    throw new CommentsError(
      "too_long",
      `Name is longer than ${String(LIMITS.nameMax)} characters`
    )
  if (isAiName(name)) throw new CommentsError("ai_name", AI_NAME_MESSAGE)
  return name
}

export function validatePageKey(raw: unknown): string {
  if (typeof raw !== "string" || !raw || raw.length > LIMITS.pageKeyMax)
    throw new CommentsError("invalid", "Invalid page")
  return raw
}

function isFiniteNumber(v: unknown): v is number {
  return typeof v === "number" && Number.isFinite(v)
}

/** Checks an anchor's shape and sizes; clamps x/y into 0–1. Throws when it's malformed. */
export function validateAnchor(raw: unknown): Anchor {
  if (typeof raw !== "object" || raw === null)
    throw new CommentsError("invalid", "Invalid pin position")
  const a = raw as Record<string, unknown>
  const selectors = a.selectors
  if (
    !Array.isArray(selectors) ||
    selectors.length > LIMITS.selectorsMax ||
    !selectors.every(
      (s): s is string =>
        typeof s === "string" && s.length > 0 && s.length <= LIMITS.selectorLengthMax
    )
  )
    throw new CommentsError("invalid", "Invalid pin selectors")
  for (const key of ["x", "y", "pageX", "pageY", "viewportWidth"] as const) {
    if (!isFiniteNumber(a[key])) throw new CommentsError("invalid", `Invalid pin ${key}`)
  }
  const clamp = (n: number) => Math.min(1, Math.max(0, n))
  const anchor: Anchor = {
    selectors: [...selectors],
    stable: a.stable === true,
    x: clamp(a.x as number),
    y: clamp(a.y as number),
    pageX: Math.max(0, a.pageX as number),
    pageY: Math.max(0, a.pageY as number),
    viewportWidth: Math.max(0, a.viewportWidth as number),
  }
  if (typeof a.label === "string" && a.label.trim())
    anchor.label = a.label.replace(/\s+/g, " ").trim().slice(0, LIMITS.labelMax)
  return anchor
}

/** A picture to attach to a comment: an uploaded picture's id and an optional description. */
export interface ImageInput {
  id: string
  alt?: string
}

const IMAGE_ID = /^img_[0-9a-f]{32}$/

/**
 * Checks the pictures sent with a comment: at most 4, known id format, no
 * repeats; descriptions on one line, at most 200 characters. Absent → [].
 * Whether each picture exists is for the store to check.
 */
export function validateImageInputs(raw: unknown): ImageInput[] {
  if (raw === undefined || raw === null) return []
  if (!Array.isArray(raw)) throw new CommentsError("invalid", "Invalid pictures")
  if (raw.length > LIMITS.imagesMax)
    throw new CommentsError("invalid", `A comment can have up to ${String(LIMITS.imagesMax)} pictures`)
  const seen = new Set<string>()
  return raw.map((item: unknown) => {
    const { id, alt } = (typeof item === "object" && item !== null ? item : {}) as Record<string, unknown>
    if (typeof id !== "string" || !IMAGE_ID.test(id) || seen.has(id)) throw new CommentsError("invalid", "Invalid picture")
    seen.add(id)
    if (alt !== undefined && alt !== null && typeof alt !== "string") throw new CommentsError("invalid", "Picture description must be text")
    const text = typeof alt === "string" ? alt.replace(CONTROL, "").replace(/\s+/g, " ").trim() : ""
    if (text.length > LIMITS.altMax)
      throw new CommentsError("too_long", `Picture description is longer than ${String(LIMITS.altMax)} characters`)
    return text ? { id, alt: text } : { id }
  })
}

/** True for a picture id ("img_" and 32 hex digits). */
export function isImageId(v: unknown): v is string {
  return typeof v === "string" && IMAGE_ID.test(v)
}
