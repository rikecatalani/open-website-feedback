import { cleanPageUrl } from "./page.js"
import type { Thread } from "./types.js"

/*
 * Export for triage. JSON lines give one thread per line (page, url,
 * threadId, created, resolved, pin, comments), for scripts. Markdown is for
 * pasting into a ticket or issue.
 */

export interface ExportOptions {
  format: "markdown" | "json"
  /** Include resolved threads. Default false. */
  includeResolved?: boolean
  /** Heading for the Markdown export. */
  title?: string
}

export interface ExportedThread {
  page: string
  url: string
  threadId: string
  created: string
  resolved: boolean
  resolvedBy?: string
  pin: { label?: string; selector?: string; x: number; y: number }
  /** `pictures`: how many pictures the comment has, when it has any. Pictures are private, so no links. */
  comments: { author: string; at: string; text: string; pictures?: number }[]
}

export function toExportRecord(t: Thread): ExportedThread {
  const record: ExportedThread = {
    page: t.pageKey,
    url: t.pageUrl,
    threadId: t.id,
    created: t.createdAt,
    resolved: t.resolved,
    pin: { x: round(t.anchor.x), y: round(t.anchor.y) },
    comments: t.comments.map((c) => ({
      author: c.author.name,
      at: c.createdAt,
      text: c.body,
      ...(c.images?.length ? { pictures: c.images.length } : {}),
    })),
  }
  if (t.resolvedBy) record.resolvedBy = t.resolvedBy
  if (t.anchor.label) record.pin.label = t.anchor.label
  if (t.anchor.selectors[0]) record.pin.selector = t.anchor.selectors[0]
  return record
}

function round(n: number) {
  return Math.round(n * 1000) / 1000
}

/** Plain text inside Markdown: escape what would turn into formatting. */
function mdText(s: string) {
  return s.replace(/([\\`*_[\]<>#|])/g, "\\$1")
}

/** Each line of a comment as a quote line. */
function mdQuote(s: string) {
  return s
    .split("\n")
    .map((line) => `> ${mdText(line)}`)
    .join("\n")
}

/** "(1 picture)", "(3 pictures)", or "" without pictures. */
function pictures(n: number | undefined) {
  if (!n) return ""
  return ` (${String(n)} ${n === 1 ? "picture" : "pictures"})`
}

function day(iso: string) {
  return iso.slice(0, 16).replace("T", " ")
}

export function exportThreads(threads: Thread[], options: ExportOptions): string {
  const list = threads
    .filter((t) => options.includeResolved || !t.resolved)
    .sort((a, b) => a.pageKey.localeCompare(b.pageKey) || a.createdAt.localeCompare(b.createdAt))

  if (options.format === "json")
    return list.map((t) => JSON.stringify(toExportRecord(t))).join("\n") + (list.length ? "\n" : "")

  const out: string[] = [`# ${mdText(options.title ?? "Review comments")}`, ""]
  if (!list.length) out.push("No comments.", "")
  let page: string | undefined
  for (const t of list) {
    if (t.pageKey !== page) {
      page = t.pageKey
      out.push(`## ${mdText(page)}`, "")
    }
    const where = t.anchor.label ? ` on "${mdText(t.anchor.label)}"` : ""
    const state = t.resolved ? ` (resolved${t.resolvedBy ? ` by ${mdText(t.resolvedBy)}` : ""})` : ""
    const url = cleanPageUrl(t.pageUrl).replace(/[()<>\s]/g, encodeURIComponent)
    out.push(`### ${url ? `[Thread](${url})` : "Thread"}${where}${state}`, "")
    for (const c of t.comments) {
      out.push(`**${mdText(c.author.name)}**, ${day(c.createdAt)} UTC${pictures(c.images?.length)}`, "")
      if (c.body) out.push(mdQuote(c.body), "")
    }
  }
  return out.join("\n")
}
