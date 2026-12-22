/** A piece of comment text: plain text, or a web address to show as a link. */
export type TextPart = { type: "text"; text: string } | { type: "link"; text: string; href: string }

// http(s) addresses only, so a comment can never carry a javascript: or data: link.
const URL_PATTERN = /\bhttps?:\/\/[^\s<>"]+/gi
// Punctuation that usually ends the sentence, not the address.
const TRAILING = /[.,;:!?'")\]}]$/

/**
 * Splits comment text into text and links. The text stays plain: the overlay
 * renders each part as a text node or an <a>, never as HTML.
 */
export function splitLinks(body: string): TextPart[] {
  const parts: TextPart[] = []
  let last = 0
  for (const match of body.matchAll(URL_PATTERN)) {
    let url = match[0]
    // Drop trailing punctuation one character at a time, but keep a closing bracket
    // whose opening one is inside the address, e.g. Wikipedia links.
    while (TRAILING.test(url)) {
      const count = (ch: string) => url.split(ch).length - 1
      if (url.endsWith(")") && count("(") >= count(")")) break
      url = url.slice(0, -1)
    }
    if (/^https?:\/\/$/i.test(url)) continue
    const start = match.index
    if (start > last) parts.push({ type: "text", text: body.slice(last, start) })
    // The pattern only matches http(s), so the address is safe to use as the href as written.
    parts.push({ type: "link", text: url, href: url })
    last = start + url.length
  }
  if (last < body.length) parts.push({ type: "text", text: body.slice(last) })
  return parts
}
