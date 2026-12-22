/**
 * The default page key for a URL path: no trailing slash (except "/"), no
 * query or hash. "/products/12/" and "/products/12" share comments.
 */
export function pageKeyFromPath(pathname: string): string {
  const path = pathname.split(/[?#]/)[0] ?? "/"
  if (path === "" || path === "/") return "/"
  return path.replace(/\/+$/, "") || "/"
}

/**
 * A page URL safe to store and export: http(s) only, without the query
 * string or hash (they can carry tokens, emails or other personal data).
 * Anything else becomes "".
 */
export function cleanPageUrl(raw: unknown): string {
  if (typeof raw !== "string" || raw.length > 2000) return ""
  const m = /^(https?:\/\/[^/?#\s]+)(\/[^?#\s]*)?/i.exec(raw.trim())
  return m ? `${m[1] ?? ""}${m[2] ?? "/"}` : ""
}
